// Lower triangle of cholesky_lower in analysis/exports/model.json.
// Keep just the factor so all three views use the same data, even offline.
const tickers = ['GLD', 'IWM', 'QQQ', 'SPY', 'TLT'];
const factor = [
  [0.010590782111724846],
  [0.0011679882914320675, 0.01387558269363205],
  [0.00107183751276997, 0.01025378204918846, 0.007934353081730617],
  [0.0007969761091834508, 0.009418823840217722, 0.004073052839631447, 0.003011787874560817],
  [0.001926712594775554, -0.002554330969364534, -0.00029421633386139044, -0.0015751324991468273, 0.008665275421960503],
];

// Σ = L Lᵀ. Zeros above the diagonal are implicit in the stored rows.
const covariance = factor.map(row => factor.map(other =>
  row.reduce((sum, value, k) => sum + value * (other[k] ?? 0), 0)
));
const correlation = covariance.map((row, i) => row.map((value, j) =>
  value / Math.sqrt(covariance[i][i] * covariance[j][j])
));

const views = [
  {
    name: 'Daily return correlations',
    columns: tickers,
    data: correlation,
    scale: 1,
    note: 'QQQ and SPY moved closely together (0.930). TLT tended to move in the opposite direction to SPY (−0.283).',
  },
  {
    name: 'Daily return covariance matrix',
    columns: tickers,
    data: covariance,
    scale: 10000,
    note: 'The diagonal shows each ETF’s variance. Other cells show pairwise covariance. Values are in squared percentage points.',
  },
  {
    name: 'Cholesky factor of daily covariance',
    columns: ['Z₁', 'Z₂', 'Z₃', 'Z₄', 'Z₅'],
    data: factor,
    scale: 100,
    note: 'Each column represents an independent normal draw. To simulate an ETF’s daily return, multiply its row by the draws and add its mean. Coefficients are in percentage points.',
  },
];

const figure = document.querySelector('.matrix');
const matrix = figure.querySelector('table');
const buttons = figure.querySelectorAll('button');
const header = matrix.createTHead().insertRow();
const body = matrix.createTBody();

function addHeading(row, text, scope) {
  const th = document.createElement('th');
  th.scope = scope;
  th.textContent = text;
  row.append(th);
}

function showMatrix(view) {
  buttons.forEach((button, i) => button.setAttribute('aria-pressed', views[i] === view));
  matrix.setAttribute('aria-label', view.name);
  header.replaceChildren();
  addHeading(header, 'ETF', 'col');
  view.columns.forEach(label => addHeading(header, label, 'col'));
  body.replaceChildren();

  const max = Math.max(...view.data.flat().map(Math.abs));
  view.data.forEach((row, i) => {
    const tr = body.insertRow();
    addHeading(tr, tickers[i], 'row');
    tickers.forEach((_, j) => {
      const td = tr.insertCell();
      const value = row[j] ?? 0;
      td.textContent = (value * view.scale).toFixed(3).replace('-', '−');
      if (value === 0) {
        td.style.color = 'var(--muted)';
        return;
      }
      const intensity = Math.sqrt(Math.abs(value) / max);
      const rgb = value > 0 ? '222, 192, 139' : '145, 167, 203';
      const bright = intensity > .58;
      const opacity = bright ? .26 + .6 * intensity : .06 + .74 * intensity;
      td.style.backgroundColor = `rgba(${rgb}, ${opacity})`;
      td.style.color = bright ? 'var(--bg)' : 'var(--ink)';
    });
  });
  figure.querySelector('figcaption').textContent = view.note;
}

buttons.forEach((button, i) => button.onclick = () => showMatrix(views[i]));
showMatrix(views[0]);
figure.hidden = false;
