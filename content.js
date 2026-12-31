// Phát hiện thay đổi trên trang (DOM, cuộn, đổi kích thước) và báo cho background để chụp.
(() => {
  if (window.__screenLogPdf) return;
  window.__screenLogPdf = true;

  let cfg = { settleMs: 700, maxWaitMs: 4000, poll: true, pollMs: 5000 };
  let on = false, observer = null, timer = null, firstAt = 0, pollTimer = null;

  const send = (why) => {
    try { chrome.runtime.sendMessage({ type: 'changed', why }).catch(() => {}); }
    catch { stop(); }                       // extension vừa được tải lại
  };

  // Chờ trang "yên" settleMs rồi mới báo; nếu trang đổi liên tục thì vẫn báo sau maxWaitMs.
  const bump = () => {
    if (!on || document.hidden) return;
    const now = Date.now();
    if (!timer) firstAt = now;
    clearTimeout(timer);
    const wait = Math.max(0, Math.min(cfg.settleMs, firstAt + cfg.maxWaitMs - now));
    timer = setTimeout(() => { timer = null; send('change'); }, wait);
  };

  function start(newCfg) {
    cfg = { ...cfg, ...newCfg };
    if (on) return;
    on = true;
    observer = new MutationObserver(bump);
    observer.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
    addEventListener('scroll', bump, { capture: true, passive: true });
    addEventListener('resize', bump, { passive: true });
    document.addEventListener('visibilitychange', bump);
    // Quét định kỳ để bắt cả thay đổi không đụng tới DOM (video, canvas).
    if (cfg.poll) pollTimer = setInterval(() => { if (!document.hidden) send('poll'); }, cfg.pollMs);
    send('start');
  }

  function stop() {
    if (!on) return;
    on = false;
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

  try {
    chrome.runtime.sendMessage({ type: 'hello' }).then((r) => { if (r?.on) start(r.cfg); }).catch(() => {});
  } catch { /* ignore */ }
})();
