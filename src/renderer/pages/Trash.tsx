import { useEffect, useState } from 'react';
import { useApp } from '../store';
import type { TrashEntry } from '../lib/types';
import { Empty } from '../components/ui';
import { TABLE } from './AuditLog';

/** Çöp kutusu: silinen her kayıt (zincirleme silinenlerle birlikte) burada durur ve geri yüklenebilir. */
export function Trash() {
  const app = useApp();
  const [rows, setRows] = useState<TrashEntry[] | null>(null);
  const load = () => app.backend.trashList().then(setRows).catch((e) => app.toast(e.message, true));
  useEffect(() => { load(); }, []); // eslint-disable-line

  const restore = async (t: TrashEntry) => {
    if (!confirm(`"${t.summary ?? TABLE[t.table_name] ?? t.table_name}" ve birlikte silinen ${t.row_count - 1} bağlı kayıt geri yüklensin mi?`)) return;
    const n = await app.run(() => app.backend.restoreDeleted(t.tx));
    if (n !== undefined) { app.toast(`${n} kayıt geri yüklendi`); load(); }
  };

  return (
    <>
      <div className="page-head">
        <div><h1>Çöp kutusu</h1><div className="subtitle">Silinen kayıtlar kalıcı olarak kaybolmaz. Bir dosya silindiğinde belgeleri, süreleri ve geçmişi de birlikte buradadır; tek tıkla geri yüklenir.</div></div>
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
                : <button className="btn sm" onClick={() => restore(t)}>Geri yükle</button>}</td>
            </tr>
          ))}</tbody>
        </table>
        {rows && rows.length === 0 && <Empty>Silinmiş kayıt yok.</Empty>}
        {rows === null && <Empty>Yükleniyor…</Empty>}
      </div>
    </>
  );
}
