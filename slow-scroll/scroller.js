(() => {
  if (window.__slowScroll) return; // đã nạp rồi

  // ====== CHỈNH Ở ĐÂY ======
  const STEP_SECONDS = 3.5;   // mỗi nhịp cuộn kéo dài bao nhiêu giây (3-4)
  const STEP_SCREEN = 0.5;    // mỗi nhịp cuộn bao nhiêu phần chiều cao vùng đọc (0.5 = một nửa)
  const PAUSE_SECONDS = 0.3;  // nghỉ giữa hai nhịp
  // =========================

  const state = { scrolling: false, armed: false, raf: 0, timer: 0, start, stop };
  window.__slowScroll = state;

  const send = (type) => {
    try { chrome.runtime.sendMessage({ type }); } catch (_) {}
  };
  const onClick = () => send("slow-scroll-click");

  const remaining = (el) => el.scrollHeight - el.clientHeight - el.scrollTop;

  // Duyệt mọi phần tử, kể cả bên trong shadow DOM.
  function* allElements(root) {
    for (const el of root.querySelectorAll("*")) {
      yield el;
      if (el.shadowRoot) yield* allElements(el.shadowRoot);
    }
  }

  // Tìm vùng cuộn được lớn nhất đang hiện trên màn hình:
  // có thể là cả trang, hoặc một khung đọc tài liệu nằm bên trong trang.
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
      if (area < vw * vh * 0.25) continue; // bỏ qua các ô cuộn nhỏ (menu, ô bình luận...)
      if (area > bestArea) { best = el; bestArea = area; }
    }
    return best;
  }

  const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

  function start() {
    if (state.armed) return;
    state.armed = true;
    // Click chuột ở bất kỳ đâu -> dừng (click vẫn hoạt động bình thường).
    window.addEventListener("mousedown", onClick, true);

    // Bỏ qua các khung quá nhỏ (quảng cáo, nút bấm nhúng...).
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
          // Vùng này đã hết: thử vùng cuộn được kế tiếp, không còn thì dừng.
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
