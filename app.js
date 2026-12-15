import { FIXTURES } from './src/fixtures.js';
import { runComparison, supportsOfflineAudio, createAuditioner } from './src/audio.js';
import { formatNumber, formatLevel } from './src/metrics.js';
import { drawPlot } from './src/plot.js';
import { runBrowserSuite } from './src/suite.js';

const $ = (id) => document.getElementById(id);
const fixtureInput = $('fixture');
const sampleRateInput = $('sample-rate');
const panInput = $('pan');
const auditioner = createAuditioner();
let comparison;
let selectedMode = 'implicit';
let selectedChannel = 0;
let busy = false;
let settingsFresh = false;
let playbackTimer;

for (const fixture of FIXTURES) {
  const option = document.createElement('option');
  option.value = fixture.id;
  option.textContent = fixture.label;
  fixtureInput.append(option);
}

function describeControls() {
  $('fixture-description').textContent = FIXTURES.find((fixture) => fixture.id === fixtureInput.value).description;
  const pan = Number(panInput.value);
  $('pan-value').textContent = `${pan === 0 ? 'Center' : pan < 0 ? 'Left' : 'Right'} · ${pan.toFixed(2)}`;
}

function playbackButtons() {
  $('play-reference').disabled = !comparison || !settingsFresh || busy;
  $('play-bypassed').disabled = !comparison || !settingsFresh || busy;
}

function stopPlayback() {
  auditioner.stop();
  clearTimeout(playbackTimer);
  $('play-status').textContent = 'Playback at 12% gain';
}

function updateGraph() {
  const explicit = selectedMode === 'explicit';
  $('scope-title').textContent = explicit ? 'Explicit stereo graph' : 'Implicit channel graph';
  const graph = $('routing-graph');
  graph.replaceChildren();
  const sourceChannels = comparison?.fixture.channels.length ?? 1;
  const nodes = [
    [`${sourceChannels}ch source`, 'node'],
    ...(explicit ? [['→', 'arrow'], ['2ch boundary', 'node boundary']] : []),
    ['→', 'arrow'], ['dry / 2ch bypass', 'node branch'], ['→', 'arrow'], ['panner', 'node'], ['→', 'arrow'], ['stereo output', 'node'],
  ];
  for (const [label, className] of nodes) {
    const span = document.createElement('span');
    span.textContent = label;
    span.className = className;
    graph.append(span);
  }
  graph.setAttribute('aria-label', `${sourceChannels} channel source, ${explicit ? 'explicit stereo boundary, ' : ''}two alternative routes: direct or bypassed stereo insert, then panner and stereo output.`);
}

function draw() {
  updateGraph();
  if (!comparison) return;
  const result = comparison[selectedMode];
  const ref = result.reference[selectedChannel];
  const bypass = result.bypassed[selectedChannel];
  drawPlot($('waveform'), [ref, bypass], comparison.sampleRate);
  const error = Float32Array.from(ref, (sample, index) => bypass[index] - sample);
  const peak = drawPlot($('difference'), [error], comparison.sampleRate, { difference: true });
  $('difference-scale').textContent = `Scale ±${formatNumber(peak, 3)}`;
  $('waveform').setAttribute('aria-label', `${selectedChannel === 0 ? 'Left' : 'Right'} channel reference and bypassed waveforms for the ${selectedMode} graph. See full-render measurements below.`);
  const body = $('channel-metrics');
  body.replaceChildren();
  for (const channel of result.metrics.channels) {
    const row = document.createElement('tr');
    const values = [channel.channel === 0 ? 'Left' : 'Right', formatNumber(channel.referenceRms, 5), formatNumber(channel.candidateRms, 5), formatLevel(channel), formatNumber(channel.maxAbsError, 5)];
    values.forEach((value, index) => {
      const cell = document.createElement(index === 0 ? 'th' : 'td');
      if (index === 0) cell.scope = 'row';
      cell.textContent = value;
      row.append(cell);
    });
    body.append(row);
  }
}

function updateCards() {
  for (const mode of ['implicit', 'explicit']) {
    const result = comparison[mode];
    const badge = $(`${mode}-badge`);
    badge.textContent = result.metrics.matches ? 'Matches' : 'Differs';
    badge.className = `result-badge ${result.metrics.matches ? 'match' : 'different'}`;
    $(`${mode}-level`).textContent = formatLevel(result.metrics);
    $(`${mode}-error`).textContent = formatNumber(result.metrics.maxAbsError, 5);
  }
}

async function run() {
  if (busy) return;
  stopPlayback();
  busy = true;
  $('run').disabled = true;
  $('run-suite').disabled = true;
  fixtureInput.disabled = sampleRateInput.disabled = panInput.disabled = true;
  $('center-pan').disabled = true;
  $('render-status').classList.remove('error');
  $('render-status').textContent = 'Rendering four independent audio graphs…';
  playbackButtons();
  try {
    comparison = await runComparison({ fixtureId: fixtureInput.value, sampleRate: Number(sampleRateInput.value), pan: Number(panInput.value) });
    settingsFresh = true;
    updateCards();
    draw();
    const implicit = comparison.implicit.metrics.matches ? 'matches' : 'differs';
    const explicit = comparison.explicit.metrics.matches ? 'matches' : 'differs';
    $('render-status').textContent = `Complete. Implicit route ${implicit}; explicit stereo route ${explicit}. ${comparison.fixture.frames.toLocaleString()} frames per channel checked.`;
  } catch (error) {
    settingsFresh = false;
    $('render-status').classList.add('error');
    $('render-status').textContent = `Could not render: ${error.message}`;
  } finally {
    busy = false;
    $('run').disabled = false;
    $('run-suite').disabled = false;
    fixtureInput.disabled = sampleRateInput.disabled = panInput.disabled = false;
    $('center-pan').disabled = false;
    playbackButtons();
  }
}

function settingsChanged() {
  describeControls();
  settingsFresh = false;
  stopPlayback();
  playbackButtons();
  $('render-status').textContent = 'Settings changed. Run comparison to update the results.';
}

async function play(which) {
  if (!comparison || !settingsFresh || busy) return;
  try {
    const duration = await auditioner.play(comparison[selectedMode][which], comparison.sampleRate);
    if (!duration) return;
    clearTimeout(playbackTimer);
    $('play-status').textContent = `Playing ${which === 'reference' ? 'reference' : 'bypassed'} · ${selectedMode} graph`;
    playbackTimer = setTimeout(() => { $('play-status').textContent = 'Playback at 12% gain'; }, duration * 1000 + 100);
  } catch (error) { $('play-status').textContent = error.message; }
}

$('run').addEventListener('click', run);
fixtureInput.addEventListener('change', settingsChanged);
sampleRateInput.addEventListener('change', settingsChanged);
panInput.addEventListener('input', settingsChanged);
$('center-pan').addEventListener('click', () => { panInput.value = '0'; settingsChanged(); });
$('play-reference').addEventListener('click', () => play('reference'));
$('play-bypassed').addEventListener('click', () => play('bypassed'));
$('stop').addEventListener('click', stopPlayback);
document.querySelectorAll('[data-mode]').forEach((button) => {
  button.addEventListener('click', () => {
    selectedMode = button.dataset.mode;
    stopPlayback();
    document.querySelectorAll('[data-mode]').forEach((item) => {
      const selected = item.dataset.mode === selectedMode;
      item.setAttribute('aria-pressed', String(selected));
      item.classList.toggle('selected', selected);
    });
    draw();
  });
});
document.querySelectorAll('[data-channel]').forEach((button) => {
  button.addEventListener('click', () => {
    selectedChannel = Number(button.dataset.channel);
    document.querySelectorAll('[data-channel]').forEach((item) => item.setAttribute('aria-pressed', String(Number(item.dataset.channel) === selectedChannel)));
    draw();
  });
});
$('run-suite').addEventListener('click', async () => {
  if (busy) return;
  stopPlayback();
  busy = true;
  playbackButtons();
  $('run-suite').disabled = $('run').disabled = true;
  const status = $('suite-status');
  status.className = 'suite-status';
  status.textContent = 'Running browser checks…';
  try {
    const report = await runBrowserSuite((_result, count) => {
      if (count % 10 === 0) status.textContent = `${count} checks completed…`;
    });
    status.classList.add(report.failed === 0 ? 'success' : 'failure');
    status.textContent = `${report.passed}/${report.total} passed in this browser. ${report.failed} failed. Includes both 44.1 kHz and 48 kHz.`;
  } catch (error) {
    status.classList.add('failure');
    status.textContent = `Suite could not finish: ${error.message}`;
  } finally {
    busy = false;
    $('run-suite').disabled = $('run').disabled = false;
    playbackButtons();
  }
});

let redrawFrame;
new ResizeObserver(() => {
  cancelAnimationFrame(redrawFrame);
  redrawFrame = requestAnimationFrame(draw);
}).observe($('waveform'));
window.addEventListener('pagehide', stopPlayback);
document.addEventListener('visibilitychange', () => { if (document.hidden) stopPlayback(); });
describeControls();
updateGraph();
if (supportsOfflineAudio()) run();
else {
  $('render-status').classList.add('error');
  $('render-status').textContent = 'Offline audio rendering is unavailable in this browser. Try a current browser with Web Audio support.';
  $('run').disabled = $('run-suite').disabled = true;
}
