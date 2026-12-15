/** Compare the entire render, without time alignment or loudness normalization. */
export const MATCH_TOLERANCE = 1e-5;

function validateSignal(channels, name) {
  if (!Array.isArray(channels) || channels.length === 0) throw new TypeError(`${name} needs at least one channel.`);
  const frames = channels[0]?.length;
  if (!Number.isInteger(frames) || frames === 0) throw new RangeError(`${name} needs nonempty channels.`);
  for (const channel of channels) {
    if (!(channel instanceof Float32Array) && !(channel instanceof Float64Array)) {
      throw new TypeError(`${name} channels must be floating-point typed arrays.`);
    }
    if (channel.length !== frames) throw new RangeError(`${name} channels have different lengths.`);
    for (const value of channel) if (!Number.isFinite(value)) throw new RangeError(`${name} contains a non-finite sample.`);
  }
  return frames;
}

function levelDelta(referenceRms, candidateRms) {
  if (referenceRms === 0 && candidateRms === 0) return { levelDeltaDb: 0, levelState: 'both-silent' };
  if (referenceRms === 0) return { levelDeltaDb: null, levelState: 'reference-silent' };
  if (candidateRms === 0) return { levelDeltaDb: null, levelState: 'candidate-silent' };
  return { levelDeltaDb: 20 * Math.log10(candidateRms / referenceRms), levelState: 'finite' };
}

export function compareSignals(reference, candidate, tolerance = MATCH_TOLERANCE) {
  if (!Number.isFinite(tolerance) || tolerance < 0) throw new RangeError('Tolerance must be finite and nonnegative.');
  const frames = validateSignal(reference, 'Reference');
  const candidateFrames = validateSignal(candidate, 'Candidate');
  if (reference.length !== candidate.length || frames !== candidateFrames) {
    throw new RangeError('Both signals must have the same channel count and frame count.');
  }

  let maximumError = 0;
  let totalSquaredError = 0;
  let totalReferencePower = 0;
  let totalCandidatePower = 0;
  const channels = reference.map((ref, channelIndex) => {
    const actual = candidate[channelIndex];
    let maxAbsError = 0;
    let squaredError = 0;
    let referencePower = 0;
    let candidatePower = 0;
    let referencePeak = 0;
    let candidatePeak = 0;
    for (let frame = 0; frame < frames; frame += 1) {
      const delta = actual[frame] - ref[frame];
      maxAbsError = Math.max(maxAbsError, Math.abs(delta));
      squaredError += delta * delta;
      referencePower += ref[frame] * ref[frame];
      candidatePower += actual[frame] * actual[frame];
      referencePeak = Math.max(referencePeak, Math.abs(ref[frame]));
      candidatePeak = Math.max(candidatePeak, Math.abs(actual[frame]));
    }
    const referenceRms = Math.sqrt(referencePower / frames);
    const candidateRms = Math.sqrt(candidatePower / frames);
    maximumError = Math.max(maximumError, maxAbsError);
    totalSquaredError += squaredError;
    totalReferencePower += referencePower;
    totalCandidatePower += candidatePower;
    return {
      channel: channelIndex, maxAbsError, rmsError: Math.sqrt(squaredError / frames),
      referenceRms, candidateRms, referencePeak, candidatePeak,
      ...levelDelta(referenceRms, candidateRms),
    };
  });
  const samples = frames * reference.length;
  const referenceRms = Math.sqrt(totalReferencePower / samples);
  const candidateRms = Math.sqrt(totalCandidatePower / samples);
  return {
    channels, frames, samples, tolerance, maxAbsError: maximumError,
    rmsError: Math.sqrt(totalSquaredError / samples), referenceRms, candidateRms,
    matches: maximumError <= tolerance,
    ...levelDelta(referenceRms, candidateRms),
  };
}

export function formatNumber(value, digits = 2) {
  if (!Number.isFinite(value)) return '—';
  if (value === 0) return '0';
  if (Math.abs(value) < 0.001) return value.toExponential(digits);
  return value.toFixed(digits);
}

export function formatLevel(metric) {
  if (metric.levelState === 'both-silent') return 'Silent';
  if (metric.levelState === 'reference-silent') return 'Reference silent';
  if (metric.levelState === 'candidate-silent') return 'Bypass silent';
  const value = Math.abs(metric.levelDeltaDb) < 0.0005 ? 0 : metric.levelDeltaDb;
  return `${value > 0 ? '+' : ''}${value.toFixed(2)} dB`;
}
