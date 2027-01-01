# Screen Log PDF

A Chrome/Edge extension (Manifest V3) that saves the content of a tab as a PDF file. It works in two ways:

- **Auto-scroll (default):** press Start; the extension captures the screen, slowly scrolls to the end of the page by itself, then exports one PDF.
- **Watch:** with auto-scroll off, the extension captures the tab whenever its content changes and exports a PDF on a timer.

All data stays in the browser. Nothing is sent anywhere.

See [CHANGELOG.md](CHANGELOG.md) for what changed in each version.

## Install
1. Download this repository (or unzip the `screen-log-pdf` folder).
2. Open `chrome://extensions` (or `edge://extensions`) and turn on **Developer mode**.
3. Click **Load unpacked** and choose the repository's root folder (the one with `manifest.json`).

## Use: auto-scroll to the end, then export
1. Open the page you want to save and scroll to the top.
2. Click the extension icon, keep **Auto-scroll to the end, then export PDF** ticked, and press **Start**.
3. Leave that tab visible. The extension captures, scrolls one step, captures again, and so on to the end.
4. When nothing scrolls any more, it waits 3 seconds; if the page loads nothing new, it stops and saves the PDF to `Downloads/ScreenLog/`.

Default speed: each step takes 3.5 seconds, scrolls half a screen, then pauses 0.3 seconds. Consecutive captures overlap by half, so no line is missed.
For a shorter PDF, raise **Scroll step (% of screen)**, for example to 80.

To stop early, open the popup and press **Stop & export PDF**. If you switch to another tab, the extension pauses and carries on when you come back.

## Use: watch for changes
1. Untick **Auto-scroll to the end, then export PDF**.
2. Set the export interval (minutes) and the other options, then press **Start**.
3. PDFs are saved on the interval. Press **Stop & export PDF** to finish and export what is left.

## How it works
- `content.js` runs in the page and in large enough iframes (document viewers).
  - Auto-scroll: finds the largest scrollable area on screen (the whole page, or a reading pane inside it), scrolls it step by step, and waits for each capture to finish before scrolling on.
  - Watch: observes the DOM, scrolling and resizing, plus a periodic check for video/canvas.
- `background.js` captures the tab, compares each new image with the previous one on a 64x64 grid and keeps it only if it differs enough; it exports the PDF when every frame has finished scrolling (auto-scroll) or on `chrome.alarms` (watch).
- `offscreen.js` + `pdf.js` build the PDF from the JPEGs (one image per page, with time and URL), without external libraries.
- Captures waiting for export live in IndexedDB and are deleted only after the PDF has finished downloading.

## Limits
- Only the visible part of the browser tab is captured, not the whole screen or other applications.
- The tab must be visible; background tabs and minimised windows cannot be captured.
- `chrome://`, `edge://` and extension store pages cannot be captured.
- Above 300 captures the PDF is exported early to keep the file small, so a very long page produces several files.
- Pages that keep loading more content at the bottom (social feeds) never stop by themselves: press **Stop & export PDF**.
- Document viewers that draw their own pages without a real browser scrollbar cannot be auto-scrolled; the PDF then holds only the first screen.
- Fixed headers or menus on the page appear again on every PDF page.

## Slow Scroll (separate extension)
The [`slow-scroll/`](slow-scroll/) folder is an extension that only scrolls, without capturing, and stops when you click the mouse. Use it when you just want to read.
Screen Log PDF has auto-scroll built in since 2.0, so you do not need both to save a PDF.
