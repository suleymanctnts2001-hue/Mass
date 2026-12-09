// Otomatik yerel yedek (yönetici bilgisayarında).
// Güvenceler:
//  - Yedek önce geçici klasöre yazılır, diskten geri okunup doğrulanır (özet + satır sayıları), ancak ondan sonra
//    kalıcı adıyla yerine konur. Yarım kalan / bozuk yedek hiçbir zaman "son yedek" sayılmaz.
//  - Son 2 doğrulanmış yedek saklanır. Daha eskisi yalnızca yeni yedek doğrulandıktan SONRA silinir; böylece
//    elde her zaman en az 2 sağlam yedek olur. Saklanan yedeklerin hiçbirinde geçmeyen belge dosyaları da silinir.
//  - Yedek klasörü kullanıcı seçebilir (ör. OneDrive / iCloud Drive klasörü: böylece bilgisayar dışında da kopya olur).
import { app, dialog, ipcMain, shell, BrowserWindow } from 'electron';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, open, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';

const KEEP = 2;
const SETTINGS = () => join(app.getPath('userData'), 'yedek-ayarlari.json');

async function settings(): Promise<{ dir: string }> {
  try { return JSON.parse(await readFile(SETTINGS(), 'utf8')); }
  catch { return { dir: join(app.getPath('documents'), 'MASS Hukuk Yedekleri') }; }
}

/** Dosyayı önce geçici adla yazar, diske işler (fsync), sonra yerine taşır */
async function atomicWrite(path: string, data: Buffer | string) {
  await mkdir(dirname(path), { recursive: true });
  const tmp = `${path}.yaziliyor-${process.pid}`;
  const fh = await open(tmp, 'w');
  try { await fh.writeFile(data); await fh.sync(); } finally { await fh.close(); }
  await rename(tmp, path);
}

const sha = (b: Buffer | string) => createHash('sha256').update(b).digest('hex');

/** Depo yolunu yedek klasörü içinde güvenli bir yola çevirir */
function filePath(dir: string, storagePath: string) {
  const base = resolve(dir, 'belgeler');
  const p = resolve(base, storagePath);
  if (!p.startsWith(base + sep)) throw new Error('Geçersiz dosya yolu');
  return p;
}

async function snapshots(dir: string) {
  const root = join(dir, 'veri');
  if (!existsSync(root)) return [];
  const names = (await readdir(root)).filter((n) => /^\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}$/.test(n)).sort();
  return names.map((n) => ({ name: n, path: join(root, n) }));
}

/** Saklanan yedeklerin hiçbirinde geçmeyen belge dosyalarını siler. Bir yedeğin listesi okunamazsa hiçbir şey silinmez. */
async function pruneFiles(dir: string) {
  const keep = new Set<string>();
  for (const s of await snapshots(dir)) {
    try { for (const p of JSON.parse(await readFile(join(s.path, 'dosyalar.json'), 'utf8')) as string[]) keep.add(filePath(dir, p)); }
    catch { return; }
  }
  const base = join(dir, 'belgeler');
  if (!existsSync(base)) return;
  const walk = async (d: string) => {
    for (const e of await readdir(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) {
        await walk(p);
        if ((await readdir(p)).length === 0) await rm(p, { recursive: true, force: true });
      } else if (!keep.has(p)) await rm(p, { force: true });
    }
  };
  await walk(base);
}

export function registerBackupIpc(getWin: () => BrowserWindow | null) {
  ipcMain.handle('backup-status', async () => {
    const { dir } = await settings();
    const list = await snapshots(dir);
    const last = list.at(-1);
    let lastAt: string | null = null, lastSize = 0;
    if (last) {
      try {
        const m = JSON.parse(await readFile(join(last.path, 'dogrulama.json'), 'utf8'));
        lastAt = m.taken_at; lastSize = m.bytes;
      } catch { /* doğrulama dosyası yoksa yedek geçersiz sayılır */ }
    }
    return { dir, count: list.length, lastAt, lastSize };
  });

  ipcMain.handle('backup-choose-dir', async () => {
    const r = await dialog.showOpenDialog(getWin()!, { title: 'Yedek klasörünü seçin', properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths[0]) return null;
    const dir = join(r.filePaths[0], r.filePaths[0].endsWith('MASS Hukuk Yedekleri') ? '' : 'MASS Hukuk Yedekleri');
    await mkdir(dir, { recursive: true });
    await atomicWrite(SETTINGS(), JSON.stringify({ dir }));
    return dir;
  });

  ipcMain.handle('backup-open-dir', async () => {
    const { dir } = await settings();
    await mkdir(dir, { recursive: true });
    await shell.openPath(dir);
  });

  /** Belge dosyalarından yedekte henüz olmayanlar */
  ipcMain.handle('backup-missing-files', async (_e, paths: string[]) => {
    const { dir } = await settings();
    const out: string[] = [];
    for (const p of paths) {
      try { if (!existsSync(filePath(dir, p))) out.push(p); } catch { /* geçersiz yol atlanır */ }
    }
    return out;
  });

  ipcMain.handle('backup-put-file', async (_e, storagePath: string, data: Uint8Array) => {
    const { dir } = await settings();
    const p = filePath(dir, storagePath);
    const buf = Buffer.from(data);
    await atomicWrite(p, buf);
    if ((await stat(p)).size !== buf.length) throw new Error('Belge yedeği doğrulanamadı: ' + storagePath);
  });

  ipcMain.handle('backup-get-file', async (_e, storagePath: string) => {
    const { dir } = await settings();
    try { return new Uint8Array(await readFile(filePath(dir, storagePath))); } catch { return null; }
  });

  /** Veri yedeğini yazar ve doğrular. counts: tablo başına beklenen satır sayısı */
  ipcMain.handle('backup-write', async (_e, json: string, counts: Record<string, number>, takenAt: string, files: string[]) => {
    const { dir } = await settings();
    const root = join(dir, 'veri');
    await mkdir(root, { recursive: true });
    const name = takenAt.slice(0, 19).replace('T', '_').replace(/:/g, '-');
    const tmp = join(root, `.yaziliyor-${name}`);
    await rm(tmp, { recursive: true, force: true });
    await mkdir(tmp);
    const expected = sha(json);
    await atomicWrite(join(tmp, 'veri.json'), json);

    // Diskten geri oku ve doğrula
    const back = await readFile(join(tmp, 'veri.json'));
    if (sha(back) !== expected) { await rm(tmp, { recursive: true, force: true }); throw new Error('Yedek doğrulanamadı (özet uyuşmuyor). Önceki yedekler korunuyor.'); }
    const parsed = JSON.parse(back.toString('utf8'));
    for (const [t, n] of Object.entries(counts)) {
      if ((parsed.tables?.[t]?.length ?? -1) !== n) { await rm(tmp, { recursive: true, force: true }); throw new Error(`Yedek doğrulanamadı (${t}). Önceki yedekler korunuyor.`); }
    }
    await atomicWrite(join(tmp, 'dosyalar.json'), JSON.stringify(files ?? []));
    await atomicWrite(join(tmp, 'dogrulama.json'), JSON.stringify({ taken_at: takenAt, sha256: expected, bytes: back.length, counts }, null, 1));
    const final = join(root, name);
    if (existsSync(final)) await rm(final, { recursive: true, force: true });
    await rename(tmp, final);

    // Temizlik: yalnızca doğrulanmış yeni yedekten sonra; son 2 yedek kalır
    const list = await snapshots(dir);
    // Her günün yalnızca en yeni yedeği, son 2 gün için (aynı gün elle alınan ek yedekler dünkü yedeği silmez)
    const byDay = new Map<string, string>();
    for (const s of list) byDay.set(s.name.slice(0, 10), s.name); // sıralı: her gün için en yenisi kalır
    const keepNames = new Set([...byDay.keys()].sort().slice(-KEEP).map((d) => byDay.get(d)!));
    for (const s of list) if (!keepNames.has(s.name)) await rm(s.path, { recursive: true, force: true });
    await pruneFiles(dir);
    // Yarım kalmış eski geçici klasörler
    for (const n of await readdir(root)) if (n.startsWith('.yaziliyor-') && join(root, n) !== tmp) await rm(join(root, n), { recursive: true, force: true });
    return { path: final, bytes: back.length };
  });

  /** Geri yükleme için bir veri.json seçtirir ve içeriğini döndürür */
  ipcMain.handle('backup-pick', async () => {
    const { dir } = await settings();
    const r = await dialog.showOpenDialog(getWin()!, { title: 'Geri yüklenecek yedeği seçin (veri.json)', defaultPath: join(dir, 'veri'), filters: [{ name: 'Yedek', extensions: ['json'] }], properties: ['openFile'] });
    if (r.canceled || !r.filePaths[0]) return null;
    return readFile(r.filePaths[0], 'utf8');
  });
}
