// Runs in the page (and in large enough iframes). Two modes:
//  - Auto-scroll: capture, scroll one step, capture, ... until nothing scrolls, then tell background to export.
//  - Watch: detect changes (DOM, scroll, resize) and tell background to capture.
(() => {
  if (window.__screenLogPdf) return;
  window.__screenLogPdf = true;

  const isTop = window === window.top;
  const END_WAIT_MS = 3000;   // when nothing scrolls, wait this long; finish only if nothing new appears
  const RETRY_MS = 1000;      // capture failed (tab hidden...): retry after this long

  let cfg = {
    settleMs: 700, maxWaitMs: 4000, poll: true, pollMs: 5000,
    auto: false, stepMs: 3500, stepFrac: 0.5, pauseMs: 300, viewArea: 0,
  };
  let on = false, observer = null, timer = null, firstAt = 0, pollTimer = null, autoRun = 0;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // Send to background; returns null if the extension was just reloaded.
  const send = async (msg) => {
    try { return await chrome.runtime.sendMessage(msg); }
    catch { if (!chrome.runtime?.id) stop(); return null; }
  };

  // A sub-frame takes part only if it fills much of the view (a document viewer); ads and embeds are skipped.
  const qualifies = () => isTop ||
    (innerWidth >= 300 && innerHeight >= 200 && innerWidth * innerHeight >= 0.3 * cfg.viewArea);

  // ---------- watch mode ----------
  // Wait until the page is quiet for settleMs; if it keeps changing, report anyway after maxWaitMs.
  const bump = () => {
    if (!on || document.hidden) return;
    const now = Date.now();
    if (!timer) firstAt = now;
    clearTimeout(timer);
    const wait = Math.max(0, Math.min(cfg.settleMs, firstAt + cfg.maxWaitMs - now));
    timer = setTimeout(() => { timer = null; send({ type: 'changed', why: 'change' }); }, wait);
  };

  function watch() {
    observer = new MutationObserver(bump);
    observer.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
    addEventListener('scroll', bump, { capture: true, passive: true });
    addEventListener('resize', bump, { passive: true });
    document.addEventListener('visibilitychange', bump);
    // Periodic check to catch changes that do not touch the DOM (video, canvas).
    if (cfg.poll && isTop) {
      pollTimer = setInterval(() => { if (!document.hidden) send({ type: 'changed', why: 'poll' }); }, cfg.pollMs);
    }
    send({ type: 'changed', why: 'start' });
  }

  // ---------- auto-scroll mode ----------
  const remaining = (el) => el.scrollHeight - el.clientHeight - el.scrollTop;

  // Walk every element, including inside shadow DOM.
  function* allElements(root) {
    for (const el of root.querySelectorAll('*')) {
      yield el;
      if (el.shadowRoot) yield* allElements(el.shadowRoot);
    }
  }

  // Largest scrollable area on screen: the whole page, or a reading pane inside it.
  function findTarget(stuck) {
    const vw = innerWidth, vh = innerHeight;
    const usable = (el) => remaining(el) > 2 && stuck.get(el) !== el.scrollHeight;
    let best = null, bestArea = 0;

    const doc = document.scrollingElement;
    if (doc && usable(doc)) { best = doc; bestArea = vw * vh; }
    for (const el of allElements(document)) {
      if (el === doc || el.clientHeight < 100 || !usable(el)) continue;
      const oy = getComputedStyle(el).overflowY;
      if (oy !== 'auto' && oy !== 'scroll' && oy !== 'overlay') continue;
      const r = el.getBoundingClientRect();
      const w = Math.min(r.right, vw) - Math.max(r.left, 0);
      const h = Math.min(r.bottom, vh) - Math.max(r.top, 0);
      if (w <= 0 || h <= 0) continue;
      const area = w * h;
      if (area < vw * vh * 0.25) continue;   // skip small scroll boxes (menus, comment boxes...)
      if (area > bestArea) { best = el; bestArea = area; }
    }
    return best;
  }

  const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

  // Scroll one step; returns how many pixels it actually moved.
  function scrollStep(target, alive) {
    return new Promise((resolve) => {
      const startTop = target.scrollTop;
      const viewH = target === document.scrollingElement ? innerHeight : target.clientHeight;
      const distance = viewH * cfg.stepFrac;
      let t0 = null;
      const frame = (now) => {
        if (!alive()) return resolve(0);
        if (t0 === null) t0 = now;
        const p = Math.min((now - t0) / cfg.stepMs, 1);
        target.scrollTo({ top: startTop + distance * ease(p), behavior: 'instant' });
        if (p < 1) requestAnimationFrame(frame);
        else resolve(target.scrollTop - startTop);
      };
      requestAnimationFrame(frame);
    });
  }

  // Ask background to capture and wait for it; if it could not, retry instead of scrolling on.
  async function shot(alive) {
    while (alive()) {
      const r = await send({ type: 'step' });
      if (!r || r.status !== 'skipped') return;
      await sleep(RETRY_MS);
    }
  }

  async function runAuto() {
    const my = ++autoRun;
    const alive = () => on && my === autoRun;
    window.__screenLogAuto = true;
    const stuck = new Map();    // areas that would not move -> their scrollHeight at that moment
    let waited = false;

    await shot(alive);          // first capture, before scrolling
    while (alive()) {
      const target = findTarget(stuck);
      if (!target) {
        if (waited) break;
        // Nothing left to scroll: wait to see if the page loads more, then capture one last time.
        await sleep(END_WAIT_MS);
        waited = true;
        await shot(alive);
        continue;
      }
      const moved = await scrollStep(target, alive);
      if (!alive()) break;
      if (moved < 1) { stuck.set(target, target.scrollHeight); continue; }
      waited = false;
      await shot(alive);
      await sleep(cfg.pauseMs);
    }
    if (my !== autoRun) return;             // stopped or restarted meanwhile
    window.__screenLogAuto = false;
    if (on) send({ type: 'autoEnd' });
  }

  // ---------- start / stop ----------
  function start(newCfg) {
    cfg = { ...cfg, ...newCfg };
    if (on) return;
    if (!qualifies()) return;
    on = true;
    cfg.auto ? runAuto() : watch();
  }

  function stop() {
    if (!on) return;
    on = false;
    autoRun++;
    window.__screenLogAuto = false;
    observer?.disconnect(); observer = null;
    removeEventListener('scroll', bump, { capture: true });
    removeEventListener('resize', bump);
    document.removeEventListener('visibilitychange', bump);
    clearTimeout(timer); timer = null;
    clearInterval(pollTimer); pollTimer = null;
  }

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type !== 'rec') return;
    msg.on ? start(msg.cfg) : stop();
  });

  send({ type: 'hello' }).then((r) => { if (r?.on) start(r.cfg); });
})();
