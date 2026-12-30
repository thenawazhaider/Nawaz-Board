// Renders scripts/icon.html to a 1024x1024 PNG with Chromium, so the icon uses the exact app font.
const { app, BrowserWindow } = require("electron");
const path = require("node:path");
const fs = require("node:fs");

app.commandLine.appendSwitch("force-device-scale-factor", "1");
app.disableHardwareAcceleration();

const bail = setTimeout(() => {
  console.error("icon render timed out");
  app.exit(1);
}, 15000);

app.whenReady().then(async () => {
  const out = process.argv[2] || "build/icon-1024.png";
  const win = new BrowserWindow({
    width: 1024,
    height: 1024,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: "#00000000",
    webPreferences: { backgroundThrottling: false },
  });
  await win.loadFile(path.join(__dirname, "icon.html"));
  await new Promise((r) => setTimeout(r, 800));
  const image = await win.webContents.capturePage();
  const size = image.getSize();
  if (!size.width) throw new Error("empty capture");
  fs.writeFileSync(out, image.toPNG());
  console.log(`wrote ${out} (${size.width}x${size.height})`);
  clearTimeout(bail);
  app.exit(0);
}).catch((err) => {
  console.error(err);
  app.exit(1);
});
