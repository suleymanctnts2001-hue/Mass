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
  backupStatus: () => ipcRenderer.invoke('backup-status'),
  backupChooseDir: () => ipcRenderer.invoke('backup-choose-dir'),
  backupOpenDir: () => ipcRenderer.invoke('backup-open-dir'),
  backupMissingFiles: (paths: string[]) => ipcRenderer.invoke('backup-missing-files', paths),
  backupPutFile: (path: string, data: Uint8Array) => ipcRenderer.invoke('backup-put-file', path, data),
  backupGetFile: (path: string) => ipcRenderer.invoke('backup-get-file', path),
  backupWrite: (json: string, counts: Record<string, number>, takenAt: string, files: string[]) => ipcRenderer.invoke('backup-write', json, counts, takenAt, files),
  backupPick: () => ipcRenderer.invoke('backup-pick'),
});
