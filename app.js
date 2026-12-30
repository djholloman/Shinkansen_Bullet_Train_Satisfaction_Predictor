const $ = id => document.getElementById(id);
const FILES = ['travelTrain', 'surveyTrain', 'travelTest', 'surveyTest'];
let worker, csv;

const log = text => { $('log').textContent += '\n' + text; $('log').scrollTop = 1e9; };
const finish = () => { worker?.terminate(); $('run').disabled = false; $('stop').disabled = true; };

$('run').onclick = async () => {
  const files = FILES.map(id => $(id).files[0]);
  const sample = files.every(f => !f);
  if (!sample && files.some(f => !f)) { $('log').textContent = 'Choose all four CSV files, or none to use the sample data.'; return; }
  const settings = {};
  for (const id of ['trees', 'rate', 'depth', 'folds']) {
    const el = $(id);
    if (!el.value || !el.checkValidity()) { el.reportValidity(); return; }
    settings[id] = Number(el.value);
  }
  $('run').disabled = true; $('stop').disabled = false; $('save').disabled = true;
  $('log').textContent = 'Reading files…'; $('bar').value = 0;
  let texts;
  try {
    texts = await Promise.all(sample ? FILES.map(async name => {
      const res = await fetch(`sample/${name}.csv`);
      if (!res.ok) throw new Error(`sample/${name}.csv was not found.`);
      return res.text();
    }) : files.map(f => f.text()));
  } catch (e) {
    log('Stopped: ' + e.message); $('run').disabled = false; $('stop').disabled = true; return;
  }
  if ($('stop').disabled) return;
  worker = new Worker('worker.js');
  worker.onmessage = ({ data }) => {
    if (data.log) log(data.log);
    if (data.progress !== undefined) $('bar').value = data.progress;
    if (data.csv) { csv = data.csv; $('save').disabled = false; finish(); }
    if (data.error) { log('Stopped: ' + data.error); finish(); }
  };
  worker.onerror = e => { log('Stopped: ' + e.message); finish(); };
  worker.postMessage({ texts, settings });
};

$('stop').onclick = () => { finish(); log('Stopped.'); };

$('save').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = 'submission.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
