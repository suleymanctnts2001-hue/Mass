// Otomatik güncelleme.
// - Windows: electron-updater (GitHub Releases'teki latest.yml + NSIS kurulum dosyası), arka planda indirir.
// - macOS: Apple sertifikası olmadan Squirrel çalışmadığı için kendi güncelleyicimiz: son sürümün zip'ini indirir,
//   açar ve uygulama kapandıktan sonra .app paketini yerinde değiştirip yeniden başlatır.
import { app, BrowserWindow, net, shell } from 'electron';
import { autoUpdater } from 'electron-updater';
import { spawn, execFile } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { access, constants, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { promisify } from 'node:util';

export type UpdateStatus =
  | { state: 'idle' | 'checking' | 'none' }
  | { state: 'downloading'; version: string; percent: number }
  | { state: 'ready'; version: string }
  | { state: 'manual'; version: string; url: string; message: string }
  | { state: 'error'; message: string };

const REPO = 'suleymanctnts2001-hue/Mass';
let status: UpdateStatus = { state: 'idle' };
let getWin: () => BrowserWindow | null = () => null;
let busy = false;
let macReady: { appPath: string; dest: string } | null = null;

function emit(s: UpdateStatus) {
  status = s;
  getWin()?.webContents.send('update-status', s);
}
export const currentStatus = () => status;

function newer(a: string, b: string) {
  const pa = a.replace(/^v/, '').split('.').map(Number);
  const pb = b.replace(/^v/, '').split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
  return false;
}

export function initUpdater(win: () => BrowserWindow | null) {
  getWin = win;
  if (!app.isPackaged) return;
  if (process.platform !== 'darwin') {
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.on('checking-for-update', () => emit({ state: 'checking' }));
    autoUpdater.on('update-not-available', () => emit({ state: 'none' }));
    autoUpdater.on('update-available', (i) => emit({ state: 'downloading', version: i.version, percent: 0 }));
    autoUpdater.on('download-progress', (p) => {
      if (status.state === 'downloading') emit({ ...status, percent: Math.round(p.percent) });
    });
    autoUpdater.on('update-downloaded', (i) => emit({ state: 'ready', version: i.version }));
    autoUpdater.on('error', (e) => emit({ state: 'error', message: String(e?.message ?? e).slice(0, 300) }));
  }
  // Açılışta hemen, sonra her 4 saatte bir denetle
  setTimeout(() => checkForUpdates(), 3000);
  setInterval(() => checkForUpdates(), 4 * 3600 * 1000);
}

export async function checkForUpdates(): Promise<UpdateStatus> {
  if (!app.isPackaged) { emit({ state: 'none' }); return status; }
  if (busy || status.state === 'downloading' || status.state === 'ready') return status;
  busy = true;
  try {
    if (process.platform === 'darwin') await macCheck();
    else await autoUpdater.checkForUpdates();
  } catch (e: any) {
    emit({ state: 'error', message: String(e?.message ?? e).slice(0, 300) });
  } finally {
    busy = false;
  }
  return status;
}

export function installUpdate() {
  if (status.state !== 'ready') return;
  if (process.platform !== 'darwin') { autoUpdater.quitAndInstall(false, true); return; }
  if (!macReady) return;
  const { appPath, dest } = macReady;
  const script = join(tmpdir(), `mass-update-${Date.now()}.sh`);
  const sh = `#!/bin/bash
PID=${process.pid}
NEW=${JSON.stringify(appPath)}
DEST=${JSON.stringify(dest)}
for i in $(seq 1 120); do kill -0 $PID 2>/dev/null || break; sleep 0.5; done
rm -rf "$DEST.old"
if mv "$DEST" "$DEST.old" && ditto "$NEW" "$DEST"; then
  rm -rf "$DEST.old"
else
  rm -rf "$DEST"; mv "$DEST.old" "$DEST"
fi
xattr -cr "$DEST" 2>/dev/null
open "$DEST"
rm -rf "$(dirname "$NEW")" "$0"
`;
  writeFile(script, sh, { mode: 0o755 }).then(() => {
    spawn('/bin/bash', [script], { detached: true, stdio: 'ignore' }).unref();
    app.quit();
  });
}

// ---- macOS ----

async function macCheck() {
  emit({ state: 'checking' });
  const res = await net.fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } });
  if (res.status === 404) return emit({ state: 'none' });
  if (!res.ok) throw new Error(`GitHub yanıtı ${res.status}`);
  const rel = await res.json() as { tag_name: string; html_url: string; assets: { name: string; browser_download_url: string; size: number }[] };
  const version = rel.tag_name.replace(/^v/, '');
  if (!newer(version, app.getVersion())) return emit({ state: 'none' });

  const asset = rel.assets.find((a) => a.name.endsWith(`-mac-${process.arch}.zip`));
  // Uygulama paketinin yeri: .../MASS Hukuk.app/Contents/MacOS/MASS Hukuk
  const dest = resolve(dirname(process.execPath), '../..');
  const manual = (message: string) => emit({ state: 'manual', version, url: rel.html_url, message });
  if (!asset) return manual('Bu Mac için güncelleme dosyası bulunamadı.');
  if (!dest.endsWith('.app')) return manual('Uygulama paketi bulunamadı.');
  if (dest.includes('/AppTranslocation/') || dest.startsWith('/Volumes/')) {
    return manual('Otomatik güncelleme için uygulamayı Uygulamalar (Applications) klasörüne taşıyıp oradan açın.');
  }
  try { await access(dirname(dest), constants.W_OK); await access(dest, constants.W_OK); }
  catch { return manual('Uygulama klasörüne yazma izni yok; yeni sürümü elle kurun.'); }

  emit({ state: 'downloading', version, percent: 0 });
  const dir = join(tmpdir(), `mass-update-${version}-${Date.now()}`);
  await mkdir(dir, { recursive: true });
  const zip = join(dir, 'update.zip');
  const dl = await net.fetch(asset.browser_download_url);
  if (!dl.ok || !dl.body) throw new Error(`İndirme başarısız (${dl.status})`);
  const total = Number(dl.headers.get('content-length')) || asset.size || 0;
  const out = createWriteStream(zip);
  const reader = dl.body.getReader();
  let got = 0, lastPct = -1;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    got += value.length;
    if (!out.write(value)) await new Promise<void>((r) => out.once('drain', () => r()));
    const pct = total ? Math.floor((got / total) * 100) : 0;
    if (pct !== lastPct) { lastPct = pct; emit({ state: 'downloading', version, percent: pct }); }
  }
  await new Promise<void>((r, j) => out.end((e?: Error | null) => (e ? j(e) : r())));

  const unpack = join(dir, 'app');
  await mkdir(unpack);
  await promisify(execFile)('/usr/bin/ditto', ['-x', '-k', zip, unpack]);
  await rm(zip, { force: true });
  const appName = (await readdir(unpack)).find((n) => n.endsWith('.app'));
  if (!appName) throw new Error('İndirilen paket açılamadı.');
  macReady = { appPath: join(unpack, appName), dest };
  emit({ state: 'ready', version });
}

export function openReleasePage() {
  shell.openExternal(status.state === 'manual' ? status.url : `https://github.com/${REPO}/releases/latest`);
}
