// Data preparation and gradient-boosted trees (log loss, histogram splits).
const TARGET = 'Overall_Experience';
const RATINGS = { 'extremely poor': 0, 'poor': 1, 'needs improvement': 2, 'acceptable': 3, 'good': 4, 'excellent': 5 };
const ORDINAL = ['Seat_Comfort', 'Arrival_Time_Convenient', 'Catering', 'Onboard_Wifi_Service', 'Onboard_Entertainment',
  'Online_Support', 'Ease_of_Online_Booking', 'Onboard_Service', 'Legroom', 'Baggage_Handling', 'CheckIn_Service',
  'Cleanliness', 'Online_Boarding'];
const BINS = 64, L2 = 3;

function parseCSV(text) {
  const rows = []; let row = [], cell = '', quoted = false;
  text = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const head = rows.shift();
  return rows.filter(r => r.length > 1).map(r => Object.fromEntries(head.map((h, i) => [h.trim(), r[i] ?? ''])));
}

function merge(travel, survey) {
  if (!travel[0] || !('ID' in travel[0]) || !survey[0] || !('ID' in survey[0])) throw new Error('every file needs rows and an ID column.');
  const byId = new Map(survey.map(r => [r.ID, r]));
  return travel.filter(r => byId.has(r.ID)).map(r => ({ ...r, ...byId.get(r.ID) }));
}

// Returns numeric columns for train and test, mirroring the Python features.
function prepare(train, test) {
  if (!train.length || !test.length) throw new Error('no matching IDs between a travel file and its survey file.');
  if (!(TARGET in train[0])) throw new Error(TARGET + ' is missing from the training files.');
  const names = Object.keys(train[0]).filter(c => c !== 'ID' && c !== TARGET && c in test[0]).sort();
  const cols = {};
  const add = (name, fn) => { cols[name] = [train, test].map((set, s) => Float64Array.from(set, (r, i) => fn(s, i, r))); };
  for (const name of names) {
    const present = train.map(r => r[name]).filter(v => v !== '');
    if (ORDINAL.includes(name)) add(name, (s, i, r) => RATINGS[r[name].trim().toLowerCase()] ?? -1);
    else if (present.every(v => !isNaN(Number(v)))) {
      const sorted = present.map(Number).sort((a, b) => a - b), n = sorted.length;
      const median = n ? (sorted[(n - 1) >> 1] + sorted[n >> 1]) / 2 : 0;
      add(name, (s, i, r) => r[name] === '' ? median : Number(r[name]));
    } else {
      const counts = new Map();
      for (const r of train) { const v = r[name] || 'Missing'; counts.set(v, (counts.get(v) || 0) + 1); }
      const codes = new Map([...counts.keys()].sort().map((v, i) => [v, i]));
      add(name, (s, i, r) => codes.get(r[name] || 'Missing') ?? -1);
      if (['Customer_Type', 'Type_Travel', 'Travel_Class', 'Seat_Class'].includes(name))
        add(name + '_freq', (s, i, r) => (counts.get(r[name] || 'Missing') || 0) / train.length);
    }
  }
  const derive = (name, needs, fn) => {
    if (needs.every(c => c in cols)) add(name, (s, i) => fn(...needs.map(c => cols[c][s][i])));
  };
  derive('Delay_per_km', ['Arrival_Delay_in_Mins', 'Travel_Distance'], (a, d) => a / (d + 1));
  derive('Total_Delay', ['Arrival_Delay_in_Mins', 'Departure_Delay_in_Mins'], (a, d) => a + d);
  for (const [a, b] of [['Onboard_Service', 'Cleanliness'], ['Onboard_Wifi_Service', 'Online_Support'], ['Seat_Comfort', 'Legroom']])
    derive(a + '_minus_' + b, [a, b], (x, y) => x - y);
  derive('Long_Distance', ['Travel_Distance'], d => +(d > 1500));
  derive('Major_Delay', ['Arrival_Delay_in_Mins'], d => +(d > 60));
  const rated = ORDINAL.filter(c => c in cols);
  if (rated.length) {
    derive('Satisfaction_Sum', rated, (...v) => v.reduce((a, b) => a + b, 0));
    derive('Satisfaction_Mean', rated, (...v) => v.reduce((a, b) => a + b, 0) / v.length);
  }
  return Object.values(cols);
}

// Quantile bin edges from the training column.
function binColumns(cols) {
  const train = [], test = [];
  for (const [a, b] of cols) {
    const sorted = Float64Array.from(a).sort(), edges = [];
    for (let k = 1; k < BINS; k++) {
      const e = sorted[Math.floor(k * sorted.length / BINS)];
      if (e > sorted[0] && e !== edges[edges.length - 1]) edges.push(e);
    }
    const bin = v => { let lo = 0, hi = edges.length; while (lo < hi) { const m = (lo + hi) >> 1; if (v >= edges[m]) lo = m + 1; else hi = m; } return lo; };
    train.push(Uint8Array.from(a, bin)); test.push(Uint8Array.from(b, bin));
  }
  return [train, test];
}

function buildTree(X, rows, grad, hess, depth) {
  let G = 0, H = 0;
  for (const i of rows) { G += grad[i]; H += hess[i]; }
  const leaf = { value: -G / (H + L2) };
  if (depth === 0 || rows.length < 20) return leaf;
  let best = 1e-6, feature = -1, cut = 0;
  const g = new Float64Array(BINS), h = new Float64Array(BINS);
  for (let f = 0; f < X.length; f++) {
    const col = X[f]; g.fill(0); h.fill(0);
    for (const i of rows) { g[col[i]] += grad[i]; h[col[i]] += hess[i]; }
    let gl = 0, hl = 0;
    for (let b = 0; b < BINS - 1; b++) {
      gl += g[b]; hl += h[b];
      if (hl < 1 || H - hl < 1) continue;
      const gain = gl * gl / (hl + L2) + (G - gl) ** 2 / (H - hl + L2) - G * G / (H + L2);
      if (gain > best) { best = gain; feature = f; cut = b; }
    }
  }
  if (feature < 0) return leaf;
  const left = [], right = [];
  for (const i of rows) (X[feature][i] <= cut ? left : right).push(i);
  return { feature, cut, left: buildTree(X, left, grad, hess, depth - 1), right: buildTree(X, right, grad, hess, depth - 1) };
}

function predict(node, X, i) {
  while (node.value === undefined) node = X[node.feature][i] <= node.cut ? node.left : node.right;
  return node.value;
}

// Boosts on `rows`; with `valid` rows, stops after 50 rounds without improvement.
function boost(X, y, rows, valid, settings, onTree) {
  const score = new Float64Array(y.length), grad = new Float64Array(y.length), hess = new Float64Array(y.length);
  const trees = []; let bestLoss = Infinity, bestRound = 0, bestAcc = 0;
  for (let t = 0; t < settings.trees; t++) {
    for (const i of rows) { const p = 1 / (1 + Math.exp(-score[i])); grad[i] = p - y[i]; hess[i] = p * (1 - p); }
    const tree = buildTree(X, rows, grad, hess, settings.depth);
    trees.push(tree);
    for (const i of rows) score[i] += settings.rate * predict(tree, X, i);
    onTree(t + 1);
    if (!valid) continue;
    let loss = 0, correct = 0;
    for (const i of valid) {
      score[i] += settings.rate * predict(tree, X, i);
      loss += Math.log1p(Math.exp(y[i] ? -score[i] : score[i]));
      correct += +((score[i] > 0) === (y[i] === 1));
    }
    if (loss < bestLoss) { bestLoss = loss; bestRound = t + 1; bestAcc = correct / valid.length; }
    else if (t + 1 - bestRound >= 50) break;
  }
  return { trees, bestRound, bestAcc };
}

function run({ texts, settings }, send) {
  const [a, b, c, d] = texts.map(parseCSV);
  const train = merge(a, b), test = merge(c, d);
  const cols = prepare(train, test);
  const y = train.map(r => Number(r[TARGET]));
  if (y.some(v => v !== 0 && v !== 1)) throw new Error(TARGET + ' must be 0 or 1.');
  const [X, Xtest] = binColumns(cols);
  send({ log: `${train.length} training rows, ${test.length} test rows, ${X.length} features.` });

  // Stratified folds with a fixed seed.
  let seed = 42;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const fold = new Array(y.length);
  for (const label of [0, 1]) {
    const ids = [...y.keys()].filter(i => y[i] === label);
    for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
    ids.forEach((id, k) => { fold[id] = k % settings.folds; });
  }
  const K = settings.folds, all = [...y.keys()], accs = [], rounds = [];
  const tick = step => t => { if (t % 10 === 0) send({ progress: (step + t / settings.trees) / (K + 1) }); };
  for (let k = 0; k < K; k++) {
    send({ log: `Training fold ${k + 1} of ${K}…` });
    const r = boost(X, y, all.filter(i => fold[i] !== k), all.filter(i => fold[i] === k), settings, tick(k));
    accs.push(r.bestAcc); rounds.push(r.bestRound);
    send({ log: `Fold ${k + 1} accuracy ${r.bestAcc.toFixed(5)} at ${r.bestRound} trees.` });
  }
  const mean = v => v.reduce((s, x) => s + x, 0) / v.length;
  const n = Math.max(1, Math.round(mean(rounds)));
  send({ log: `Mean accuracy ${mean(accs).toFixed(5)}. Training final model with ${n} trees…` });
  const { trees } = boost(X, y, all, null, { ...settings, trees: n }, tick(K));
  const lines = test.map((r, i) => `${r.ID},${+(trees.reduce((s, t) => s + predict(t, Xtest, i), 0) > 0)}`);
  send({ log: 'Done. Your predictions are ready to download.', progress: 1 });
  send({ csv: 'ID,Overall_Experience\n' + lines.join('\n') + '\n' });
}

self.onmessage = ({ data }) => {
  try { run(data, m => self.postMessage(m)); }
  catch (e) { self.postMessage({ error: e.message }); }
};
