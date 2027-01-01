(() => {
  if (window.__slowScroll) return; // already loaded

  // ====== ADJUST HERE ======
  const STEP_SECONDS = 3.5;   // how many seconds one scroll step lasts (3-4)
  const STEP_SCREEN = 0.5;    // fraction of the reading area's height per step (0.5 = half)
  const PAUSE_SECONDS = 0.3;  // pause between two steps
  // =========================

  const state = { scrolling: false, armed: false, raf: 0, timer: 0, start, stop };
  window.__slowScroll = state;

  const send = (type) => {
    try { chrome.runtime.sendMessage({ type }); } catch (_) {}
  };
  const onClick = () => send("slow-scroll-click");

  const remaining = (el) => el.scrollHeight - el.clientHeight - el.scrollTop;

  // Walk every element, including inside shadow DOM.
  function* allElements(root) {
    for (const el of root.querySelectorAll("*")) {
      yield el;
      if (el.shadowRoot) yield* allElements(el.shadowRoot);
    }
  }

  // Find the largest scrollable area on screen:
  // the whole page, or a document reading pane inside it.
  function findTarget(exclude) {
    const vw = window.innerWidth, vh = window.innerHeight;
    let best = null, bestArea = 0;

    const doc = document.scrollingElement;
    if (doc && !exclude.has(doc) && remaining(doc) > 2) {
      best = doc;
      bestArea = vw * vh;
    }
    for (const el of allElements(document)) {
      if (el === doc || exclude.has(el)) continue;
      if (el.clientHeight < 100 || remaining(el) <= 2) continue;
      const oy = getComputedStyle(el).overflowY;
      if (oy !== "auto" && oy !== "scroll" && oy !== "overlay") continue;
      const r = el.getBoundingClientRect();
      const w = Math.min(r.right, vw) - Math.max(r.left, 0);
      const h = Math.min(r.bottom, vh) - Math.max(r.top, 0);
      if (w <= 0 || h <= 0) continue;
      const area = w * h;
      if (area < vw * vh * 0.25) continue; // skip small scroll boxes (menus, comment boxes...)
      if (area > bestArea) { best = el; bestArea = area; }
    }
    return best;
  }

  const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

  function start() {
    if (state.armed) return;
    state.armed = true;
    // A mouse click anywhere -> stop (the click still works normally).
    window.addEventListener("mousedown", onClick, true);

    // Skip frames that are too small (ads, embedded buttons...).
    if (window !== window.top && (window.innerWidth < 300 || window.innerHeight < 200)) return;

    const exhausted = new Set();
    let target = findTarget(exhausted);
    if (!target) return;
    state.scrolling = true;

    const step = () => {
      if (!state.scrolling) return;
      const startTop = target.scrollTop;
      const viewH = target === document.scrollingElement ? window.innerHeight : target.clientHeight;
      const distance = viewH * STEP_SCREEN;
      const duration = STEP_SECONDS * 1000;
      let t0 = null;

      const frame = (now) => {
        if (!state.scrolling) return;
        if (t0 === null) t0 = now;
        const p = Math.min((now - t0) / duration, 1);
        target.scrollTo({ top: startTop + distance * ease(p), behavior: "instant" });
        if (p < 1) {
          state.raf = requestAnimationFrame(frame);
          return;
        }
        if (target.scrollTop - startTop < 1) {
          // This area is done: try the next scrollable one, stop if there is none.
          exhausted.add(target);
          target = findTarget(exhausted);
          if (!target) {
            state.scrolling = false;
            send("slow-scroll-ended");
            return;
          }
        }
        state.timer = setTimeout(step, PAUSE_SECONDS * 1000);
      };
      state.raf = requestAnimationFrame(frame);
    };
    step();
  }

  function stop() {
    state.scrolling = false;
    state.armed = false;
    cancelAnimationFrame(state.raf);
    clearTimeout(state.timer);
    window.removeEventListener("mousedown", onClick, true);
  }
})();
