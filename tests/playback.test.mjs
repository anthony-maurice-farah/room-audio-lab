import test from 'node:test';
import assert from 'node:assert/strict';
import { createAuditioner } from '../src/audio.js';

test('Stop cancels playback even while the browser audio context is resuming', async () => {
  const original = globalThis.AudioContext;
  let resume;
  let createdSources = 0;
  globalThis.AudioContext = class {
    resume() { return new Promise((resolve) => { resume = resolve; }); }
    createBufferSource() { createdSources += 1; throw new Error('A cancelled request must not create a source.'); }
    createBuffer() { throw new Error('A cancelled request must not create a buffer.'); }
  };
  try {
    const player = createAuditioner();
    const pending = player.play([new Float32Array([0, 0.2])], 48000);
    player.stop();
    resume();
    assert.equal(await pending, undefined);
    assert.equal(createdSources, 0);
  } finally {
    if (original === undefined) delete globalThis.AudioContext;
    else globalThis.AudioContext = original;
  }
});
