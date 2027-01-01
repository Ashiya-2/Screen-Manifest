const $ = (id) => document.getElementById(id);
const FIELDS = ['autoScroll', 'stepSec', 'stepPct', 'intervalMin', 'scope', 'sensitivity', 'minGapSec', 'quality', 'poll'];
const CHECKS = ['autoScroll', 'poll'];
const call = (type, extra) => chrome.runtime.sendMessage({ type, ...extra });
let loaded = false;

const readSettings = () => ({
  autoScroll: $('autoScroll').checked,
  stepSec: Math.min(10, Math.max(1, Number($('stepSec').value) || 3.5)),
  stepPct: Math.min(100, Math.max(10, Number($('stepPct').value) || 50)),
  intervalMin: Math.min(240, Math.max(1, Number($('intervalMin').value) || 5)),
  scope: $('scope').value,
  sensitivity: $('sensitivity').value,
  minGapSec: Math.min(60, Math.max(1, Number($('minGapSec').value) || 2)),
  quality: Math.min(100, Math.max(30, Number($('quality').value) || 80)),
  poll: $('poll').checked,
});

async function refresh() {
  const st = await call('status');
  if (!st?.state) return;
  if (!loaded) {
    for (const f of FIELDS) {
      if (CHECKS.includes(f)) $(f).checked = st.settings[f]; else $(f).value = st.settings[f];
    }
    loaded = true;
  }
  const rec = st.state.recording;
  for (const f of FIELDS) $(f).disabled = rec;
  $('toggle').textContent = rec ? 'Stop & export PDF' : 'Start';
  $('toggle').classList.toggle('rec', rec);
  $('status').classList.toggle('rec', rec);
  $('export').disabled = !st.count;
  let text = rec ? (st.settings.autoScroll ? '● Scrolling and capturing' : '● Recording') : 'Off';
  text += ` — ${st.count} ${st.count === 1 ? 'capture' : 'captures'} waiting`;
  if (rec && st.nextExportAt) {
    const sec = Math.max(0, Math.round((st.nextExportAt - Date.now()) / 1000));
    text += `\nNext PDF in ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
  }
  $('status').innerText = text;
}

for (const f of FIELDS) $(f).addEventListener('change', () => call('saveSettings', { settings: readSettings() }));

$('toggle').addEventListener('click', async () => {
  const st = await call('status');
  if (st.state.recording) await call('stop');
  else { await call('saveSettings', { settings: readSettings() }); await call('start'); }
  refresh();
});
$('export').addEventListener('click', async () => { await call('exportNow'); setTimeout(refresh, 500); });

refresh();
setInterval(refresh, 1000);
