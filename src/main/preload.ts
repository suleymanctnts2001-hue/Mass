import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('api', {
  printPdf: (html: string, name: string) => ipcRenderer.invoke('pdf', html, name),
  openFile: (name: string, data: Uint8Array) => ipcRenderer.invoke('open-file', name, data),
  saveFile: (name: string, data: Uint8Array) => ipcRenderer.invoke('save-file', name, data),
  version: () => ipcRenderer.invoke('version'),
  onUpdateReady: (cb: () => void) => ipcRenderer.on('update-ready', cb),
  installUpdate: () => ipcRenderer.send('install-update'),
});
