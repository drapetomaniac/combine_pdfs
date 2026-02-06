const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("pdfCombiner", {
  selectDirectory: () => ipcRenderer.invoke("select-directory"),
  scan: (topDir) => ipcRenderer.invoke("scan", topDir),
  combine: (topDir) => ipcRenderer.invoke("combine", topDir),
});
