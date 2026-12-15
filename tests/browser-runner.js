import { runBrowserSuite } from '../src/suite.js';

const button = document.getElementById('run-tests');
const status = document.getElementById('test-status');
const output = document.getElementById('results');
button.addEventListener('click', async () => {
  button.disabled = true;
  document.documentElement.dataset.testState = 'running';
  status.textContent = 'Running…';
  output.textContent = 'Rendering independently constructed graphs…';
  try {
    const result = await runBrowserSuite((_case, count) => { if (count % 10 === 0) status.textContent = `${count} checks completed…`; });
    output.textContent = JSON.stringify(result, null, 2);
    status.textContent = `${result.passed}/${result.total} passed; ${result.failed} failed.`;
    document.documentElement.dataset.testState = result.failed === 0 ? 'passed' : 'failed';
  } catch (error) {
    output.textContent = JSON.stringify({ error: error.message }, null, 2);
    status.textContent = 'Could not finish.';
    document.documentElement.dataset.testState = 'error';
  } finally { button.disabled = false; }
});
