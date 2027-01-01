# Changelog

## v2.0 (2027-01-02)

Screen Log PDF 2.0.0, Slow Scroll 1.1.1.

### Added
- **Auto-scroll built into Screen Log PDF.** Pressing Start captures the screen, scrolls to the end of the page step by step, and exports one PDF when it gets there. Slow Scroll is no longer needed for this.
  - `content.js`: new auto-scroll mode. It finds the largest scrollable area (the page, or a reading pane inside it), scrolls one step, and waits for the capture before scrolling on.
  - `background.js`: new `step` and `autoEnd` messages; captures now run in a queue.
- **Automatic export at the end.** When nothing scrolls any more, the extension waits 3 seconds; if the page loads nothing new, it stops and exports straight away instead of waiting for the export interval.
- **Iframe support.** The content script now runs in large iframes too (`all_frames` in `manifest.json`), so documents shown inside a viewer frame are scrolled and captured.
- **New popup options** (`popup.html`, `popup.js`): "Auto-scroll to the end, then export PDF" (on by default), "Scroll step (seconds)" and "Scroll step (% of screen)".
- `CHANGELOG.md`.

### Changed
- **Everything is now in English:** the popup, status texts, manifest description, code comments and both READMEs. Slow Scroll's toolbar tooltip, shortcut description and comments are translated too.
- With auto-scroll on, only the current tab is recorded and the export interval and scope settings are ignored.
- Turning auto-scroll off gives the previous behaviour (capture on change, export on a timer).
- `README.md` rewritten around the two modes; the "using it with Slow Scroll" guide is removed because auto-scroll is built in.
- `slow-scroll/README.md` now points to Screen Log PDF for saving pages as PDF.

### Unchanged
- PDF building (`pdf.js`, `offscreen.js`), storage (`db.js`) and the download folder (`Downloads/ScreenLog/`).
- Slow Scroll's behaviour.

## Slow Scroll 1.1.0 (2026-12-31)
- Added the `slow-scroll/` extension: slow automatic scrolling that stops on the next mouse click, including inside reading panes and iframes.

## Screen Log PDF 0.1.0 (2026-12-31)
- First version: captures the tab whenever its content changes and exports the captures to a PDF on a timer.
