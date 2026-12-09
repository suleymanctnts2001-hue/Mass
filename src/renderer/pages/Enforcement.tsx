import { useMemo, useState } from 'react';
import { useApp } from '../store';
import { coverAccount, type InterestKind } from '../lib/interest';
import { addDays, addMonths, fmt } from '../lib/dates';
import { tl } from '../lib/format';
import { caseLabel } from '../lib/derive';
import { ENF_LABEL, PHASE_LABEL, SEIZURE_LABEL, type Enforcement as Enf, type Seizure } from '../lib/types';
import { Empty, Field, Modal, num, useForm } from '../components/ui';
import { native, printDoc } from '../lib/native';
import { deleteCase } from './Cases';

const PHASE_TONE: Record<Enf['phase'], string> = { odeme_emri: 'grey', itiraz: 'amber', kesinlesti: 'blue', haciz: 'blue', satis: 'blue', tahsil: 'green', kapandi: 'grey' };

export function useCover(e: Enf | undefined) {
  const app = useApp();
  const { db, today } = app;
  return useMemo(() => {
    if (!e) return null;
    const led = db.ledger.filter((l) => l.case_id === e.case_id && l.kind !== 'avans' && l.kind !== 'iade');
    const sum = (f: (k: string) => boolean) => led.filter((l) => f(l.kind)).reduce((s, l) => s + l.amount, 0);
    const costs = [
      { label: 'Takip gideri ve harçlar', amount: sum((k) => k === 'harc' || k === 'tebligat') },
      { label: 'Haciz yol masrafı', amount: sum((k) => k === 'yol') },
      { label: 'Diğer masraflar', amount: sum((k) => !['harc', 'tebligat', 'yol'].includes(k)) },
    ].filter((c) => c.amount > 0);
    const cols = db.collections.filter((c) => c.case_id === e.case_id);
    return coverAccount({
      principal: e.principal, pre_interest: e.pre_interest, start_date: e.start_date, interest_kind: e.interest_kind, fixed_rate: e.fixed_rate,
      costs, counsel_fee: e.counsel_fee, collections: cols,
    }, today, db.interest_rates);
  }, [e, db.ledger, db.collections, db.interest_rates, today]);
}

export function Enforcement() {
  const app = useApp();
  const { db, cases, clients, route, go, today } = app;
  const list = db.enforcements.filter((e) => cases.has(e.case_id));
  const sel = list.find((e) => e.id === route.id) ?? list[0];
  const cover = useCover(sel);
  const [modal, setModal] = useState<null | 'new' | 'edit' | 'seizure' | 'collection'>(null);
  const selCase = sel ? cases.get(sel.case_id) : undefined;
  const edit = sel ? app.canEdit(sel.case_id) : false;

  const pdf = async () => {
    if (!sel || !cover || !selCase) return;
    const cl = clients.get(selCase.client_id);
    const body = `<div class="head"><div><h1>Kapak hesabı</h1><div class="muted">${selCase.court} · ${selCase.esas_no} E.</div></div><div class="muted">Hesap tarihi ${fmt(today)}</div></div>
      <p>Alacaklı: <b>${cl?.name ?? ''}</b><br>Borçlu: <b>${sel.debtor}</b><br>Takip: ${ENF_LABEL[sel.type]} (${sel.form}) · takip tarihi ${fmt(sel.start_date)} · faiz: ${interestName(sel.interest_kind, sel.fixed_rate)}</p>
      <table><thead><tr><th>Kalem</th><th class="r">Tutar</th></tr></thead><tbody>
      ${cover.lines.map((l) => `<tr class="${l.kind === 'total' ? 'total' : ''}"><td>${l.label}</td><td class="r">${tl(l.amount, true)}</td></tr>`).join('')}
      </tbody></table>`;
    await native.printPdf(printDoc('Kapak hesabı', body, 'Faiz, dönemsel oranlar üzerinden basit faiz olarak hesaplanmıştır. Tahsilatlar önce masraf ve faize, sonra asıl alacağa mahsup edilmiştir.'), `kapak_hesabi_${selCase.esas_no.replace('/', '-')}_${today}.pdf`);
    app.backend.logExport(`Kapak hesabı PDF: ${caseLabel(selCase)}`, selCase.id).catch(() => {});
  };

  const seizures = sel ? db.seizures.filter((s) => s.case_id === sel.case_id).sort((a, b) => b.date.localeCompare(a.date)) : [];

  return (
    <>
      <div className="page-head">
        <h1>İcra takibi</h1>
        <button className="btn primary" onClick={() => setModal('new')}>+ Yeni takip</button>
      </div>
      <div className="card mb" style={{ overflow: 'hidden', marginBottom: 28 }}>
        <table className="t">
          <thead><tr><th>Dosya</th><th>Alacaklı / Borçlu</th><th>Takip türü</th><th className="r">Asıl alacak</th><th className="r">Güncel borç</th><th>Aşama</th></tr></thead>
          <tbody>
            {list.map((e) => <EnfRow key={e.id} e={e} selected={e.id === sel?.id} onClick={() => go({ page: 'enforcement', id: e.id })} />)}
          </tbody>
        </table>
        {!list.length && <Empty>İcra takibi yok.</Empty>}
      </div>

      {sel && cover && selCase && (
        <div className="grid-main wide" style={{ gridTemplateColumns: 'minmax(0,1fr) 460px' }}>
          <div className="card" style={{ overflow: 'hidden' }}>
            <div className="card-head">
              <h2 style={{ fontSize: 20, fontWeight: 500 }}>Kapak hesabı · {selCase.esas_no} E. · {fmt(today)}</h2>
              <div className="flex">
                {edit && <button className="btn sm" onClick={() => setModal('edit')}>Düzenle</button>}
                <button className="btn" onClick={pdf}>PDF olarak al</button>
              </div>
            </div>
            <table className="t">
              <thead><tr><th>Kalem</th><th className="r">Tutar</th></tr></thead>
              <tbody>
                {cover.lines.filter((l) => l.kind !== 'total').map((l, i) => (
                  <tr key={i}><td>{l.label}</td><td className={`r ${l.kind === 'credit' ? 'txt-green' : ''}`} style={{ fontWeight: l.kind === 'credit' ? 400 : undefined }}>{tl(l.amount, true)}</td></tr>
                ))}
              </tbody>
              <tfoot><tr><td>Kalan borç</td><td className="r">{tl(cover.remaining, true)}</td></tr></tfoot>
            </table>
            <div className="sub" style={{ padding: '10px 16px' }}>Faiz: {interestName(sel.interest_kind, sel.fixed_rate)} · oranlar Ayarlar › Faiz oranları tablosundan. Masraflar dosyanın masraf kayıtlarından gelir.</div>
          </div>

          <div className="card pad">
            <h2 className="mb">Haciz işlemleri</h2>
            <div className="list">
              {seizures.map((s) => (
                <div key={s.id} className="list-row" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
                  <div className="between"><span className="strong">{s.title}</span>{edit && <button className="btn sm ghost danger" title="Sil" onClick={() => confirm('Haciz kaydı silinsin mi?') && app.remove('seizures', s.id, 'Silindi')}>×</button>}</div>
                  <div className="sub mt-s" style={{ fontSize: 14 }}>{fmt(s.date)}{s.detail ? ` · ${s.detail}` : ''}</div>
                </div>
              ))}
              {seizures.filter((s) => s.sale_deadline).map((s) => (
                <div key={'sd' + s.id} className="alert amber">
                  <div className="strong">Satış talebi süresi · {SEIZURE_LABEL[s.kind]}</div>
                  Haciz tarihinden itibaren 1 yıl (İİK 106) · son gün {fmt(s.sale_deadline)} · hatırlatma kuruldu
                </div>
              ))}
              {!seizures.length && <div className="sub">Haciz kaydı yok.</div>}
              {db.collections.filter((c) => c.case_id === sel.case_id).length > 0 && <h3 className="mt" style={{ marginBottom: 0 }}>Tahsilatlar</h3>}
              {db.collections.filter((c) => c.case_id === sel.case_id).sort((a, b) => b.date.localeCompare(a.date)).map((c) => (
                <div key={c.id} className="list-row" style={{ padding: '10px 16px' }}>
                  <span>{fmt(c.date)} · {c.note || 'Tahsilat'}</span>
                  <span className="flex"><span className="txt-green">{tl(c.amount)}</span>{edit && <button className="btn sm ghost danger" title="Sil" onClick={() => confirm('Tahsilat silinsin mi?') && app.remove('collections', c.id, 'Silindi')}>×</button>}</span>
                </div>
              ))}
              {edit && (
                <div className="row2" style={{ gap: 10 }}>
                  <button className="btn block" onClick={() => setModal('seizure')}>+ Haciz işlemi ekle</button>
                  <button className="btn block" onClick={() => setModal('collection')}>+ Tahsilat ekle</button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {modal === 'new' && <NewEnforcementModal onClose={() => setModal(null)} />}
      {modal === 'edit' && sel && <EditEnforcementModal e={sel} onClose={() => setModal(null)} />}
      {modal === 'seizure' && sel && <SeizureModal caseId={sel.case_id} onClose={() => setModal(null)} />}
      {modal === 'collection' && sel && <CollectionModal caseId={sel.case_id} onClose={() => setModal(null)} />}
    </>
  );
}

function interestName(k: InterestKind, r?: number | null) {
  return k === 'yasal' ? 'yasal faiz' : k === 'ticari_avans' ? 'ticari avans faizi' : k === 'sabit' ? `sözleşmesel %${r}` : 'faiz yok';
}

function EnfRow({ e, selected, onClick }: { e: Enf; selected: boolean; onClick(): void }) {
  const app = useApp();
  const c = app.cases.get(e.case_id)!;
  const cover = useCover(e);
  return (
    <tr className={`click ${selected ? 'sel' : ''}`} onClick={onClick}>
      <td><div className="strong">{c.court.replace('İstanbul', 'İst.')}</div><div className="strong">{c.esas_no} E.</div></td>
      <td>{app.clients.get(c.client_id)?.name}<div className="sub" style={{ fontSize: 14 }}>{e.debtor}</div></td>
      <td>{ENF_LABEL[e.type]} ({e.form})</td>
      <td className="r">{tl(e.principal)}</td>
      <td className="r strong">{tl(e.phase === 'tahsil' || e.phase === 'kapandi' ? 0 : cover?.remaining ?? 0)}</td>
      <td><span className={`pill ${PHASE_TONE[e.phase]}`}>{PHASE_LABEL[e.phase]}</span></td>
    </tr>
  );
}

function EnfFields({ bind }: { bind: (k: string) => any }) {
  return (
    <>
      <div className="row3">
        <Field label="Takip türü"><select {...bind('type')}>{Object.entries(ENF_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <Field label="Örnek"><input {...bind('form')} placeholder="örnek 7" /></Field>
        <Field label="Aşama"><select {...bind('phase')}>{Object.entries(PHASE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
      </div>
      <div className="row3">
        <Field label="Asıl alacak (₺)"><input {...bind('principal')} /></Field>
        <Field label="Takip öncesi işlemiş faiz (₺)"><input {...bind('pre_interest')} /></Field>
        <Field label="Takip tarihi"><input type="date" {...bind('start_date')} /></Field>
      </div>
      <div className="row3">
        <Field label="Takip sonrası faiz"><select {...bind('interest_kind')}><option value="yasal">Yasal faiz</option><option value="ticari_avans">Ticari avans faizi</option><option value="sabit">Sözleşmesel (sabit oran)</option><option value="yok">Faiz yok</option></select></Field>
        <Field label="Sabit oran (%/yıl)"><input {...bind('fixed_rate')} /></Field>
        <Field label="Vekalet ücreti (AAÜT, ₺)"><input {...bind('counsel_fee')} /></Field>
      </div>
    </>
  );
}

function toEnf(v: any): Partial<Enf> {
  return { type: v.type, form: v.form, phase: v.phase, debtor: v.debtor, principal: num(v.principal), pre_interest: num(v.pre_interest), start_date: v.start_date, interest_kind: v.interest_kind, fixed_rate: v.fixed_rate === '' || v.fixed_rate == null ? null : num(v.fixed_rate), counsel_fee: num(v.counsel_fee) };
}

function NewEnforcementModal({ onClose }: { onClose(): void }) {
  const app = useApp();
  const { v, bind } = useForm<any>({ client_id: '', court: '', esas_no: '', debtor: '', type: 'ilamsiz', form: 'örnek 7', phase: 'odeme_emri', principal: '', pre_interest: '0', start_date: app.today, interest_kind: 'yasal', fixed_rate: '', counsel_fee: '0' });
  const save = async () => {
    if (!v.client_id || !v.court || !v.esas_no || !v.debtor) return app.toast('Alacaklı, icra dairesi, esas no ve borçlu gerekli.', true);
    const ok = await app.run(async () => {
      const c = await app.backend.insert('cases', { client_id: v.client_id, case_type: `${ENF_LABEL[v.type as Enf['type']]} icra takibi`, court: v.court, esas_no: v.esas_no.replace(/\s|E\.?$/gi, ''), client_role: 'Alacaklı', opposing_party: v.debtor, value: num(v.principal), stage: 'icra', status: 'acik', responsible_id: app.me.id, current_step: PHASE_LABEL[v.phase as Enf['phase']] });
      await app.backend.insert('enforcements', { case_id: c.id, ...toEnf(v) });
      await app.backend.insert('case_events', { case_id: c.id, date: v.start_date, kind: 'dilekce', title: 'Takip talebi verildi', detail: v.form });
      if (v.phase === 'odeme_emri') {
        const days = v.type === 'kambiyo' ? 5 : 7;
        await app.backend.insert('calendar_events', { case_id: c.id, kind: 'hatirlatma', title: 'Ödeme emri tebliğini kontrol et', date: addDays(v.start_date, 14), done: false, remind_days: 2, assignee_id: app.me.id, calc_detail: `Tebliğden itibaren ${days} gün itiraz süresi` });
      }
      return true;
    }, 'Takip açıldı');
    if (ok) onClose();
  };
  return (
    <Modal title="Yeni icra takibi" onClose={onClose} wide footer={<><button className="btn" onClick={onClose}>Vazgeç</button><button className="btn primary" onClick={save}>Takibi aç</button></>}>
      <div className="row3">
        <Field label="Alacaklı (müvekkil)"><select {...bind('client_id')}><option value="">Seçin…</option>{app.db.clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        <Field label="İcra dairesi"><input {...bind('court')} placeholder="Bursa 9. İcra Dairesi" /></Field>
        <Field label="Esas no"><input {...bind('esas_no')} placeholder="2026/3381" /></Field>
      </div>
      <Field label="Borçlu"><input {...bind('debtor')} /></Field>
      <EnfFields bind={bind} />
    </Modal>
  );
}

function EditEnforcementModal({ e, onClose }: { e: Enf; onClose(): void }) {
  const app = useApp();
  const { v, bind } = useForm<any>({ ...e, fixed_rate: e.fixed_rate ?? '' });
  const save = async () => {
    const ok = await app.run(async () => {
      await app.backend.update('enforcements', e.id, toEnf(v));
      if (v.phase !== e.phase) {
        await app.backend.update('cases', e.case_id, { current_step: PHASE_LABEL[v.phase as Enf['phase']] });
        await app.backend.insert('case_events', { case_id: e.case_id, date: app.today, kind: 'not', title: `Takip aşaması: ${PHASE_LABEL[v.phase as Enf['phase']]}` });
      }
      return true;
    }, 'Kaydedildi');
    if (ok) onClose();
  };
  return (
    <Modal title="Takip bilgileri" onClose={onClose} wide footer={<>
      {app.me.role === 'ortak' && <button className="btn ghost danger" style={{ marginRight: 'auto' }} onClick={() => deleteCase(app, e.case_id, { page: 'enforcement' }).then((ok) => ok && onClose())}>Takibi sil</button>}
      <button className="btn" onClick={onClose}>Vazgeç</button><button className="btn primary" onClick={save}>Kaydet</button></>}>
      <Field label="Borçlu"><input {...bind('debtor')} /></Field>
      <EnfFields bind={bind} />
    </Modal>
  );
}

function SeizureModal({ caseId, onClose }: { caseId: string; onClose(): void }) {
  const app = useApp();
  const { v, bind } = useForm<any>({ kind: 'banka', date: app.today, title: '', detail: '', remind: true });
  const needsSale = ['arac', 'tasinmaz', 'menkul'].includes(v.kind);
  const save = async () => {
    const title = v.title || { banka: 'Banka hesaplarına 89/1 haciz ihbarnamesi', arac: 'Araç kaydına haciz şerhi', tasinmaz: 'Taşınmaz kaydına haciz şerhi', maas: 'Maaş haczi müzekkeresi', menkul: 'Menkul haczi', diger: 'Haciz' }[v.kind as Seizure['kind']];
    const sale = needsSale ? addMonths(v.date, 12) : null;
    const ok = await app.run(async () => {
      await app.backend.insert('seizures', { case_id: caseId, kind: v.kind, date: v.date, title, detail: v.detail || null, sale_deadline: sale });
      await app.backend.insert('case_events', { case_id: caseId, date: v.date, kind: 'diger', title, detail: v.detail || null });
      if (sale && v.remind) await app.backend.insert('calendar_events', { case_id: caseId, kind: 'sure', title: `Satış talebi · ${SEIZURE_LABEL[v.kind as Seizure['kind']]}`, date: sale, done: false, remind_days: 5, assignee_id: app.cases.get(caseId)?.responsible_id, calc_detail: 'Haciz tarihinden itibaren 1 yıl (İİK 106)' });
      return true;
    }, 'Haciz kaydedildi');
    if (ok) onClose();
  };
  return (
    <Modal title="Haciz işlemi" onClose={onClose} footer={<><button className="btn" onClick={onClose}>Vazgeç</button><button className="btn primary" onClick={save}>Kaydet</button></>}>
      <div className="row2">
        <Field label="Tür"><select {...bind('kind')}>{Object.entries(SEIZURE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <Field label="Haciz tarihi"><input type="date" {...bind('date')} /></Field>
      </div>
      <Field label="Başlık"><input {...bind('title')} placeholder="Boş bırakılırsa türe göre" /></Field>
      <Field label="Ayrıntı"><input {...bind('detail')} placeholder="16 ABC 123 · yakalama talebi hazır" /></Field>
      {needsSale && <label className="chk"><input type="checkbox" checked={v.remind} onChange={bind('remind').onChange} /> Satış talebi süresini takvime ekle ({fmt(addMonths(v.date, 12))})</label>}
    </Modal>
  );
}

function CollectionModal({ caseId, onClose }: { caseId: string; onClose(): void }) {
  const app = useApp();
  const { v, bind } = useForm<any>({ date: app.today, amount: '', note: '' });
  const save = async () => {
    const amount = num(v.amount);
    if (amount <= 0) return app.toast('Tutar girin.', true);
    const ok = await app.run(async () => {
      await app.backend.insert('collections', { case_id: caseId, date: v.date, amount, note: v.note || null });
      await app.backend.insert('case_events', { case_id: caseId, date: v.date, kind: 'diger', title: `Tahsilat ${tl(amount)}`, detail: v.note || null });
      return true;
    }, 'Tahsilat kaydedildi');
    if (ok) onClose();
  };
  return (
    <Modal title="Tahsilat" onClose={onClose} footer={<><button className="btn" onClick={onClose}>Vazgeç</button><button className="btn primary" onClick={save}>Kaydet</button></>}>
      <div className="row2"><Field label="Tarih"><input type="date" {...bind('date')} /></Field><Field label="Tutar (₺)"><input {...bind('amount')} autoFocus /></Field></div>
      <Field label="Not"><input {...bind('note')} placeholder="Banka blokesi, borçlu ödemesi…" /></Field>
    </Modal>
  );
}
