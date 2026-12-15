import { FIXTURES, SAMPLE_RATES, createFixture } from './fixtures.js';
import { renderRoute, runComparison } from './audio.js';
import { compareSignals } from './metrics.js';

// Center panning can leave a tiny trigonometric rounding residual (about 1e-17).
// This threshold is far below the 1e-5 full-signal comparison tolerance.
const ISOLATION_TOLERANCE = 1e-12;

/** Browser-only regression suite. Assertions inspect actual OfflineAudioContext output. */
export async function runBrowserSuite(onProgress = () => {}) {
  const results = [];
  const record = (name, pass, evidence) => {
    results.push({ name, pass: Boolean(pass), evidence });
    onProgress(results.at(-1), results.length);
  };
  for (const sampleRate of SAMPLE_RATES) {
    for (const fixture of FIXTURES) {
      for (const pan of [-0.6, 0, 0.6]) {
        const result = await runComparison({ fixtureId: fixture.id, sampleRate, pan });
        const label = `${fixture.id}, ${sampleRate} Hz, pan ${pan}`;
        const fixed = result.explicit.metrics;
        record(`Explicit boundary preserves bypass: ${label}`, fixed.matches && fixed.channels.length === 2,
          { leftMaxError: fixed.channels[0].maxAbsError, rightMaxError: fixed.channels[1].maxAbsError, tolerance: fixed.tolerance });

        if (fixture.id !== 'silence') {
          record(`Non-silent output: ${label}`, fixed.referenceRms > 1e-5 && fixed.candidateRms > 1e-5,
            { referenceRms: fixed.referenceRms, bypassRms: fixed.candidateRms });
        }
        if (fixture.channels === 1) {
          record(`Regression control detects mismatch: ${label}`, !result.implicit.metrics.matches,
            { maxError: result.implicit.metrics.maxAbsError });
        } else {
          const existingStereo = compareSignals(result.implicit.reference, result.explicit.reference);
          record(`Existing stereo stays unchanged: ${label}`, existingStereo.matches && result.implicit.metrics.matches,
            { maxError: existingStereo.maxAbsError });
        }

        if (fixture.id === 'mono-tone' && pan === 0) {
          const expectedDb = 20 * Math.log10(Math.SQRT2);
          const shifts = result.implicit.metrics.channels.map((channel) => channel.levelDeltaDb);
          record(`Mono center has expected equal-power difference: ${sampleRate} Hz`,
            shifts.every((value) => value !== null && Math.abs(value - expectedDb) < 0.001),
            { measuredDb: shifts, expectedDb });
        }
        if (fixture.id === 'silence') {
          record(`Silence stays finite and zero: ${label}`, fixed.maxAbsError === 0 && fixed.referenceRms === 0 && fixed.levelState === 'both-silent',
            { maxError: fixed.maxAbsError, rms: fixed.referenceRms });
        }
        if ((fixture.id === 'left-only' || fixture.id === 'right-only') && pan === 0) {
          const silentChannel = fixture.id === 'left-only' ? 1 : 0;
          record(`No unintended channel bleed: ${label}`, fixed.channels[silentChannel].candidatePeak <= ISOLATION_TOLERANCE,
            { silentChannel, peak: fixed.channels[silentChannel].candidatePeak, tolerance: ISOLATION_TOLERANCE });
        }
      }
    }
    const fixture = createFixture('stereo-distinct', sampleRate);
    const output = await renderRoute({ fixture, explicitBoundary: true, pan: 0 });
    const identity = compareSignals(fixture.channels, output);
    record(`Distinct stereo center preserves channel identity: ${sampleRate} Hz`, identity.matches,
      { leftMaxError: identity.channels[0].maxAbsError, rightMaxError: identity.channels[1].maxAbsError });
    const impulse = createFixture('impulse', sampleRate);
    const response = await renderRoute({ fixture: impulse, explicitBoundary: true, pan: 0, bypassedInsert: true });
    const expected = [impulse.channels[0], impulse.channels[0]];
    const alignment = compareSignals(expected, response);
    record(`Impulse keeps amplitude and sample alignment: ${sampleRate} Hz`, alignment.matches,
      { leftMaxError: alignment.channels[0].maxAbsError, rightMaxError: alignment.channels[1].maxAbsError });
  }
  return {
    passed: results.filter((result) => result.pass).length,
    failed: results.filter((result) => !result.pass).length,
    total: results.length,
    sampleRates: SAMPLE_RATES,
    cases: results,
  };
}
