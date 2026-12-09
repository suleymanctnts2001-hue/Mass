import { askText } from '../components/AskText';
import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../store';
import { caseLabel, clientBalance, shortCourt } from '../lib/derive';
import { fmt } from '../lib/dates';
import { initials, tl } from '../lib/format';
import { ROLE_LABEL, STAGES, calKindLabel, ledgerKindFromLabel, ledgerLabel, type CaseEvent, type EventKind } from '../lib/types';
import { ExpenseKindInput } from './Finance';
import { DaysPill, Empty, Field, Modal, num, useForm } from '../components/ui';
import { DeadlineCalculator } from '../components/DeadlineCalculator';
import { NewCaseModal, deleteCase } from './Cases';
import { DocumentList, uploadToCase } from './Documents';
import { PetitionModal } from './Documents';

export const KIND_LABEL: Record<EventKind, string> = { tebligat: 'Tebligat', dilekce: 'Dilekçe', durusma: 'Duruşma', karar: 'Karar', masraf: 'Masraf', belge: 'Belge', not: 'Not', diger: 'Diğer' };

export function CaseDetail() {
  const app = useApp();
  const { db, route, cases, clients, users, go, backend, today } = app;
  const c = cases.get(route.id!);
  const [tab, setTab] = useState(route.tab ?? 'history');
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(false);
  const [petition, setPetition] = useState(false);

  useEffect(() => { if (c) backend.logOpen(c.id).catch(() => {}); }, [c?.id]); // eslint-disable-line

  if (!c) return <Empty>Dosya bulunamadı ya da bu dosyayı görme yetkiniz yok.</Empty>;
  const client = clients.get(c.client_id)!;
  const edit = app.canEdit(c.id);
  const docs = db.documents.filter((d) => d.case_id === c.id);
  const deadlines = db.calendar_events.filter((e) => e.case_id === c.id).sort((a, b) => a.date.localeCompare(b.date));
  const openDeadlines = deadlines.filter((e) => !e.done && e.kind === 'sure');
  const nextHearing = deadlines.find((e) => e.kind === 'durusma' && e.date >= today && !e.done);
  const fee = db.fee_agreements.find((f) => f.case_id === c.id);

  // Geçmiş: dosya olayları + tamamlanmamış süreler en üstte
  const pending = openDeadlines.map((d) => ({ id: 'p' + d.id, date: d.date, kind: 'sure' as const, title: `${d.title} · son gün ${fmt(d.date)}`, detail: d.calc_detail?.split('\n')[0], pending: true, ev: d }));
  const history = [...db.case_events.filter((e) => e.case_id === c.id)].sort((a, b) => b.date.localeCompare(a.date) || (b.created_at ?? '').localeCompare(a.created_at ?? ''));

  return (
    <>
      <div className="page-head">
        <div>
          <div className="sub" style={{ fontSize: 14 }}><button className="link" onClick={() => go({ page: 'clients', id: client.id })}>{client.name}</button> › {c.case_type}</div>
          <h1 style={{ marginTop: 8 }}>{c.court.replace(' Mahkemesi', '')} · {c.esas_no} E.</h1>
          <div className="subtitle">
            {c.client_role}: {client.name} (müvekkil) · {c.client_role === 'Davacı' ? 'Davalı' : c.client_role === 'Alacaklı' ? 'Borçlu' : 'Karşı taraf'}: {c.opposing_party}
            {c.value ? ` · Dava değeri ${tl(c.value)}` : ''}{c.status === 'kapali' ? ' · KAPALI' : ''}
          </div>
        </div>
        <div className="head-actions">
          <button className="btn" onClick={() => setPetition(true)}>Dilekçe oluştur</button>
          {edit && <button className="btn" onClick={() => setEditing(true)}>Düzenle</button>}
          {edit && app.me.role === 'ortak' && <button className="btn danger" onClick={() => deleteCase(app, c.id)}>Sil</button>}
          {edit && <button className="btn primary" onClick={() => setAdding(true)}>+ İşlem ekle</button>}
        </div>
      </div>

      <div className="chips" style={{ marginTop: -6 }}>
        {STAGES.map((s, i) => (
          <button key={s.id} className={`chip ${c.stage === s.id ? 'active' : ''}`} disabled={!edit}
            onClick={() => edit && c.stage !== s.id && app.run(async () => {
              await backend.update('cases', c.id, { stage: s.id });
              await backend.insert('case_events', { case_id: c.id, date: today, kind: 'not', title: `Aşama: ${s.label}`, detail: `${STAGES.find((x) => x.id === c.stage)?.label} → ${s.label}` });
            }, `Aşama güncellendi: ${s.label}`)}>
            {i + 1} · {s.label}
          </button>
        ))}
      </div>

      <div className="grid-main wide" style={{ gridTemplateColumns: 'minmax(0,1fr) 400px' }}>
        <div className="card">
          <div className="tabs">
            {[['history', 'Geçmiş'], ['docs', `Belgeler (${docs.length})`], ['deadlines', `Süreler (${openDeadlines.length})`], ['expenses', 'Masraf'], ['notes', 'Notlar']].map(([k, l]) => (
              <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{l}</button>
            ))}
          </div>
          {tab === 'history' && (
            <div className="timeline">
              {[...pending, ...history].map((e: any) => (
                <div key={e.id} className="tl-item">
                  <span className={`tl-dot ${e.pending ? 'rust' : e.kind === 'tebligat' || e.kind === 'durusma' ? 'blue' : ''}`} />
                  <div className="tl-title between">
                    <span>{e.title}</span>
                    {edit && <button className="btn sm ghost danger" title="Kaydı sil" onClick={() => confirm('Bu kayıt silinsin mi?') && (e.pending ? app.remove('calendar_events', e.ev.id, 'Süre silindi') : app.remove('case_events', e.id, 'Kayıt silindi'))}>×</button>}
                  </div>
                  <div className="tl-sub">
                    {e.pending
                      ? <>{e.detail ?? ''} · <DaysPill date={e.date} today={today} /></>
                      : <>{fmt(e.date)}{e.detail ? ` · ${e.detail}` : ''}{e.created_by && users.get(e.created_by) ? ` · Av. ${initials(users.get(e.created_by)!.full_name)}` : ''}</>}
                  </div>
                </div>
              ))}
              {!pending.length && !history.length && <Empty>Henüz kayıt yok.</Empty>}
            </div>
          )}
          {tab === 'docs' && <div style={{ padding: 20 }}><DocumentList caseId={c.id} /></div>}
          {tab === 'deadlines' && <CaseDeadlines caseId={c.id} />}
          {tab === 'expenses' && <CaseExpenses caseId={c.id} />}
          {tab === 'notes' && <CaseNotes caseId={c.id} />}
        </div>

        <div className="stack">
          <div className="card pad">
            <div className="kv">
              <div><div className="k">Sorumlu avukat</div><div className="v strong">Av. {initials(users.get(c.responsible_id)?.full_name ?? '')}</div></div>
              <div><div className="k">Sonraki duruşma</div><div className="v strong">{nextHearing ? `${fmt(nextHearing.date)}${nextHearing.time ? ' · ' + nextHearing.time : ''}` : '—'}</div></div>
              <div><div className="k">Avans bakiyesi</div><div className="v strong">{tl(clientBalance(db, client.id))}</div></div>
              <div><div className="k">Ücret</div><div className="v strong">{fee ? (fee.type === 'yuzde' ? `%${fee.percent} · tahsilde` : tl(fee.amount)) : '—'}</div></div>
            </div>
          </div>
          <AccessCard caseId={c.id} />
        </div>
      </div>

      {adding && <AddEventModal caseId={c.id} onClose={() => setAdding(false)} />}
      {editing && <NewCaseModal existing={c} onClose={() => setEditing(false)} />}
      {petition && <PetitionModal caseId={c.id} onClose={() => setPetition(false)} />}
    </>
  );
}

function AccessCard({ caseId }: { caseId: string }) {
  const app = useApp();
  const { db, users, cases } = app;
  const c = cases.get(caseId)!;
  const [adding, setAdding] = useState(false);
  const rows = db.case_access.filter((a) => a.case_id === caseId)
    .sort((a, b) => (a.user_id === c.responsible_id ? -1 : b.user_id === c.responsible_id ? 1 : a.level.localeCompare(b.level)));
  const hidden = db.profiles.filter((p) => p.active && !rows.some((r) => r.user_id === p.id));
  const edit = app.canEdit(caseId);

  const setLevel = (uid: string, level: 'edit' | 'view' | 'none') => {
    if (uid === app.me.id && level !== 'edit' && !confirm('Kendi yetkinizi düşürüyorsunuz. Emin misiniz?')) return;
    app.run(() => app.backend.setCaseAccess(caseId, uid, level), 'Erişim güncellendi');
  };

  return (
    <div className="card pad">
      <div className="between mb">
        <h2>Erişim</h2>
        {edit && <button className="btn sm" onClick={() => setAdding(true)}>+ Avukat ekle</button>}
      </div>
      {rows.map((r) => {
        const u = users.get(r.user_id);
        const label = r.user_id === c.responsible_id ? 'Sorumlu · düzenler' : r.level === 'edit' ? 'Düzenler' : 'Yalnızca görür';
        return (
          <div key={r.id} className="between" style={{ padding: '7px 0' }}>
            <span>{u?.role === 'katip' ? '' : 'Av. '}{u?.full_name ?? '—'}</span>
            {edit && r.user_id !== c.responsible_id ? (
              <select className="inp" style={{ width: 160, padding: '4px 8px', fontSize: 13 }} value={r.level} onChange={(e) => setLevel(r.user_id, e.target.value as any)}>
                <option value="edit">Düzenler</option><option value="view">Yalnızca görür</option><option value="none">Erişimi kaldır</option>
              </select>
            ) : (
              <span className={r.user_id === c.responsible_id ? 'txt-green' : r.level === 'edit' ? 'txt-blue' : 'sub'} style={{ fontSize: 14 }}>{label}</span>
            )}
          </div>
        );
      })}
      <div className="notice mt">
        {hidden.length ? `${hidden.map((h) => (h.role === 'katip' ? '' : 'Av. ') + h.full_name).join(', ')} bu dosyayı göremez. ` : ''}
        Her açılış ve değişiklik işlem kaydına yazılır.
      </div>
      {adding && (
        <Modal title="Erişim ver" onClose={() => setAdding(false)}>
          {hidden.length ? hidden.map((p) => (
            <div key={p.id} className="between" style={{ padding: '8px 0' }}>
              <span>{p.full_name} <span className="sub">· {ROLE_LABEL[p.role]}</span></span>
              <span className="flex">
                <button className="btn sm" onClick={() => { setLevel(p.id, 'view'); setAdding(false); }}>Görür</button>
                <button className="btn sm primary" onClick={() => { setLevel(p.id, 'edit'); setAdding(false); }}>Düzenler</button>
              </span>
            </div>
          )) : <Empty>Tüm kullanıcıların erişimi var.</Empty>}
        </Modal>
      )}
    </div>
  );
}

function AddEventModal({ caseId, onClose }: { caseId: string; onClose(): void }) {
  const app = useApp();
  const { today, backend } = app;
  const c = app.cases.get(caseId)!;
  const [kind, setKind] = useState<EventKind | 'sure'>('tebligat');
  const { v, bind, setV } = useForm<any>({ date: today, title: '', detail: '', time: '10:00', place: '', amount: '', ledger_kind: 'Harç', step: '' });

  const save = async () => {
    const ok = await app.run(async () => {
      if (kind === 'durusma') {
        await backend.insert('calendar_events', { case_id: caseId, kind: 'durusma', title: v.title || 'Duruşma', date: v.date, time: v.time, place: v.place || null, done: false, remind_days: 2, assignee_id: c.responsible_id });
        await backend.insert('case_events', { case_id: caseId, date: today, kind: 'durusma', title: `Duruşma günü verildi · ${fmt(v.date)} ${v.time}`, detail: v.place || null });
      } else if (kind === 'masraf') {
        const amount = num(v.amount);
        if (!amount) throw new Error('Tutar girin.');
        const k = ledgerKindFromLabel(v.ledger_kind || 'Diğer');
        const desc = v.title || ledgerLabel(k);
        await backend.insert('ledger', { client_id: c.client_id, case_id: caseId, date: v.date, kind: k, description: desc, amount });
        await backend.insert('case_events', { case_id: caseId, date: v.date, kind: 'masraf', title: `Masraf · ${desc.toLocaleLowerCase('tr')} ${tl(amount)}`, detail: 'avanstan düşüldü' });
      } else {
        if (!v.title) throw new Error('Başlık girin.');
        await backend.insert('case_events', { case_id: caseId, date: v.date, kind: kind as EventKind, title: v.title, detail: v.detail || null } as Partial<CaseEvent>);
      }
      if (v.step) await backend.update('cases', caseId, { current_step: v.step });
      return true;
    }, 'Kaydedildi');
    if (ok) onClose();
  };

  return (
    <Modal title="İşlem ekle" onClose={onClose} wide footer={kind === 'sure' ? undefined : <><button className="btn" onClick={onClose}>Vazgeç</button><button className="btn primary" onClick={save}>Kaydet</button></>}>
      <div className="chips" style={{ marginTop: 0 }}>
        {(['tebligat', 'sure', 'dilekce', 'durusma', 'karar', 'masraf', 'not'] as const).map((k) => (
          <button key={k} className={`chip ${kind === k ? 'active' : ''}`} onClick={() => setKind(k)}>{k === 'sure' ? 'Süre hesapla' : KIND_LABEL[k as EventKind]}</button>
        ))}
      </div>
      {kind === 'sure' || kind === 'tebligat' ? (
        <>
          {kind === 'tebligat' && <div className="notice mb">Tebligat kaydı, tebliğ tarihinden işlem süresi hesaplanarak eklenir. Süre doğurmayan tebligatlar için “Not” kullanın.</div>}
          <DeadlineCalculator fixedCaseId={caseId} onAdded={onClose} />
        </>
      ) : (
        <>
          <div className="row2">
            <Field label="Tarih"><input type="date" {...bind('date')} /></Field>
            {kind === 'durusma' ? <Field label="Saat"><input type="time" {...bind('time')} /></Field>
              : kind === 'masraf' ? <Field label="Tür (seçin ya da yazın)"><ExpenseKindInput value={v.ledger_kind} onChange={(x) => setV((s: any) => ({ ...s, ledger_kind: x }))} /></Field>
              : <div />}
          </div>
          {kind === 'durusma' && <Field label="Salon / e-Duruşma"><input {...bind('place')} placeholder="Salon 4" /></Field>}
          {kind === 'masraf' && <Field label="Tutar (₺)"><input {...bind('amount')} inputMode="decimal" /></Field>}
          <Field label={kind === 'masraf' ? 'Açıklama' : 'Başlık'}><input {...bind('title')} placeholder={kind === 'karar' ? 'Karar · kısmen kabul' : kind === 'dilekce' ? 'Cevaba cevap dilekçesi verildi' : ''} /></Field>
          {kind !== 'masraf' && kind !== 'durusma' && <Field label="Ayrıntı"><textarea {...bind('detail')} /></Field>}
          <Field label="Dosyanın kısa durumu (isteğe bağlı)"><input {...bind('step')} placeholder={c.current_step ?? ''} /></Field>
        </>
      )}
    </Modal>
  );
}

function CaseDeadlines({ caseId }: { caseId: string }) {
  const app = useApp();
  const { db, today, users } = app;
  const [calc, setCalc] = useState(false);
  const rows = db.calendar_events.filter((e) => e.case_id === caseId).sort((a, b) => b.date.localeCompare(a.date));
  const edit = app.canEdit(caseId);
  return (
    <div>
      <table className="t">
        <thead><tr><th>Tarih</th><th>Tür</th><th>İşlem</th><th>Kalan</th><th>Sorumlu</th><th></th></tr></thead>
        <tbody>
          {rows.map((e) => (
            <tr key={e.id} style={{ opacity: e.done ? 0.5 : 1 }}>
              <td className="nowrap">{fmt(e.date)}{e.time ? ` ${e.time}` : ''}</td>
              <td>{calKindLabel(e.kind)}</td>
              <td>{e.title}{e.calc_detail && <div className="sub" style={{ whiteSpace: 'pre-line' }}>{e.calc_detail}</div>}</td>
              <td>{e.done ? <span className="pill green">Tamam</span> : <DaysPill date={e.date} today={today} />}</td>
              <td className="nowrap">{initials(users.get(e.assignee_id ?? '')?.full_name ?? '')}</td>
              <td className="r">{edit && <>
                <button className="btn sm" onClick={() => app.update('calendar_events', e.id, { done: !e.done }, e.done ? 'Açık olarak işaretlendi' : 'Tamamlandı')}>{e.done ? 'Geri al' : 'Yapıldı'}</button>{' '}
                <button className="btn sm ghost danger" onClick={() => confirm('Silinsin mi?') && app.remove('calendar_events', e.id, 'Silindi')}>Sil</button>
              </>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <Empty>Süre kaydı yok.</Empty>}
      {edit && <div style={{ padding: 16 }}><button className="btn" onClick={() => setCalc(true)}>+ Süre hesapla ve ekle</button></div>}
      {calc && <Modal title="Süre hesapla" onClose={() => setCalc(false)}><DeadlineCalculator fixedCaseId={caseId} onAdded={() => setCalc(false)} /></Modal>}
    </div>
  );
}

function CaseExpenses({ caseId }: { caseId: string }) {
  const app = useApp();
  const { db } = app;
  const rows = db.ledger.filter((l) => l.case_id === caseId).sort((a, b) => a.date.localeCompare(b.date));
  const cf = db.counsel_fees.filter((f) => f.case_id === caseId);
  const total = rows.reduce((s, r) => s + (r.kind === 'avans' ? 0 : r.amount), 0);
  const [cfOpen, setCfOpen] = useState(false);
  const { v, bind } = useForm<any>({ amount: '', awarded_on: app.today, collected: '0', note: '' });
  return (
    <div>
      <table className="t">
        <thead><tr><th>Tarih</th><th>Açıklama</th><th>Tür</th><th className="r">Tutar</th><th /></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.id}><td>{fmt(r.date)}</td><td>{r.description}</td><td>{ledgerLabel(r.kind)}</td><td className="r">{r.kind === 'avans' ? '+' : '−'}{tl(r.amount)}</td><td className="r">{app.canEdit(caseId) && <button className="btn sm ghost danger" title="Sil" onClick={() => confirm('Masraf kaydı silinsin mi?') && app.remove('ledger', r.id, 'Silindi')}>×</button>}</td></tr>)}</tbody>
        <tfoot><tr><td colSpan={3}>Bu dosyada harcanan</td><td className="r">{tl(total)}</td><td /></tr></tfoot>
      </table>
      <div style={{ padding: 20 }}>
        <div className="between mb"><h3 style={{ margin: 0 }}>Karşı taraf vekalet ücreti</h3>{app.canEdit(caseId) && <button className="btn sm" onClick={() => setCfOpen(true)}>+ Ekle</button>}</div>
        {cf.length ? cf.map((f) => (
          <div key={f.id} className="list-row">
            <span>{fmt(f.awarded_on)} · {f.note || 'Hükmedilen vekalet ücreti'}</span>
            <span className="flex">{app.canEdit(caseId) && <button className="btn sm ghost danger" title="Sil" onClick={() => confirm('Silinsin mi?') && app.remove('counsel_fees', f.id, 'Silindi')}>×</button>}{tl(f.collected)} / {tl(f.amount)} {f.collected >= f.amount ? <span className="pill green">Tahsil edildi</span> : <button className="btn sm" onClick={async () => {
              const s = await askText('Tahsil edilen toplam tutar (₺)', String(f.amount));
              if (s) app.update('counsel_fees', f.id, { collected: num(s) }, 'Güncellendi');
            }}>Tahsilat gir</button>}</span>
          </div>
        )) : <div className="sub">Kayıt yok. Karar ile hükmedilen karşı taraf vekalet ücreti avukata aittir (Av. K. 164/5) ve ayrıca izlenir.</div>}
      </div>
      {cfOpen && (
        <Modal title="Karşı taraf vekalet ücreti" onClose={() => setCfOpen(false)} footer={<button className="btn primary" onClick={async () => {
          await app.insert('counsel_fees', { case_id: caseId, amount: num(v.amount), awarded_on: v.awarded_on, collected: num(v.collected), note: v.note || null }, 'Eklendi');
          setCfOpen(false);
        }}>Kaydet</button>}>
          <div className="row2"><Field label="Hükmedilen tutar"><input {...bind('amount')} /></Field><Field label="Karar tarihi"><input type="date" {...bind('awarded_on')} /></Field></div>
          <div className="row2"><Field label="Tahsil edilen"><input {...bind('collected')} /></Field><Field label="Not"><input {...bind('note')} /></Field></div>
        </Modal>
      )}
    </div>
  );
}

function CaseNotes({ caseId }: { caseId: string }) {
  const app = useApp();
  const c = app.cases.get(caseId)!;
  const [text, setText] = useState(c.notes ?? '');
  const dirty = useMemo(() => text !== (c.notes ?? ''), [text, c.notes]);
  return (
    <div style={{ padding: 20 }}>
      <textarea className="inp" style={{ minHeight: 260 }} value={text} onChange={(e) => setText(e.target.value)} readOnly={!app.canEdit(caseId)} placeholder="Dosyaya ilişkin notlar, strateji, müvekkil görüşmeleri…" />
      {app.canEdit(caseId) && <div className="flex mt"><button className="btn primary" disabled={!dirty} onClick={() => app.update('cases', caseId, { notes: text }, 'Not kaydedildi')}>Kaydet</button></div>}
    </div>
  );
}

export { uploadToCase, caseLabel, shortCourt };
