import { app, BrowserWindow, dialog, ipcMain, Menu, shell } from 'electron';
import { autoUpdater } from 'electron-updater';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

let win: BrowserWindow | null = null;
const DEV_URL = process.env.VITE_DEV_SERVER_URL;

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1100,
    minHeight: 700,
    title: 'MASS Hukuk',
    backgroundColor: '#f5f4f0',
    show: false,
    webPreferences: {
      preload: join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
    },
  });
  win.once('ready-to-show', () => win?.show());
  if (DEV_URL) win.loadURL(DEV_URL);
  else win.loadFile(join(__dirname, '../dist/index.html'));

  // Harici bağlantılar varsayılan tarayıcıda açılır; uygulama içinde başka sayfaya gidilmez
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (DEV_URL && url.startsWith(DEV_URL)) return;
    e.preventDefault();
  });
}

const safe = (n: string) => n.replace(/[\\/:*?"<>|]+/g, '_').slice(0, 180);

ipcMain.handle('pdf', async (_e, html: string, defaultName: string) => {
  const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false } });
  await w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  const pdf = await w.webContents.printToPDF({ pageSize: 'A4', printBackground: true });
  w.destroy();
  const r = await dialog.showSaveDialog(win!, { defaultPath: safe(defaultName), filters: [{ name: 'PDF', extensions: ['pdf'] }] });
  if (r.canceled || !r.filePath) return null;
  await writeFile(r.filePath, pdf);
  shell.openPath(r.filePath);
  return r.filePath;
});

ipcMain.handle('open-file', async (_e, name: string, data: Uint8Array) => {
  const dir = join(tmpdir(), 'MASS-Hukuk');
  await mkdir(dir, { recursive: true });
  const p = join(dir, `${Date.now()}-${safe(name)}`);
  await writeFile(p, Buffer.from(data));
  const err = await shell.openPath(p);
  if (err) throw new Error(err);
});

ipcMain.handle('save-file', async (_e, name: string, data: Uint8Array) => {
  const r = await dialog.showSaveDialog(win!, { defaultPath: safe(name) });
  if (r.canceled || !r.filePath) return null;
  await writeFile(r.filePath, Buffer.from(data));
  return r.filePath;
});

ipcMain.handle('version', () => app.getVersion());
ipcMain.on('install-update', () => autoUpdater.quitAndInstall());

app.whenReady().then(() => {
  if (process.platform === 'darwin') {
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      { role: 'appMenu' }, { role: 'editMenu' }, { role: 'viewMenu' }, { role: 'windowMenu' },
    ]));
  } else Menu.setApplicationMenu(null);

  createWindow();

  if (app.isPackaged) {
    autoUpdater.autoDownload = true;
    autoUpdater.on('update-downloaded', () => win?.webContents.send('update-ready'));
    autoUpdater.checkForUpdates().catch(() => {});
    setInterval(() => autoUpdater.checkForUpdates().catch(() => {}), 6 * 3600 * 1000);
  }

  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
