// Offscreen document: builds the PDF and creates the blob URL (a service worker cannot create blob URLs).
import { allFrames } from './db.js';
import { buildPdf } from './pdf.js';

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.target !== 'offscreen') return;
  if (msg.type === 'revoke') { URL.revokeObjectURL(msg.url); return; }
  if (msg.type === 'build') {
    (async () => {
      const frames = await allFrames();
      if (!frames.length) return { ok: false, empty: true };
      const blob = buildPdf(frames);
      return {
        ok: true,
        url: URL.createObjectURL(blob),
        count: frames.length,
        maxId: frames.at(-1).id,
        from: frames[0].ts,
        to: frames.at(-1).ts,
      };
    })().then(sendResponse, (e) => sendResponse({ ok: false, error: String(e) }));
    return true;
  }
});
