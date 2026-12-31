// Bấm icon (hoặc Alt+Shift+S): bật/tắt tự cuộn trong tab hiện tại,
// kể cả trong các khung (iframe) nằm bên trong trang.

const run = (tabId, func) =>
  chrome.scripting.executeScript({ target: { tabId, allFrames: true }, func });

async function anyScrolling(tabId) {
  const results = await run(tabId, () => !!window.__slowScroll?.scrolling);
  return results.some((r) => r.result);
}

async function stopAll(tabId) {
  await run(tabId, () => window.__slowScroll?.stop());
  chrome.action.setBadgeText({ text: "", tabId });
}

chrome.action.onClicked.addListener(async (tab) => {
  if (!tab.id) return;
  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id, allFrames: true },
      files: ["scroller.js"],
    });
    if (await anyScrolling(tab.id)) {
      await stopAll(tab.id);
    } else {
      await run(tab.id, () => window.__slowScroll?.start());
      if (await anyScrolling(tab.id)) {
        chrome.action.setBadgeBackgroundColor({ color: "#2e7d32", tabId: tab.id });
        chrome.action.setBadgeText({ text: "ON", tabId: tab.id });
      } else {
        await stopAll(tab.id); // không tìm thấy vùng nào cuộn được
      }
    }
  } catch (e) {
    // Các trang như chrome://, edge://, Web Store không cho phép chèn script.
    console.warn("Slow Scroll: không chạy được trên trang này.", e);
  }
});

chrome.runtime.onMessage.addListener(async (msg, sender) => {
  const tabId = sender.tab?.id;
  if (!tabId) return;
  try {
    if (msg?.type === "slow-scroll-click") {
      await stopAll(tabId); // click ở bất kỳ khung nào -> dừng mọi khung
    } else if (msg?.type === "slow-scroll-ended") {
      if (!(await anyScrolling(tabId))) await stopAll(tabId);
    }
  } catch (_) {}
});
