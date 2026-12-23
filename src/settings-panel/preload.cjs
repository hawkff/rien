// The settings panel's bridge to Rien
// oxlint-disable-next-line typescript/no-require-imports -- a sandboxed preload is a CommonJS script
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('settings', {
  load: () => ipcRenderer.invoke('peard:settings-load'),
  options: (id) => ipcRenderer.invoke('peard:settings-options', id),
  act: (id, path, label, value) =>
    ipcRenderer.invoke('peard:settings-act', id, path, label, value),
  enable: (id, on) => ipcRenderer.invoke('peard:settings-enable', id, on),
  reset: (id) => ipcRenderer.invoke('peard:settings-reset', id),
  side: (side) => ipcRenderer.send('peard:settings-side', side),
  close: () => ipcRenderer.send('peard:settings-close'),
  /** @param {(cover: string) => void} show */
  onCover: (show) => {
    ipcRenderer.on('peard:settings-cover', (_, cover) => show(String(cover)));
  },
});
