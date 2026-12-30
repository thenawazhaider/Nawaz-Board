// Gives the page a small key/value store that lives in a file (notes, theme).
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("nawazStore", {
  get: (key) => ipcRenderer.sendSync("store:get", String(key)),
  set: (key, value) => ipcRenderer.sendSync("store:set", String(key), String(value)),
});
