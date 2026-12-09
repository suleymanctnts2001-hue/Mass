import { askText } from '../components/AskText';
import { useEffect, useMemo, useState } from 'react';
import { addMonths as addMonthsISO, fmt } from '../lib/dates';

const PAGE_SIZE = 15;
import { useApp, type Route } from '../store';
import { caseLabel, shortCourt } from '../lib/derive';
import { matches, tl, initials } from '../lib/format';
import { STAGES, type Case, type Stage } from '../lib/types';
import { Empty, Field, Modal, num, useForm } from '../components/ui';
import { ClientModal } from './Clients';
import { DaysPill } from '../components/ui';

export function Cases() {
  const { db, go, clients, users, me, today } = useApp();
  const [q, setQ] = useState('');
  const [stage, setStage] = useState<Stage | 'all'>('all');
  const [status, setStatus] = useState<'acik' | 'kapali' | 'all'>('acik');
  const [mine, setMine] = useState(false);
  const [creating, setCreating] = useState(false);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [q, stage, status, mine, from, to]);

  const rows = useMemo(() => db.cases
    .filter((c) => stage === 'all' || c.stage === stage)
    .filter((c) => status === 'all' || c.status === status)
    .filter((c) => !mine || c.responsible_id === me.id)
    .filter((c) => matches([c.esas_no, c.court, c.opposing_party, c.case_type, clients.get(c.client_id)?.name], q))
    .filter((c) => { const d = (c.created_at ?? '').slice(0, 10); return (!from || d >= from) && (!to || d <= to); })
    .sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? '') || b.esas_no.localeCompare(a.esas_no)), [db.cases, stage, status, mine, q, clients, me.id, from, to]);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const cur = Math.min(page, pages);
  const pageRows = rows.slice((cur - 1) * PAGE_SIZE, cur * PAGE_SIZE);

  const nextDeadline = (cid: string) => db.calendar_events.filter((e) => e.case_id === cid && !e.done && e.date >= today && e.kind === 'sure').sort((a, b) => a.date.localeCompare(b.date))[0];

  return (
    <>
      <div className="page-head">
        <h1>Dosyalar</h1>
        <div className="head-actions">
          <input className="inp" style={{ width: 320 }} placeholder="Esas no, mahkeme, taraf ara…" value={q} onChange={(e) => setQ(e.target.value)} />
          <select className="inp" style={{ width: 150 }} value={stage} onChange={(e) => setStage(e.target.value as any)}>
            <option value="all">Tüm aşamalar</option>
            {STAGES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
          <select className="inp" style={{ width: 120 }} value={status} onChange={(e) => setStatus(e.target.value as any)}>
            <option value="acik">Açık</option><option value="kapali">Kapalı</option><option value="all">Tümü</option>
          </select>
          <label className="chk" style={{ margin: 0 }}><input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} /> Sorumlusu benim</label>
          <button className="btn primary" onClick={() => setCreating(true)}>+ Yeni dosya</button>
        </div>
      </div>
      <div className="flex mb" style={{ marginTop: -8 }}>
        <span className="sub">Açılış tarihi:</span>
        <input type="date" className="inp" style={{ width: 170, padding: '6px 10px' }} value={from} onChange={(e) => setFrom(e.target.value)} aria-label="Başlangıç" />
        <span className="sub">–</span>
        <input type="date" className="inp" style={{ width: 170, padding: '6px 10px' }} value={to} onChange={(e) => setTo(e.target.value)} aria-label="Bitiş" />
        {[['Bu ay', 0], ['Son 3 ay', 3], ['Bu yıl', 12]].map(([l, n]) => (
          <button key={l as string} className="chip" style={{ padding: '5px 12px' }} onClick={() => {
            const t = today; setTo('');
            setFrom(n === 0 ? t.slice(0, 8) + '01' : n === 12 ? t.slice(0, 5) + '01-01' : addMonthsISO(t, -3));
          }}>{l}</button>
        ))}
        {(from || to) && <button className="link" onClick={() => { setFrom(''); setTo(''); }}>Temizle</button>}
        <span className="sub" style={{ marginLeft: 'auto' }}>{rows.length} dosya</span>
      </div>
      <div className="card" style={{ overflow: 'hidden' }}>
        <table className="t">
          <thead><tr><th>Açılış</th><th>Dosya</th><th>Müvekkil</th><th>Karşı taraf</th><th>Tür</th><th>Aşama</th><th>Sıradaki süre</th><th className="r">Değer</th><th>Sorumlu</th></tr></thead>
          <tbody>
            {pageRows.map((c) => {
              const nd = nextDeadline(c.id);
              return (
                <tr key={c.id} className="click" onClick={() => go({ page: 'case', id: c.id })}>
                  <td className="nowrap sub">{fmt(c.created_at?.slice(0, 10))}</td>
                  <td><div className="strong">{shortCourt(c.court)}</div><div className="sub">{c.esas_no} E.</div></td>
                  <td>{clients.get(c.client_id)?.name}<div className="sub">{c.client_role}</div></td>
                  <td>{c.opposing_party}</td>
                  <td>{c.case_type}</td>
                  <td><span className="pill grey">{STAGES.find((s) => s.id === c.stage)?.label}</span><div className="sub mt-s">{c.current_step}</div></td>
                  <td>{nd ? <div><DaysPill date={nd.date} today={today} /><div className="sub mt-s">{nd.title}</div></div> : <span className="sub">—</span>}</td>
                  <td className="r">{c.value ? tl(c.value) : '—'}</td>
                  <td className="nowrap">{initials(users.get(c.responsible_id)?.full_name ?? '')}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!rows.length && <Empty>Dosya bulunamadı.</Empty>}
        {pages > 1 && (
          <div className="between" style={{ padding: '12px 16px', borderTop: '1px solid var(--line)' }}>
            <span className="sub">{(cur - 1) * PAGE_SIZE + 1}–{Math.min(cur * PAGE_SIZE, rows.length)} / {rows.length}</span>
            <div className="flex">
              <button className="btn sm" disabled={cur === 1} onClick={() => setPage(cur - 1)}>‹ Önceki</button>
              {Array.from({ length: pages }, (_, i) => i + 1).filter((n) => n === 1 || n === pages || Math.abs(n - cur) <= 2).map((n, i, arr) => (
                <span key={n} className="flex">
                  {i > 0 && n - arr[i - 1] > 1 && <span className="sub">…</span>}
                  <button className={`btn sm ${n === cur ? 'primary' : ''}`} onClick={() => setPage(n)}>{n}</button>
                </span>
              ))}
              <button className="btn sm" disabled={cur === pages} onClick={() => setPage(cur + 1)}>Sonraki ›</button>
            </div>
          </div>
        )}
      </div>
      {creating && <NewCaseModal onClose={() => setCreating(false)} />}
    </>
  );
}

/** Dosyayı ve bağlı tüm kayıtlarını (geçmiş, süreler, belgeler, icra) siler. Masraf kayıtları müvekkilde kalır. */
export async function deleteCase(app: ReturnType<typeof useApp>, caseId: string, after: Route = { page: 'cases' }): Promise<boolean> {
  const c = app.cases.get(caseId);
  if (!c) return false;
  const answer = await askText(`"${caseLabel(c)}" dosyası; geçmişi, süreleri, belgeleri ve icra kayıtlarıyla birlikte silinecek (çöp kutusundan geri yüklenebilir).\nOnaylamak için esas numarasını yazın: ${c.esas_no}`);
  if (answer?.trim() !== c.esas_no) { if (answer !== null) app.toast('Esas no eşleşmedi, silinmedi.', true); return false; }
  const paths = app.db.document_versions.filter((v) => v.case_id === caseId).map((v) => v.storage_path);
  const ok = await app.run(async () => {
    await app.backend.remove('cases', caseId);
    for (const p of paths) await app.backend.removeFile(p).catch(() => {});
    return true;
  }, 'Dosya silindi');
  if (ok) app.go(after);
  return !!ok;
}

export function NewCaseModal({ onClose, existing, clientId }: { onClose(): void; existing?: Case; clientId?: string }) {
  const app = useApp();
  const { db, me } = app;
  const { v, bind, setV } = useForm<any>(existing ? { ...existing, value: existing.value ?? '' } : {
    client_id: clientId ?? '', case_type: '', court: '', esas_no: '', client_role: 'Davacı', opposing_party: '', opposing_counsel: '',
    value: '', stage: 'ilk_derece', status: 'acik', responsible_id: me.id, current_step: '',
  });
  const [newClient, setNewClient] = useState(false);
  const staff = db.profiles.filter((p) => p.active && p.role !== 'katip');

  const save = async () => {
    if (!v.client_id || !v.court || !v.esas_no || !v.case_type) return app.toast('Müvekkil, mahkeme, esas no ve dava türü gerekli.', true);
    const esas = String(v.esas_no).replace(/\s/g, '').replace(/E\.?$/i, '');
    if (!/^\d{4}\/\d+$/.test(esas)) return app.toast('Esas no "2026/412" biçiminde olmalı.', true);
    const dup = db.cases.find((c) => c.esas_no === esas && c.court === v.court.trim() && c.id !== existing?.id);
    if (dup) return app.toast('Bu mahkeme ve esas no ile kayıtlı dosya var.', true);
    const row: Partial<Case> = {
      client_id: v.client_id, case_type: v.case_type.trim(), court: v.court.trim(), esas_no: esas, karar_no: v.karar_no || null,
      client_role: v.client_role, opposing_party: v.opposing_party.trim(), opposing_counsel: v.opposing_counsel || null,
      value: v.value === '' ? null : num(v.value), stage: v.stage, status: v.status, responsible_id: v.responsible_id, current_step: v.current_step || null, notes: v.notes || null,
    };
    if (existing) { await app.update('cases', existing.id, row, 'Dosya güncellendi'); onClose(); return; }
    const c = await app.insert('cases', row, 'Dosya açıldı');
    if (c) {
      await app.backend.insert('case_events', { case_id: c.id, date: app.today, kind: 'belge', title: 'Dosya açıldı', detail: `${caseLabel(c)} · ${v.case_type}` }).catch(() => {});
      await app.reload();
      app.go({ page: 'case', id: c.id });
    }
    onClose();
  };

  const courts = useMemo(() => [...new Set(db.cases.map((c) => c.court))].sort(), [db.cases]);
  const types = useMemo(() => [...new Set(db.cases.map((c) => c.case_type))].sort(), [db.cases]);

  return (
    <Modal title={existing ? 'Dosya bilgileri' : 'Yeni dosya'} onClose={onClose} wide
      footer={<>
        {existing && me.role === 'ortak' && <button className="btn ghost danger" style={{ marginRight: 'auto' }} onClick={() => deleteCase(app, existing.id).then((ok) => ok && onClose())}>Dosyayı sil</button>}
        <button className="btn" onClick={onClose}>Vazgeç</button><button className="btn primary" onClick={save}>{existing ? 'Kaydet' : 'Dosyayı aç'}</button></>}>
      <div className="row2">
        <Field label="Müvekkil">
          <div className="flex">
            <select className="inp" {...bind('client_id')}>
              <option value="">Seçin…</option>
              {[...db.clients].sort((a, b) => a.name.localeCompare(b.name, 'tr')).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <button type="button" className="btn sm" onClick={() => setNewClient(true)}>+ Yeni</button>
          </div>
        </Field>
        <Field label="Müvekkilin sıfatı">
          <select {...bind('client_role')}>{['Davacı', 'Davalı', 'Alacaklı', 'Borçlu', 'Müdahil', 'Katılan', 'Şüpheli/Sanık', 'Başvurucu'].map((r) => <option key={r}>{r}</option>)}</select>
        </Field>
      </div>
      <div className="row2">
        <Field label="Mahkeme / icra dairesi"><input list="courts" {...bind('court')} placeholder="İstanbul 14. Asliye Ticaret Mahkemesi" /></Field>
        <div className="row2">
          <Field label="Esas no"><input {...bind('esas_no')} placeholder="2026/412" /></Field>
          <Field label="Karar no"><input {...bind('karar_no')} /></Field>
        </div>
      </div>
      <datalist id="courts">{courts.map((c) => <option key={c} value={c} />)}</datalist>
      <datalist id="types">{types.map((c) => <option key={c} value={c} />)}</datalist>
      <div className="row2">
        <Field label="Karşı taraf"><input {...bind('opposing_party')} /></Field>
        <Field label="Karşı taraf vekili"><input {...bind('opposing_counsel')} /></Field>
      </div>
      <div className="row3">
        <Field label="Dava / takip türü"><input list="types" {...bind('case_type')} placeholder="Alacak davası" /></Field>
        <Field label="Dava değeri (₺)"><input {...bind('value')} inputMode="decimal" /></Field>
        <Field label="Sorumlu avukat"><select {...bind('responsible_id')}>{staff.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select></Field>
      </div>
      <div className="row3">
        <Field label="Aşama"><select {...bind('stage')}>{STAGES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></Field>
        <Field label="Durum"><select {...bind('status')}><option value="acik">Açık</option><option value="kapali">Kapalı</option></select></Field>
        <Field label="Kısa durum"><input {...bind('current_step')} placeholder="Cevap dilekçesi, bilirkişide…" /></Field>
      </div>
      {!existing && <div className="notice">Dosyayı açan kişi ve sorumlu avukat otomatik olarak düzenleme yetkisi alır. Diğer kişilere dosya sayfasındaki “Erişim” kartından yetki verebilirsiniz.</div>}
      {newClient && <ClientModal client={null} onClose={() => setNewClient(false)} onCreated={(c) => setV((s: any) => ({ ...s, client_id: c.id }))} />}
    </Modal>
  );
}
