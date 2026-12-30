const { contextBridge, ipcRenderer, webFrame, webUtils } = require('electron');

const unwrap = (r) => { if (!r.ok) throw new Error(r.error); return r.value; };
contextBridge.exposeInMainWorld('falz', {
  call: async (method, ...args) => unwrap(await ipcRenderer.invoke('call', method, args)),
  on: (fn) => ipcRenderer.on('event', (_e, name, data) => fn(name, data)),
  zoom: (f) => webFrame.setZoomFactor(f),
  // Nur wirklich hineingezogene Dateien bekommen einen Pfad.
  drop: async (files) => unwrap(await ipcRenderer.invoke('drop', [...files].map((f) => webUtils.getPathForFile(f)).filter(Boolean))),
});
