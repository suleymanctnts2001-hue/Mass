import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('api', {
  printPdf: (html: string, name: string) => ipcRenderer.invoke('pdf', html, name),
  openFile: (name: string, data: Uint8Array) => ipcRenderer.invoke('open-file', name, data),
  saveFile: (name: string, data: Uint8Array) => ipcRenderer.invoke('save-file', name, data),
  version: () => ipcRenderer.invoke('version'),
  onUpdateStatus: (cb: (s: unknown) => void) => {
    const h = (_e: unknown, s: unknown) => cb(s);
    ipcRenderer.on('update-status', h);
    ipcRenderer.invoke('update-status').then(cb);
    return () => { ipcRenderer.removeListener('update-status', h); };
  },
  checkForUpdates: () => ipcRenderer.invoke('check-updates'),
  installUpdate: () => ipcRenderer.send('install-update'),
  openReleasePage: () => ipcRenderer.send('open-release-page'),
});
