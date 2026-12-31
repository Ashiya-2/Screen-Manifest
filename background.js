import { addFrame, countFrames, deleteUpTo } from './db.js';

const DEFAULTS = { intervalMin: 5, scope: 'tab', sensitivity: 'medium', minGapSec: 2, quality: 80, poll: true };
const SENS = { low: 40, medium: 4, high: 1 };   // số ô (trên lưới 64x64) phải đổi thì mới tính là "có thay đổi"
const GRID = 64;
const CELL_DELTA = 10;                           // chênh lệch độ sáng tối thiểu của một ô
const MAX_FRAMES = 300;                          // quá số này thì xuất sớm để file không phình to

// ---------- state & settings ----------
const getSettings = async () => ({ ...DEFAULTS, ...(await chrome.storage.local.get('settings')).settings });
const getState = async () => ({ recording: false, tabId: null, ...(await chrome.storage.local.get('state')).state });
const setState = (state) => chrome.storage.local.set({ state });

const contentCfg = (s) => ({ poll: s.poll, pollMs: Math.max(s.minGapSec * 1000, 5000) });
const isTarget = (st, s, tabId) => st.recording && (s.scope === 'any' || st.tabId === tabId);

async function updateBadge() {
  const st = await getState();
  const count = await countFrames();
  await chrome.action.setBadgeBackgroundColor({ color: st.recording ? '#c62828' : '#757575' });
  await chrome.action.setBadgeText({ text: st.recording || count ? String(count) : '' });
}

// ---------- phát hiện thay đổi bằng so sánh ảnh ----------
let sigCache = null;
function signature(bmp) {
  const c = new OffscreenCanvas(GRID, GRID);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, 0, 0, GRID, GRID);
  const d = ctx.getImageData(0, 0, GRID, GRID).data;
  const sig = new Array(GRID * GRID);
  for (let i = 0; i < sig.length; i++) sig[i] = (d[i * 4] * 3 + d[i * 4 + 1] * 6 + d[i * 4 + 2]) / 10 | 0;
  return sig;
}
function diffCells(a, b) {
  let nDiff = 0;
  for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > CELL_DELTA) nDiff++;
  return nDiff;
}
const getSig = async () => sigCache ?? (sigCache = (await chrome.storage.session.get('sig')).sig ?? null);
const setSig = (sig) => { sigCache = sig; return chrome.storage.session.set({ sig }); };

// ---------- chụp ----------
let busy = false, timer = null, lastAt = 0;

async function requestCapture(tabId) {
  if (timer) return;
  const s = await getSettings();
  const wait = Math.max(0, lastAt + s.minGapSec * 1000 - Date.now());
  timer = setTimeout(() => { timer = null; capture(tabId); }, wait);
}

async function capture(tabId) {
  if (busy) return;
  busy = true;
  try {
    const [st, s] = await Promise.all([getState(), getSettings()]);
    if (!isTarget(st, s, tabId)) return;
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    if (!tab?.active) return;                               // chỉ chụp được tab đang hiển thị
    if (s.scope === 'any') {
      const win = await chrome.windows.getLastFocused();
      if (win.id !== tab.windowId) return;
    }
    const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'jpeg', quality: s.quality });
    lastAt = Date.now();
    const blob = await (await fetch(dataUrl)).blob();
    const bmp = await createImageBitmap(blob);
    const sig = signature(bmp);
    const { width: w, height: h } = bmp;
    bmp.close();

    const prev = await getSig();
    if (prev && diffCells(prev, sig) < SENS[s.sensitivity]) return;   // không khác đáng kể -> bỏ qua
    await setSig(sig);
    await addFrame({ ts: Date.now(), url: tab.url || '', w, h, blob });
    await updateBadge();
    if (await countFrames() >= MAX_FRAMES) exportNow();
  } catch (e) {
    console.warn('[ScreenLog] capture failed:', e);
  } finally {
    busy = false;
  }
}

// ---------- xuất PDF ----------
let exporting = false;

async function ensureOffscreen() {
  const ctx = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
  if (ctx.length) return;
  await chrome.offscreen.createDocument({
    url: 'offscreen.html',
    reasons: ['BLOBS'],
    justification: 'Ghép ảnh chụp thành PDF và tạo blob URL để tải xuống.',
  });
}

const stamp = (ts, withDate) => {
  const d = new Date(ts), p = (x) => String(x).padStart(2, '0');
  const time = `${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
  return withDate ? `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${time}` : time;
};

async function exportNow() {
  if (exporting) return { ok: false, busy: true };
  exporting = true;
  try {
    if (!(await countFrames())) return { ok: false, empty: true };
    await ensureOffscreen();
    const res = await chrome.runtime.sendMessage({ target: 'offscreen', type: 'build' });
    if (!res?.ok) return res ?? { ok: false };
    const filename = `ScreenLog/ScreenLog_${stamp(res.from, true)}-${stamp(res.to)}_${res.count}p.pdf`;
    const id = await chrome.downloads.download({ url: res.url, filename, saveAs: false, conflictAction: 'uniquify' });
    const { pending = {} } = await chrome.storage.session.get('pending');
    pending[id] = { url: res.url, maxId: res.maxId };
    await chrome.storage.session.set({ pending });
    return { ok: true, count: res.count, filename };
  } catch (e) {
    console.warn('[ScreenLog] export failed:', e);
    return { ok: false, error: String(e) };
  } finally {
    exporting = false;
  }
}

// Chỉ xoá ảnh khỏi bộ nhớ tạm sau khi file PDF đã tải xong.
chrome.downloads.onChanged.addListener(async (d) => {
  const done = d.state?.current;
  if (done !== 'complete' && done !== 'interrupted') return;
  const { pending = {} } = await chrome.storage.session.get('pending');
  const p = pending[d.id];
  if (!p) return;
  if (done === 'complete') await deleteUpTo(p.maxId);
  delete pending[d.id];
  await chrome.storage.session.set({ pending });
  chrome.runtime.sendMessage({ target: 'offscreen', type: 'revoke', url: p.url }).catch(() => {});
  updateBadge();
});

chrome.alarms.onAlarm.addListener((a) => { if (a.name === 'export') exportNow(); });

// ---------- bật / tắt ----------
async function tellTab(tabId, on, s) {
  try {
    await chrome.tabs.sendMessage(tabId, { type: 'rec', on, cfg: contentCfg(s) });
  } catch {
    // Tab mở từ trước khi cài extension: chèn content script (nó sẽ tự "hello").
    if (on) await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] }).catch(() => {});
  }
}

async function start() {
  const s = await getSettings();
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!tab) return { ok: false, error: 'Không tìm thấy tab đang mở.' };
  await setState({ recording: true, tabId: tab.id, startedAt: Date.now() });
  sigCache = null;
  await chrome.storage.session.remove('sig');
  await chrome.alarms.create('export', { periodInMinutes: Math.max(1, s.intervalMin) });
  const tabs = s.scope === 'any' ? await chrome.tabs.query({}) : [tab];
  await Promise.all(tabs.map((t) => tellTab(t.id, true, s)));
  await updateBadge();
  requestCapture(tab.id);
  return { ok: true };
}

async function stop() {
  const s = await getSettings();
  await setState({ recording: false, tabId: null });
  await chrome.alarms.clear('export');
  const tabs = await chrome.tabs.query({});
  await Promise.all(tabs.map((t) => tellTab(t.id, false, s)));
  const res = await exportNow();           // xuất nốt phần còn lại
  await updateBadge();
  return { ok: true, exported: res };
}

chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  const [st, s] = await Promise.all([getState(), getSettings()]);
  if (!isTarget(st, s, tabId)) return;
  await tellTab(tabId, true, s);
  requestCapture(tabId);
});

chrome.tabs.onRemoved.addListener(async (tabId) => {
  const [st, s] = await Promise.all([getState(), getSettings()]);
  if (st.recording && s.scope === 'tab' && st.tabId === tabId) stop();
});

// ---------- messages ----------
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.target === 'offscreen') return;
  (async () => {
    const tabId = sender.tab?.id;
    switch (msg.type) {
      case 'hello': {
        const [st, s] = await Promise.all([getState(), getSettings()]);
        return { on: isTarget(st, s, tabId), cfg: contentCfg(s) };
      }
      case 'changed': {
        const [st, s] = await Promise.all([getState(), getSettings()]);
        if (isTarget(st, s, tabId)) requestCapture(tabId);
        return { ok: true };
      }
      case 'start': return start();
      case 'stop': return stop();
      case 'exportNow': return exportNow();
      case 'saveSettings':
        await chrome.storage.local.set({ settings: { ...DEFAULTS, ...msg.settings } });
        return { ok: true };
      case 'status': {
        const [st, s, count, alarm] = await Promise.all(
          [getState(), getSettings(), countFrames(), chrome.alarms.get('export')]);
        return { state: st, settings: s, count, nextExportAt: alarm?.scheduledTime ?? null };
      }
    }
  })().then(sendResponse, (e) => sendResponse({ ok: false, error: String(e) }));
  return true;
});

chrome.runtime.onInstalled.addListener(updateBadge);
chrome.runtime.onStartup.addListener(async () => {
  // Trình duyệt vừa mở lại: không tự ghi tiếp, nhưng ảnh chưa xuất vẫn còn và sẽ vào PDF kế tiếp.
  await setState({ recording: false, tabId: null });
  await chrome.alarms.clear('export');
  updateBadge();
});
