import test from 'node:test';
import assert from 'node:assert/strict';
import { compareSignals, formatLevel, formatNumber } from '../src/metrics.js';

const signal = (...channels) => channels.map((channel) => Float32Array.from(channel));

test('identical nonzero stereo signals match without modifying inputs', () => {
  const reference = signal([0, 0.5, -0.5], [0.25, 0, -0.25]);
  const candidate = signal([0, 0.5, -0.5], [0.25, 0, -0.25]);
  const result = compareSignals(reference, candidate);
  assert.equal(result.matches, true);
  assert.equal(result.maxAbsError, 0);
  assert.equal(result.rmsError, 0);
  assert.equal(result.samples, 6);
  assert.ok(result.referenceRms > 0);
  assert.deepEqual(reference, candidate);
});

test('detects a change confined to the right channel', () => {
  const result = compareSignals(signal([0.25, 0], [0, 0.25]), signal([0.25, 0], [0, 0.5]));
  assert.equal(result.matches, false);
  assert.equal(result.channels[0].maxAbsError, 0);
  assert.equal(result.channels[1].maxAbsError, 0.25);
  assert.equal(result.maxAbsError, 0.25);
  assert.equal(result.rmsError, 0.125);
});

test('reports a known 2x gain change rather than normalizing it away', () => {
  const result = compareSignals(signal([0.25, -0.25]), signal([0.5, -0.5]));
  assert.equal(result.matches, false);
  assert.equal(result.referenceRms, 0.25);
  assert.equal(result.candidateRms, 0.5);
  assert.ok(Math.abs(result.levelDeltaDb - 6.020599913) < 1e-8);
});

test('does not hide a sample shift by aligning the signals', () => {
  const result = compareSignals(signal([1, 0, 0]), signal([0, 1, 0]));
  assert.equal(result.matches, false);
  assert.equal(result.maxAbsError, 1);
});

test('silence is finite and explicitly labeled', () => {
  const result = compareSignals(signal([0, 0], [0, 0]), signal([0, 0], [0, 0]));
  assert.equal(result.matches, true);
  assert.equal(result.levelState, 'both-silent');
  assert.equal(result.levelDeltaDb, 0);
  assert.equal(formatLevel(result), 'Silent');
});

test('new sound in a previously silent signal is a failure, not NaN', () => {
  const result = compareSignals(signal([0, 0]), signal([0.25, 0]));
  assert.equal(result.matches, false);
  assert.equal(result.levelDeltaDb, null);
  assert.equal(result.levelState, 'reference-silent');
  assert.equal(formatLevel(result), 'Reference silent');
});

test('a candidate that becomes silent is identified', () => {
  const result = compareSignals(signal([0.25, 0]), signal([0, 0]));
  assert.equal(result.matches, false);
  assert.equal(result.levelDeltaDb, null);
  assert.equal(result.levelState, 'candidate-silent');
});

test('tolerance applies to the maximum absolute sample error', () => {
  const a = signal([0, 0]);
  const b = signal([0, 0.001]);
  assert.equal(compareSignals(a, b, 0.002).matches, true);
  assert.equal(compareSignals(a, b, 0.0001).matches, false);
});

test('rejects shape mismatches rather than dropping samples or channels', () => {
  assert.throws(() => compareSignals(signal([0, 1]), signal([0])), /same channel count and frame count/);
  assert.throws(() => compareSignals(signal([0], [0]), signal([0])), /same channel count and frame count/);
  assert.throws(() => compareSignals(signal([0], [0, 1]), signal([0], [0])), /different lengths/);
});

test('rejects NaN and Infinity rather than reporting a pass', () => {
  assert.throws(() => compareSignals(signal([NaN]), signal([0])), /non-finite/);
  assert.throws(() => compareSignals(signal([0]), signal([Infinity])), /non-finite/);
});

test('rejects empty input, nonfloating channels, and invalid tolerance', () => {
  assert.throws(() => compareSignals([], []), /at least one/);
  assert.throws(() => compareSignals(signal([]), signal([])), /nonempty/);
  assert.throws(() => compareSignals([[0]], [[0]]), /typed arrays/);
  assert.throws(() => compareSignals(signal([0]), signal([0]), -1), /nonnegative/);
  assert.throws(() => compareSignals(signal([0]), signal([0]), Infinity), /nonnegative/);
});

test('small measured errors remain visible in formatted output', () => {
  assert.equal(formatNumber(1e-7), '1.00e-7');
  assert.equal(formatNumber(0), '0');
  assert.equal(formatNumber(NaN), '—');
});
