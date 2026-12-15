import { createFixture } from './fixtures.js';
import { compareSignals } from './metrics.js';

export function supportsOfflineAudio() {
  return typeof globalThis.OfflineAudioContext === 'function';
}

/**
 * Each render gets its own browser graph. The adapter is unity gain, but its
 * explicit stereo layout models an insert that still changes channel count
 * while bypassed. It is not an emulation of an actual ROOM effect.
 */
export async function renderRoute({ fixture, pan = 0, explicitBoundary = false, bypassedInsert = false }) {
  if (!supportsOfflineAudio()) throw new Error('This browser does not support OfflineAudioContext.');
  if (!Number.isFinite(pan) || pan < -1 || pan > 1) throw new RangeError('Pan must be between -1 and 1.');
  const context = new OfflineAudioContext(2, fixture.frames, fixture.sampleRate);
  if (typeof context.createStereoPanner !== 'function') throw new Error('This browser does not support StereoPannerNode.');
  const buffer = context.createBuffer(fixture.channels.length, fixture.frames, fixture.sampleRate);
  fixture.channels.forEach((samples, channel) => buffer.copyToChannel(samples, channel));
  const source = context.createBufferSource();
  source.buffer = buffer;

  const stereoBoundary = () => {
    const node = context.createGain();
    node.gain.value = 1;
    node.channelCount = 2;
    node.channelCountMode = 'explicit';
    node.channelInterpretation = 'speakers';
    return node;
  };

  let tail = source;
  if (explicitBoundary) {
    const boundary = stereoBoundary();
    tail.connect(boundary);
    tail = boundary;
  }
  if (bypassedInsert) {
    const insert = stereoBoundary();
    tail.connect(insert);
    tail = insert;
  }

  const panner = context.createStereoPanner();
  panner.pan.value = pan;
  // Intentionally preserve the standard mono-vs-stereo panner behavior.
  panner.channelCount = 2;
  panner.channelCountMode = 'clamped-max';
  panner.channelInterpretation = 'speakers';
  tail.connect(panner);
  panner.connect(context.destination);
  source.start(0);
  const rendered = await context.startRendering();
  return Array.from({ length: rendered.numberOfChannels }, (_, channel) => new Float32Array(rendered.getChannelData(channel)));
}

export async function runComparison({ fixtureId = 'mono-tone', sampleRate = 48000, pan = 0 } = {}) {
  const fixture = createFixture(fixtureId, sampleRate);
  const legacyReference = await renderRoute({ fixture, pan });
  const legacyBypassed = await renderRoute({ fixture, pan, bypassedInsert: true });
  const fixedReference = await renderRoute({ fixture, pan, explicitBoundary: true });
  const fixedBypassed = await renderRoute({ fixture, pan, explicitBoundary: true, bypassedInsert: true });
  return {
    fixture, pan, sampleRate,
    implicit: { reference: legacyReference, bypassed: legacyBypassed, metrics: compareSignals(legacyReference, legacyBypassed) },
    explicit: { reference: fixedReference, bypassed: fixedBypassed, metrics: compareSignals(fixedReference, fixedBypassed) },
  };
}

/** Playback is only called by an explicit user click; the offline renders are silent. */
export function createAuditioner() {
  let context;
  let activeSource;
  let activeGain;
  let playbackRequest = 0;
  const disconnect = () => {
    if (activeSource) {
      const source = activeSource;
      activeSource = undefined;
      try { source.stop(); } catch { /* A finished source needs no action. */ }
      source.disconnect();
    }
    activeGain?.disconnect();
    activeGain = undefined;
  };
  const stop = () => { playbackRequest += 1; disconnect(); };
  return {
    stop,
    async play(channels, sampleRate) {
      const request = ++playbackRequest;
      const AudioContextClass = globalThis.AudioContext ?? globalThis.webkitAudioContext;
      if (!AudioContextClass) throw new Error('Audio playback is unavailable in this browser.');
      context ??= new AudioContextClass();
      await context.resume();
      // Stop or another Play click can arrive while audio permission resumes.
      if (request !== playbackRequest) return undefined;
      disconnect();
      const buffer = context.createBuffer(channels.length, channels[0].length, sampleRate);
      channels.forEach((data, channel) => buffer.copyToChannel(data, channel));
      const source = context.createBufferSource();
      const gain = context.createGain();
      source.buffer = buffer;
      gain.gain.value = 0.12;
      source.connect(gain);
      gain.connect(context.destination);
      activeSource = source;
      activeGain = gain;
      source.onended = () => { if (activeSource === source) disconnect(); };
      source.start();
      return buffer.duration;
    },
  };
}
