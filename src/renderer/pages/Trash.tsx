import { useEffect, useState } from 'react';
import { useApp } from '../store';
import type { TrashEntry } from '../lib/types';
import { Empty } from '../components/ui';
import { TABLE } from './AuditLog';
import { askText } from '../components/AskText';

/** Çöp kutusu: silinen her kayıt (zincirleme silinenlerle birlikte) burada durur ve geri yüklenebilir. */
export function Trash() {
  const app = useApp();
  const [rows, setRows] = useState<TrashEntry[] | null>(null);
  const load = () => app.backend.trashList().then(setRows).catch((e) => app.toast(e.message, true));
  useEffect(() => { load(); app.backend.flushPurges().catch(() => {}); }, []); // eslint-disable-line

  const restore = async (t: TrashEntry) => {
    if (!confirm(`"${t.summary ?? TABLE[t.table_name] ?? t.table_name}" ve birlikte silinen ${t.row_count - 1} bağlı kayıt geri yüklensin mi?`)) return;
    const n = await app.run(() => app.backend.restoreDeleted(t.tx));
    if (n !== undefined) { app.toast(`${n} kayıt geri yüklendi`); load(); }
  };

  const purge = async (t: TrashEntry) => {
    if (!confirm(`"${t.summary ?? TABLE[t.table_name] ?? t.table_name}"${t.row_count > 1 ? ` ve bağlı ${t.row_count - 1} kayıt` : ''} KALICI olarak silinecek.\n\nVeriler ve belge dosyaları sunucudan tamamen silinir, geri yüklenemez. Emin misiniz?`)) return;
    const ok = await app.run(async () => { await app.backend.purgeDeleted(t.tx); return true; }, 'Kalıcı olarak silindi');
    if (ok) load();
  };
  const purgeAll = async () => {
    const list = (rows ?? []).filter((t) => !t.restored_at);
    if (!list.length) return;
    const typed = await askText(`Çöp kutusundaki ${list.length} silme işlemi KALICI olarak silinecek; veriler ve belge dosyaları sunucudan tamamen silinir, geri yüklenemez.\n\nOnaylamak için KALICI SİL yazın:`, '', { danger: true });
    if ((typed ?? '').trim().toLocaleUpperCase('tr') !== 'KALICI SİL') return;
    let done = 0;
    const failed: string[] = [];
    for (const t of list) {
      try { await app.backend.purgeDeleted(t.tx); done++; } catch (e: any) { failed.push(e.message); }
    }
    app.toast(`${done} işlem kalıcı olarak silindi` + (failed.length ? ` · ${failed.length} silinemedi: ${failed[0]}` : ''), failed.length > 0);
    load();
  };

  return (
    <>
      <div className="page-head">
        <div><h1>Çöp kutusu</h1><div className="subtitle">Silinen kayıtlar önce buraya düşer. Bir dosya silindiğinde belgeleri, süreleri ve geçmişi de birlikte buradadır; tek tıkla geri yüklenir. "Kalıcı sil" ile veriler ve belge dosyaları sunucudan tamamen silinir.</div></div>
        <div className="head-actions">{rows && rows.some((t) => !t.restored_at) && <button className="btn danger" onClick={purgeAll}>Çöp kutusunu boşalt</button>}</div>
      </div>
      <div className="card" style={{ overflow: 'hidden' }}>
        <table className="t">
          <thead><tr><th>Silinme</th><th>Silen</th><th>Kayıt türü</th><th>Kayıt</th><th className="r">Bağlı kayıt</th><th /></tr></thead>
          <tbody>{(rows ?? []).map((t) => (
            <tr key={t.tx}>
              <td className="nowrap">{new Date(t.at).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' })}</td>
              <td>{(t.user_id && app.users.get(t.user_id)?.full_name) ?? '—'}</td>
              <td>{TABLE[t.table_name] ?? t.table_name}</td>
              <td className="strong">{t.summary ?? '—'}</td>
              <td className="r">{t.row_count > 1 ? t.row_count - 1 : '—'}</td>
              <td className="r">{t.restored_at
                ? <span className="sub">Geri yüklendi · {new Date(t.restored_at).toLocaleDateString('tr-TR')}</span>
                : <span className="flex" style={{ justifyContent: 'flex-end' }}>
                    <button className="btn sm" onClick={() => restore(t)}>Geri yükle</button>
                    <button className="btn sm ghost danger" onClick={() => purge(t)}>Kalıcı sil</button>
                  </span>}</td>
            </tr>
          ))}</tbody>
        </table>
        {rows && rows.length === 0 && <Empty>Silinmiş kayıt yok.</Empty>}
        {rows === null && <Empty>Yükleniyor…</Empty>}
      </div>
    </>
  );
}
