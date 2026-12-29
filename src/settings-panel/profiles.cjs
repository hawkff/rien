// oxlint-disable-next-line typescript/no-require-imports -- a sandboxed preload is a CommonJS script
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('profiles', {
  load: () => ipcRenderer.invoke('peard:profiles-load'),
  create: (name, proxy) =>
    ipcRenderer.invoke('peard:profiles-create', name, proxy),
  rename: (name) => ipcRenderer.invoke('peard:profiles-rename', name),
  open: (id) => ipcRenderer.invoke('peard:profiles-open', id),
});
