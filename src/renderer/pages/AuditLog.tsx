import { useEffect, useState } from 'react';
import { useApp } from '../store';
import type { AuditEntry } from '../lib/types';
import { caseLabel } from '../lib/derive';
import { Empty } from '../components/ui';
import { matches } from '../lib/format';

const ACTION: Record<AuditEntry['action'], string> = { open: 'Açtı', insert: 'Ekledi', update: 'Değiştirdi', delete: 'Sildi', login: 'Giriş', export: 'Dışa aktardı' };
export const TABLE: Record<string, string> = {
  cases: 'Dosya', clients: 'Müvekkil', case_events: 'Dosya geçmişi', calendar_events: 'Takvim', ledger: 'Masraf/avans', documents: 'Belge',
  document_versions: 'Belge sürümü', case_access: 'Dosya yetkisi', invoices: 'Ücret kalemi', fee_agreements: 'Ücret sözleşmesi', powers_of_attorney: 'Vekaletname',
  enforcements: 'İcra takibi', collections: 'Tahsilat', seizures: 'Haciz', profiles: 'Kullanıcı', templates: 'Şablon', inbox_documents: 'UYAP evrakı', auth: 'Oturum', export: 'Çıktı',
};

export function AuditLog() {
  const app = useApp();
  const [rows, setRows] = useState<AuditEntry[] | null>(null);
  const [q, setQ] = useState('');
  const [user, setUser] = useState('');
  useEffect(() => { app.backend.listAudit(1000).then(setRows).catch((e) => app.toast(e.message, true)); }, []); // eslint-disable-line

  const list = (rows ?? []).filter((r) => (!user || r.user_id === user) && matches([r.summary, TABLE[r.table_name], r.case_id ? (app.cases.get(r.case_id) ? caseLabel(app.cases.get(r.case_id)!) : '') : ''], q));
  return (
    <>
      <div className="page-head">
        <div><h1>İşlem kaydı</h1><div className="subtitle">Kim hangi dosyayı açtı, neyi değiştirdi. Kayıtlar değiştirilemez ve silinemez.</div></div>
        <div className="head-actions">
          <input className="inp" style={{ width: 280 }} placeholder="Ara…" value={q} onChange={(e) => setQ(e.target.value)} />
          <select className="inp" style={{ width: 200 }} value={user} onChange={(e) => setUser(e.target.value)}><option value="">Tüm kullanıcılar</option>{app.db.profiles.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select>
        </div>
      </div>
      <div className="card" style={{ overflow: 'hidden' }}>
        <table className="t">
          <thead><tr><th>Zaman</th><th>Kullanıcı</th><th>İşlem</th><th>Kayıt</th><th>Dosya</th><th>Özet</th></tr></thead>
          <tbody>{list.map((r) => {
            const c = r.case_id ? app.cases.get(r.case_id) : undefined;
            return (
              <tr key={r.id}>
                <td className="nowrap">{new Date(r.at).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' })}</td>
                <td>{app.users.get(r.user_id)?.full_name ?? '—'}</td>
                <td><span className={`pill ${r.action === 'delete' ? 'rust' : r.action === 'open' ? 'blue' : 'grey'}`}>{ACTION[r.action]}</span></td>
                <td>{TABLE[r.table_name] ?? r.table_name}</td>
                <td>{c ? <button className="link" onClick={() => app.go({ page: 'case', id: c.id })}>{caseLabel(c)}</button> : r.case_id ? <span className="sub">(size kapalı dosya)</span> : '—'}</td>
                <td>{r.summary}</td>
              </tr>
            );
          })}</tbody>
        </table>
        {rows === null ? <Empty>Yükleniyor…</Empty> : !list.length && <Empty>Kayıt yok.</Empty>}
      </div>
    </>
  );
}
