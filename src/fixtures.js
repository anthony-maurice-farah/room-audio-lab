/** Synthetic, deterministic signals. No recordings or third-party samples. */
export const FIXTURES = Object.freeze([
  { id: 'mono-tone', label: 'Mono tone', channels: 1, description: 'One channel · 220 Hz · the regression trigger' },
  { id: 'stereo-distinct', label: 'Distinct stereo', channels: 2, description: 'Left 330 Hz / right 550 Hz · different amplitudes' },
  { id: 'left-only', label: 'Left only', channels: 2, description: 'Two-channel buffer · right channel is silent' },
  { id: 'right-only', label: 'Right only', channels: 2, description: 'Two-channel buffer · left channel is silent' },
  { id: 'impulse', label: 'Mono impulse', channels: 1, description: 'One nonzero sample · checks alignment and transient gain' },
  { id: 'silence', label: 'Stereo silence', channels: 2, description: 'All zeros · a control, not sufficient proof by itself' },
]);

export const SAMPLE_RATES = Object.freeze([44100, 48000]);
export const DURATION_SECONDS = 0.4;

export function createFixture(id, sampleRate = 48000) {
  const fixture = FIXTURES.find((item) => item.id === id);
  if (!fixture) throw new RangeError(`Unknown fixture: ${id}`);
  if (!SAMPLE_RATES.includes(sampleRate)) throw new RangeError('Choose 44100 or 48000 Hz.');
  const frames = Math.round(sampleRate * DURATION_SECONDS);
  const channels = Array.from({ length: fixture.channels }, () => new Float32Array(frames));
  const fadeFrames = Math.round(sampleRate * 0.005);

  const tone = (target, frequency, amplitude) => {
    for (let frame = 0; frame < frames; frame += 1) {
      const envelope = Math.min(1, frame / fadeFrames, (frames - 1 - frame) / fadeFrames);
      target[frame] = amplitude * envelope * Math.sin(2 * Math.PI * frequency * frame / sampleRate);
    }
  };

  if (id === 'mono-tone') tone(channels[0], 220, 0.25);
  if (id === 'stereo-distinct') {
    tone(channels[0], 330, 0.2);
    tone(channels[1], 550, 0.13);
  }
  if (id === 'left-only') tone(channels[0], 220, 0.24);
  if (id === 'right-only') tone(channels[1], 330, 0.24);
  if (id === 'impulse') channels[0][Math.round(sampleRate * 0.01)] = 0.25;

  return { id, label: fixture.label, sampleRate, frames, channels };
}
