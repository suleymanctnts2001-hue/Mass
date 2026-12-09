import { useMemo, useState } from 'react';
import { useApp } from '../store';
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

  const rows = useMemo(() => db.cases
    .filter((c) => stage === 'all' || c.stage === stage)
    .filter((c) => status === 'all' || c.status === status)
    .filter((c) => !mine || c.responsible_id === me.id)
    .filter((c) => matches([c.esas_no, c.court, c.opposing_party, c.case_type, clients.get(c.client_id)?.name], q))
    .sort((a, b) => b.esas_no.localeCompare(a.esas_no)), [db.cases, stage, status, mine, q, clients, me.id]);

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
      <div className="card" style={{ overflow: 'hidden' }}>
        <table className="t">
          <thead><tr><th>Dosya</th><th>Müvekkil</th><th>Karşı taraf</th><th>Tür</th><th>Aşama</th><th>Sıradaki süre</th><th className="r">Değer</th><th>Sorumlu</th></tr></thead>
          <tbody>
            {rows.map((c) => {
              const nd = nextDeadline(c.id);
              return (
                <tr key={c.id} className="click" onClick={() => go({ page: 'case', id: c.id })}>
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
      </div>
      {creating && <NewCaseModal onClose={() => setCreating(false)} />}
    </>
  );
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
      footer={<><button className="btn" onClick={onClose}>Vazgeç</button><button className="btn primary" onClick={save}>{existing ? 'Kaydet' : 'Dosyayı aç'}</button></>}>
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
