# Nawaz Board

A fast desktop video caption editor for macOS. Load a video and an SRT file, work on the captions on a timeline, and keep the changes you frame.

![Nawaz Board](preview-dark.png)

## Features

- Import an SRT file and a video in one step. Works with about 4000 captions.
- Video plays in real time next to the timeline and preview.
- Click a caption to add or remove it from the selection. Shift-click selects a range. Drag on the timeline to select captions with a box.
- **Frame** merges the selected captions into one white caption. For example, "Have you" and "forgotten?" become "Have you forgotten?". Press **Framed** again to split it back.
- Framed captions and their notes stay saved on disk after a restart.
- Notes work on one caption at a time. A caption with a note shows a **Note** mark.
- Scroll over the timeline to move it sideways. Hold Option and scroll up or down to zoom toward the playhead.
- Zoom bar to pan and zoom. Click the ruler to set the playhead. Drag the playhead grip to scrub.
- Dark theme and light theme.
- Copy selected captions. See words per minute (WPM) for each caption.

## Download for macOS

Go to the [Releases](../../releases) page and download the file for your Mac:

| Your Mac | File |
| --- | --- |
| Apple Silicon (M1, M2, M3, M4) | `Nawaz-Board-arm64.dmg` |
| Intel | `Nawaz-Board-x64.dmg` |

### Install

1. Open the DMG file.
2. Drag **Nawaz Board** to the **Applications** folder.
3. Open the app from Applications.

The app is not notarized by Apple, so macOS blocks it the first time. To open it:

- Right-click the app (or Control-click), click **Open**, then click **Open** again.
- Or open Terminal and run:

```bash
xattr -dr com.apple.quarantine "/Applications/Nawaz Board.app"
```

Your notes and framed captions are saved in:

```
~/Library/Application Support/Nawaz Board/nawaz-board-store.json
```

## Build from source

You need macOS and [Node.js](https://nodejs.org/) 20 or newer.

```bash
npm install
npm run build:mac
```

This makes `dist/Nawaz Board.app` and `dist/Nawaz Board.dmg`.
The DMG contains the app for the Mac you build it on (arm64 or x64).

To run the web version in a browser for development:

```bash
npm install -g bun
bun run dev
```

## Make a release (GitHub Actions)

The workflow in `.github/workflows/release.yml` builds the DMG for Apple Silicon and Intel Macs and attaches both files to a GitHub Release.

1. Push this project to a GitHub repository (the `main` branch).
2. Open the repository on GitHub, click **Actions**, select **Build and release macOS app**, and click **Run workflow**.

After a few minutes, the DMGs are on the **Releases** page. The same workflow runs when you push a tag that starts with `v` (for example `v0.1.0`).

## Project layout

- `public/`: the app UI (`index.html`, `style.css`, `app.js`).
- `electron/`: the desktop shell (`main.js`, `preload.js`).
- `scripts/build-mac.sh`: builds the `.app` and `.dmg`.
- `src/server.ts`: small dev server for the browser version.
