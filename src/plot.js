const COLORS = { grid: '#26343e', label: '#78919f', reference: '#91e9d6', bypass: '#bb9bf7', error: '#edbc76' };

export function drawPlot(canvas, signals, sampleRate, { difference = false } = {}) {
  const ratio = Math.min(globalThis.devicePixelRatio || 1, 2);
  const width = Math.max(canvas.clientWidth, 200);
  const height = Number(canvas.getAttribute('data-logical-height') ?? canvas.getAttribute('height'));
  canvas.style.height = `${height}px`;
  canvas.width = Math.round(width * ratio);
  // Read the logical height before assigning the backing-store dimensions.
  canvas.height = Math.round(height * ratio);
  canvas.setAttribute('data-logical-height', String(height));
  const context = canvas.getContext('2d');
  context.scale(ratio, ratio);
  const left = 34;
  const right = width - 8;
  const top = difference ? 8 : 14;
  const bottom = height - (difference ? 8 : 21);
  const middle = (top + bottom) / 2;
  const frames = Math.max(1, Math.min(signals[0]?.length ?? 1, Math.round(sampleRate * 0.02)));
  let peak = difference ? 0.001 : 0.35;
  for (const signal of signals) for (let frame = 0; frame < frames; frame += 1) peak = Math.max(peak, Math.abs(signal[frame]) * 1.12);
  context.clearRect(0, 0, width, height);
  context.font = '9px ui-monospace, SFMono-Regular, monospace';
  context.textBaseline = 'middle';
  context.lineWidth = 0.65;
  context.strokeStyle = COLORS.grid;
  for (const fraction of [-1, 0, 1]) {
    const y = middle - fraction * (bottom - top) / 2;
    context.beginPath(); context.moveTo(left, y); context.lineTo(right, y); context.stroke();
    if (!difference) {
      context.fillStyle = COLORS.label;
      context.textAlign = 'right';
      context.fillText(fraction === 0 ? '0' : `${fraction > 0 ? '+' : '−'}${peak.toFixed(2)}`, left - 6, y);
    }
  }
  for (let tick = 0; tick <= 4; tick += 1) {
    const x = left + (right - left) * tick / 4;
    context.beginPath(); context.moveTo(x, top); context.lineTo(x, bottom); context.stroke();
    if (!difference) {
      context.fillStyle = COLORS.label;
      context.textAlign = tick === 0 ? 'left' : tick === 4 ? 'right' : 'center';
      context.fillText(`${tick * 5} ms`, x, height - 6);
    }
  }
  signals.forEach((signal, index) => {
    context.strokeStyle = difference ? COLORS.error : index === 0 ? COLORS.reference : COLORS.bypass;
    context.lineWidth = difference ? 1.3 : index === 0 ? 1.7 : 1.3;
    context.setLineDash(!difference && index === 1 ? [5, 4] : []);
    context.beginPath();
    for (let frame = 0; frame < frames; frame += 1) {
      const x = left + frame / Math.max(frames - 1, 1) * (right - left);
      const y = middle - signal[frame] / peak * (bottom - top) / 2;
      if (frame === 0) context.moveTo(x, y); else context.lineTo(x, y);
    }
    context.stroke();
  });
  context.setLineDash([]);
  return peak;
}
