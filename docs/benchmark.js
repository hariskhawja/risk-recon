// Use the full-precision medians in the disclosure for both chart scales.
const controls = document.querySelector('#benchmark .switch');
const rows = document.querySelectorAll('.row');
const results = [document.querySelector('#fastest'), document.querySelector('#numpy')];

function showMetric(runtime) {
  const values = results.map(result => {
    const cell = result.cells[runtime ? 3 : 2];
    return Number(cell.textContent.replace(',', ''));
  });
  const maximum = Math.max(...values);

  rows.forEach((row, index) => {
    const value = values[index];
    row.querySelector('.bar').style.width = (100 * value / maximum) + '%';
    row.querySelector('b').textContent = runtime ? value.toFixed(2) : value.toLocaleString('en-US');
    row.querySelector('.measurement span').textContent = runtime ? 'seconds' : 'paths/s';
  });

  document.querySelector('#direction').textContent = runtime ? 'Lower is better.' : 'Higher is better.';
  controls.children[0].setAttribute('aria-pressed', !runtime);
  controls.children[1].setAttribute('aria-pressed', runtime);
}

controls.children[0].onclick = () => showMetric(false);
controls.children[1].onclick = () => showMetric(true);
controls.hidden = false;
