# Slow Scroll

A Chrome/Edge extension (Manifest V3) that slowly scrolls the page by itself, 3-4 seconds per step, until your next mouse click.
It collects nothing and sends nothing anywhere.

## Install
1. Open `chrome://extensions` (or `edge://extensions`) and turn on **Developer mode**.
2. Click **Load unpacked** and choose the `slow-scroll` folder.

## Use
- **Start:** click the green arrow icon in the toolbar, or press `Alt+Shift+S`. The icon shows "ON" while scrolling.
- **Stop:** click anywhere on the page (the click still works normally), or click the icon again.
- It stops by itself at the end of the page.

## Adjust the speed
Edit the three constants at the top of `scroller.js`, then press the extension's reload button:

| Constant | Default | Meaning |
|---|---|---|
| `STEP_SECONDS` | 3.5 | How many seconds one scroll step lasts |
| `STEP_SCREEN` | 0.5 | Fraction of the reading area's height scrolled per step |
| `PAUSE_SECONDS` | 0.3 | Pause between two steps |

## How it works
- `background.js`: when the icon is clicked, injects `scroller.js` into every frame (iframes included) of the current tab and toggles scrolling.
- `scroller.js`: finds the largest scrollable area on screen (the whole page, or a document reading pane inside it) and scrolls it. When that area is done it tries the next one, and stops when there is none.

## Limits
- Does not run on `chrome://`, `edge://` or extension store pages.
- The browser pauses scrolling while you are on another tab.
- Document viewers that draw their own pages without a real browser scrollbar cannot be scrolled.
- Needs access to all websites so it can reach iframes on other domains.

## Want to save a page as a PDF?
Use [Screen Log PDF in the root folder](../README.md): since 2.0 it scrolls to the end of the page and exports a PDF by itself, with no need for Slow Scroll.
