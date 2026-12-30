# Nawaz Board

A fast desktop video caption editor for macOS. Load a video and an SRT file, work on the captions on a timeline, and keep the changes you frame.

[![Download for Mac](https://img.shields.io/badge/Download_for_Mac-v0.1.0-000000?style=for-the-badge&logo=apple&logoColor=white)](https://github.com/thenawazhaider/Nawaz-Board/releases/latest)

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

## Download

Click the button at the top of this page, or click the file for your Mac:

- **Apple Silicon Mac** (M1, M2, M3, M4): [Download Nawaz-Board-arm64.dmg](https://github.com/thenawazhaider/Nawaz-Board/releases/latest/download/Nawaz-Board-arm64.dmg)
- **Intel Mac**: [Download Nawaz-Board-x64.dmg](https://github.com/thenawazhaider/Nawaz-Board/releases/latest/download/Nawaz-Board-x64.dmg)

Not sure which Mac you have? Click the Apple menu, then **About This Mac**. If you see **Chip: Apple M…**, use the Apple Silicon file. If you see **Processor: Intel**, use the Intel file.

## Install

1. Open the DMG file you downloaded.
2. Drag **Nawaz Board** to the **Applications** folder.
3. Open **Terminal** (press `Cmd + Space`, type `Terminal`, press Enter) and paste this line, then press Enter:

```bash
xattr -dr com.apple.quarantine "/Applications/Nawaz Board.app"
```

4. Open **Nawaz Board** from your Applications folder.

Step 3 clears the "unidentified developer" block one time. The app is not signed by Apple, so macOS blocks it without this step. If you do not want to use Terminal, try to open the app, then go to **System Settings → Privacy & Security** and click **Open Anyway**.

### Fast install (one Terminal line)

This downloads, installs, and opens the app for Apple Silicon Macs:

```bash
curl -fsSL -o ~/Downloads/Nawaz-Board.dmg https://github.com/thenawazhaider/Nawaz-Board/releases/latest/download/Nawaz-Board-arm64.dmg && hdiutil attach -nobrowse -quiet ~/Downloads/Nawaz-Board.dmg && cp -R "/Volumes/Nawaz Board/Nawaz Board.app" /Applications/ && hdiutil detach -quiet "/Volumes/Nawaz Board" && xattr -dr com.apple.quarantine "/Applications/Nawaz Board.app" && open "/Applications/Nawaz Board.app"
```

For an Intel Mac, change `arm64` to `x64` in the line.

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
