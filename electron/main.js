// Nawaz Board — desktop shell. Serves public/ on a stable app://-style origin (nawaz://board),
// so saved notes and the theme (localStorage) survive restarts.
const { app, BrowserWindow, shell, protocol, ipcMain } = require("electron");
const fs = require("node:fs");
const path = require("node:path");

const PUBLIC = path.join(__dirname, "public");
const ORIGIN = "nawaz://board/";

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

// Must run before app ready. "standard" gives it a normal origin for localStorage.
protocol.registerSchemesAsPrivileged([
  { scheme: "nawaz", privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

function handleRequest(request) {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url).pathname);
  } catch {
    return new Response("Bad request", { status: 400 });
  }
  if (pathname === "/" || pathname === "") pathname = "/index.html";

  const filePath = path.join(PUBLIC, path.normalize(pathname));
  if (!filePath.startsWith(PUBLIC) || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    return new Response("Not found", { status: 404 });
  }

  return new Response(fs.readFileSync(filePath), {
    headers: {
      "content-type": TYPES[path.extname(filePath).toLowerCase()] || "application/octet-stream",
      "cache-control": "no-store",
    },
  });
}

app.setName("Nawaz Board");

// Saved notes and theme live in a JSON file in the app data folder.
function storePath() {
  return path.join(app.getPath("userData"), "nawaz-board-store.json");
}

function readStore() {
  try {
    return JSON.parse(fs.readFileSync(storePath(), "utf8")) || {};
  } catch {
    return {};
  }
}

ipcMain.on("store:get", (event, key) => {
  const value = readStore()[key];
  event.returnValue = typeof value === "string" ? value : null;
});

ipcMain.on("store:set", (event, key, value) => {
  const data = readStore();
  data[key] = String(value);
  try {
    fs.writeFileSync(storePath(), JSON.stringify(data));
    event.returnValue = true;
  } catch {
    event.returnValue = false;
  }
});

app.whenReady().then(() => {
  protocol.handle("nawaz", handleRequest);

  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1060,
    minHeight: 680,
    backgroundColor: "#0a0a0a",
    titleBarStyle: "hiddenInset",
    trafficLightPosition: { x: 18, y: 20 },
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });

  win.loadURL(ORIGIN);

  // Marks the page as running in the desktop shell (see style.css).
  win.webContents.on("dom-ready", () => {
    win.webContents.executeJavaScript("document.documentElement.dataset.desktop = '1'");
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (event) => event.preventDefault());
});

app.on("window-all-closed", () => app.quit());
