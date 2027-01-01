import { addFrame, countFrames, deleteUpTo } from './db.js';

const DEFAULTS = {
  intervalMin: 5, scope: 'tab', sensitivity: 'medium', minGapSec: 2, quality: 80, poll: true,
  autoScroll: true, stepSec: 3.5, stepPct: 50,
};
const PAUSE_MS = 300;                            // pause between two auto-scroll steps
const SENS = { low: 40, medium: 4, high: 1 };   // cells (on the 64x64 grid) that must differ to count as a change
const GRID = 64;
const CELL_DELTA = 10;                           // minimum brightness difference for one cell
const MAX_FRAMES = 300;                          // above this, export early so the file stays small

// ---------- state & settings ----------
const getSettings = async () => ({ ...DEFAULTS, ...(await chrome.storage.local.get('settings')).settings });
const getState = async () => ({ recording: false, tabId: null, ...(await chrome.storage.local.get('state')).state });
const setState = (state) => chrome.storage.local.set({ state });

const contentCfg = (s, st) => ({
  poll: s.poll, pollMs: Math.max(s.minGapSec * 1000, 5000),
  auto: s.autoScroll, stepMs: s.stepSec * 1000, stepFrac: s.stepPct / 100, pauseMs: PAUSE_MS,
  viewArea: st.viewArea || 0,
});
// Auto-scroll always records exactly one tab.
const anyTab = (s) => s.scope === 'any' && !s.autoScroll;
const isTarget = (st, s, tabId) => st.recording && (anyTab(s) || st.tabId === tabId);

async function updateBadge() {
  const st = await getState();
  const count = await countFrames();
  await chrome.action.setBadgeBackgroundColor({ color: st.recording ? '#c62828' : '#757575' });
  await chrome.action.setBadgeText({ text: st.recording || count ? String(count) : '' });
}

// ---------- change detection by image comparison ----------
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

// ---------- capture ----------
let chain = Promise.resolve(), timer = null, lastAt = 0;
// Captures run one after another, never overlapping.
const queued = (fn) => (chain = chain.then(fn, fn));

async function requestCapture(tabId) {
  if (timer) return;
  const s = await getSettings();
  const wait = Math.max(0, lastAt + s.minGapSec * 1000 - Date.now());
  timer = setTimeout(() => { timer = null; queued(() => capture(tabId)); }, wait);
}

// Returns 'saved' (new frame stored), 'same' (no real difference), 'skipped' (could not capture) or 'off'.
async function capture(tabId) {
  try {
    const [st, s] = await Promise.all([getState(), getSettings()]);
    if (!isTarget(st, s, tabId)) return 'off';
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    if (!tab?.active) return 'skipped';                     // only the visible tab can be captured
    if (anyTab(s)) {
      const win = await chrome.windows.getLastFocused();
      if (win.id !== tab.windowId) return 'skipped';
    }
    const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'jpeg', quality: s.quality });
    lastAt = Date.now();
    const blob = await (await fetch(dataUrl)).blob();
    const bmp = await createImageBitmap(blob);
    const sig = signature(bmp);
    const { width: w, height: h } = bmp;
    bmp.close();

    const prev = await getSig();
    if (prev && diffCells(prev, sig) < SENS[s.sensitivity]) return 'same';   // not different enough -> skip
    await setSig(sig);
    await addFrame({ ts: Date.now(), url: tab.url || '', w, h, blob });
    await updateBadge();
    if (await countFrames() >= MAX_FRAMES) exportNow();
    return 'saved';
  } catch (e) {
    console.warn('[ScreenLog] capture failed:', e);
    return 'skipped';
  }
}

// ---------- PDF export ----------
let exporting = false;

async function ensureOffscreen() {
  const ctx = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
  if (ctx.length) return;
  await chrome.offscreen.createDocument({
    url: 'offscreen.html',
    reasons: ['BLOBS'],
    justification: 'Build the PDF from the captures and create a blob URL for the download.',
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

// Frames are deleted from storage only after the PDF has finished downloading.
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

// ---------- start / stop ----------
async function tellTab(tabId, on, s, st) {
  try {
    await chrome.tabs.sendMessage(tabId, { type: 'rec', on, cfg: contentCfg(s, st) });
  } catch {
    // Tab was open before the extension was installed: inject the content script (it says "hello" itself).
    if (on) {
      await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, files: ['content.js'] })
        .catch(() => {});
    }
  }
}

// Is any frame in the tab still auto-scrolling?
async function stillScrolling(tabId) {
  try {
    const res = await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      func: () => window.__screenLogAuto === true,
    });
    return res.some((r) => r.result);
  } catch { return false; }
}

async function start() {
  const s = await getSettings();
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!tab) return { ok: false, error: 'No active tab found.' };
  const st = { recording: true, tabId: tab.id, startedAt: Date.now(), viewArea: (tab.width || 0) * (tab.height || 0) };
  await setState(st);
  sigCache = null;
  await chrome.storage.session.remove('sig');
  await chrome.alarms.clear('export');
  // Auto-scroll: export once when scrolling ends, not on a timer.
  if (!s.autoScroll) await chrome.alarms.create('export', { periodInMinutes: Math.max(1, s.intervalMin) });
  const tabs = anyTab(s) ? await chrome.tabs.query({}) : [tab];
  await Promise.all(tabs.map((t) => tellTab(t.id, true, s, st)));
  await updateBadge();
  if (!s.autoScroll) requestCapture(tab.id);
  return { ok: true };
}

async function stop() {
  const [s, st] = await Promise.all([getSettings(), getState()]);
  if (!st.recording) return { ok: true, exported: { ok: false, empty: true } };
  await setState({ recording: false, tabId: null });
  await chrome.alarms.clear('export');
  const tabs = await chrome.tabs.query({});
  await Promise.all(tabs.map((t) => tellTab(t.id, false, s, st)));
  const res = await exportNow();           // export whatever is left
  await updateBadge();
  return { ok: true, exported: res };
}

chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  const [st, s] = await Promise.all([getState(), getSettings()]);
  if (!isTarget(st, s, tabId)) return;
  await tellTab(tabId, true, s, st);
  if (!s.autoScroll) requestCapture(tabId);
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
        return { on: isTarget(st, s, tabId), cfg: contentCfg(s, st) };
      }
      case 'changed': {
        const [st, s] = await Promise.all([getState(), getSettings()]);
        if (isTarget(st, s, tabId) && !s.autoScroll) requestCapture(tabId);
        return { ok: true };
      }
      case 'step':                       // auto-scroll: capture now; the page scrolls on after the capture
        return { status: await queued(() => capture(tabId)) };
      case 'autoEnd': {                  // one frame is done; when all are done, export the PDF
        const [st, s] = await Promise.all([getState(), getSettings()]);
        if (!isTarget(st, s, tabId) || !s.autoScroll) return { ok: false };
        if (await stillScrolling(tabId)) return { ok: true, waiting: true };
        return stop();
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
  // Browser restarted: do not resume recording, but unexported frames are kept for the next PDF.
  await setState({ recording: false, tabId: null });
  await chrome.alarms.clear('export');
  updateBadge();
});
