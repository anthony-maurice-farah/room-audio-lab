import test from 'node:test';
import assert from 'node:assert/strict';
import { createFixture, FIXTURES, SAMPLE_RATES } from '../src/fixtures.js';

test('fixtures have the declared channel layouts and contain finite samples', () => {
  for (const definition of FIXTURES) {
    for (const sampleRate of SAMPLE_RATES) {
      const fixture = createFixture(definition.id, sampleRate);
      assert.equal(fixture.channels.length, definition.channels);
      assert.equal(fixture.frames, sampleRate * 0.4);
      for (const channel of fixture.channels) {
        assert.equal(channel.length, fixture.frames);
        assert.ok(channel.every((value) => Number.isFinite(value) && Math.abs(value) <= 0.25));
      }
    }
  }
});

test('the mono fixture really has one channel, not duplicated stereo', () => {
  const fixture = createFixture('mono-tone');
  assert.equal(fixture.channels.length, 1);
  assert.ok(fixture.channels[0].some((value) => value !== 0));
});

test('stereo fixtures can expose swaps and unintended channel bleed', () => {
  const left = createFixture('left-only');
  const right = createFixture('right-only');
  const stereo = createFixture('stereo-distinct');
  assert.ok(left.channels[0].some((value) => value !== 0));
  assert.ok(left.channels[1].every((value) => value === 0));
  assert.ok(right.channels[0].every((value) => value === 0));
  assert.ok(right.channels[1].some((value) => value !== 0));
  assert.ok(stereo.channels[0].some((value, index) => value !== stereo.channels[1][index]));
});

test('impulse is a single sample at 10 ms with unchanged amplitude', () => {
  for (const sampleRate of SAMPLE_RATES) {
    const fixture = createFixture('impulse', sampleRate);
    assert.equal(fixture.channels[0].filter((value) => value !== 0).length, 1);
    assert.equal(fixture.channels[0][sampleRate * 0.01], 0.25);
  }
});

test('silence is all zeros in both channels', () => {
  assert.ok(createFixture('silence').channels.every((channel) => channel.every((value) => value === 0)));
});

test('fixtures are repeatable and do not share mutable buffers', () => {
  const first = createFixture('mono-tone');
  const second = createFixture('mono-tone');
  assert.deepEqual(first.channels, second.channels);
  first.channels[0][0] = 0.25;
  assert.equal(second.channels[0][0], 0);
});

test('unsupported fixture names and rates fail explicitly', () => {
  assert.throws(() => createFixture('recording'), /Unknown fixture/);
  assert.throws(() => createFixture('mono-tone', 0), /44100 or 48000/);
});
