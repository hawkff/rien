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
  undo: () => ipcRenderer.invoke('peard:settings-undo'),
  words: () => ipcRenderer.invoke('peard:settings-words'),
  look: (change) => ipcRenderer.send('peard:settings-look', change),
  close: () => ipcRenderer.send('peard:settings-close'),
  /** @param {(look: unknown) => void} show */
  onLook: (show) => {
    ipcRenderer.on('peard:settings-look', (_, look) => show(look));
  },
  /** @param {(cover: string) => void} show */
  onCover: (show) => {
    ipcRenderer.on('peard:settings-cover', (_, cover) => show(String(cover)));
  },
});
