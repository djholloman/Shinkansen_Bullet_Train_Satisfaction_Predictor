const $ = id => document.getElementById(id);
const FILES = ['travelTrain', 'surveyTrain', 'travelTest', 'surveyTest'];
let worker, csv;

const log = text => { $('log').textContent += '\n' + text; $('log').scrollTop = 1e9; };
const finish = () => { worker.terminate(); $('run').disabled = false; $('stop').disabled = true; };

$('run').onclick = async () => {
  const files = FILES.map(id => $(id).files[0]);
  if (files.some(f => !f)) { $('log').textContent = 'Choose all four CSV files first.'; return; }
  const settings = {};
  for (const id of ['trees', 'rate', 'depth', 'folds']) {
    const el = $(id);
    if (!el.value || !el.checkValidity()) { el.reportValidity(); return; }
    settings[id] = Number(el.value);
  }
  $('run').disabled = true; $('stop').disabled = false; $('save').disabled = true;
  $('log').textContent = 'Reading files…'; $('bar').value = 0;
  const texts = await Promise.all(files.map(f => f.text()));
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
