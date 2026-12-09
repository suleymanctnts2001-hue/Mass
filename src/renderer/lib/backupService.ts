import type { Backend, RestoreReport, Snapshot } from './backend';
import { native } from './native';

/** Yedekteki tüm belge dosyası yolları (silinmiş kayıtlarınkiler dahil — işlem kaydından) */
function storagePaths(snap: Snapshot): string[] {
  const out = new Set<string>();
  for (const t of ['powers_of_attorney', 'document_versions', 'inbox_documents', 'templates']) {
    for (const r of snap.tables[t] ?? []) if (r.storage_path) out.add(r.storage_path);
  }
  for (const a of snap.tables.audit_log ?? []) {
    for (const d of [a.old_data, a.new_data]) if (d?.storage_path) out.add(d.storage_path);
  }
  return [...out];
}

export interface BackupResult { bytes: number; newFiles: number; failedFiles: string[]; path: string }

let running: Promise<BackupResult> | null = null;

/** Tam yedek: önce yeni belge dosyaları, sonra doğrulanmış veri dosyası. Aynı anda tek yedek çalışır. */
export function runBackup(backend: Backend, onProgress?: (msg: string) => void): Promise<BackupResult> {
  if (running) return running;
  running = (async () => {
    onProgress?.('Veriler alınıyor…');
    const snap = await backend.backupSnapshot();
    const counts = Object.fromEntries(Object.entries(snap.tables).map(([t, rows]) => [t, (rows as any[]).length]));
    const all = storagePaths(snap);
    const missing = await native.backupMissingFiles(all);
    const failed: string[] = [];
    let done = 0;
    for (const p of missing) {
      onProgress?.(`Belgeler yedekleniyor ${++done}/${missing.length}`);
      try { await native.backupPutFile(p, new Uint8Array(await backend.download(p))); }
      catch { failed.push(p); }
    }
    onProgress?.('Yedek yazılıyor ve doğrulanıyor…');
    const r = await native.backupWrite(JSON.stringify(snap), counts, snap.taken_at, all.filter((p) => !failed.includes(p)));
    backend.logExport(`Otomatik yedek alındı (${missing.length - failed.length} yeni belge)`).catch(() => {});
    return { bytes: r.bytes, path: r.path, newFiles: missing.length - failed.length, failedFiles: failed };
  })().finally(() => { running = null; });
  return running;
}

/** Yedekten geri yükleme: yalnızca sunucuda olmayan kayıtlar ve dosyalar eklenir. Hiçbir şey ezilmez ve silinmez. */
export async function restoreFromBackup(backend: Backend, json: string): Promise<{ report: RestoreReport; files: number }> {
  const snap = JSON.parse(json) as Snapshot;
  if (snap?.format !== 'mass-hukuk-yedek' || !snap.tables) throw new Error('Bu dosya bir MASS Hukuk yedeği değil.');
  const report = await backend.restoreSnapshot(snap.tables);
  let files = 0;
  for (const p of storagePaths(snap)) {
    const data = await native.backupGetFile(p);
    if (!data) continue;
    try { await backend.upload(p, data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer, 'application/octet-stream'); files++; }
    catch { /* sunucuda zaten var */ }
  }
  return { report, files };
}
