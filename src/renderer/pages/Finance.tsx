import { useMemo, useState } from 'react';
import { useApp } from '../store';
import { addDays, addMonths, fmt, MONTHS, parse } from '../lib/dates';
import { tl } from '../lib/format';
import { caseLabel, clientBalance } from '../lib/derive';
import { EXPENSE_KINDS, LEDGER_LABEL, ledgerKindFromLabel, ledgerLabel, type FeeAgreement, type FeeType, type Invoice } from '../lib/types';
import { Empty, Field, Modal, num, useForm } from '../components/ui';
import { native, printDoc } from '../lib/native';

export function Finance() {
  const app = useApp();
  const { db, route, go } = app;
  const clientsSorted = [...db.clients].sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  const clientId = route.id ?? clientsSorted[0]?.id;
  const client = db.clients.find((c) => c.id === clientId);
  const [modal, setModal] = useState<null | 'avans' | 'masraf' | 'fee' | 'smm' | 'tahsilat'>(null);

  const rows = useMemo(() => {
    let bal = 0;
    return db.ledger.filter((l) => l.client_id === clientId).sort((a, b) => a.date.localeCompare(b.date))
      .map((l) => { bal += l.kind === 'avans' ? l.amount : -l.amount; return { ...l, bal }; });
  }, [db.ledger, clientId]);

  if (!client) return <Empty>Müvekkil yok.</Empty>;
  const received = rows.filter((r) => r.kind === 'avans').reduce((s, r) => s + r.amount, 0);
  const spent = rows.filter((r) => r.kind !== 'avans').reduce((s, r) => s + r.amount, 0);
  const balance = clientBalance(db, client.id);
  const agreements = db.fee_agreements.filter((f) => f.client_id === client.id);
  const invoices = db.invoices.filter((i) => i.client_id === client.id);
  const freeCollections = invoices.filter((i) => !i.agreement_id).sort((a, b) => (b.paid_on ?? b.due_date).localeCompare(a.paid_on ?? a.due_date));
  const receivable = invoices.filter((i) => !i.paid_on && agreements.find((a) => a.id === i.agreement_id)?.type !== 'yuzde').reduce((s, i) => s + i.amount, 0);

  const exportPdf = async () => {
    const body = `<div class="head"><div><h1>Masraf dökümü</h1><div class="muted">${client.name}${client.vkn ? ' · VKN ' + client.vkn : ''}</div></div><div class="muted">MASS Hukuk · ${fmt(app.today)}</div></div>
      <table><thead><tr><th>Tarih</th><th>Dosya</th><th>Açıklama</th><th>Tür</th><th class="r">Tutar</th><th class="r">Bakiye</th></tr></thead><tbody>
      ${rows.map((r) => { const c = r.case_id ? app.cases.get(r.case_id) : undefined; return `<tr><td>${fmt(r.date)}</td><td>${c ? caseLabel(c) : '—'}</td><td>${r.description}</td><td>${ledgerLabel(r.kind)}</td><td class="r">${r.kind === 'avans' ? '+' : '−'}${tl(r.amount)}</td><td class="r">${tl(r.bal)}</td></tr>`; }).join('')}
      <tr class="total"><td colspan="4">Alınan avans ${tl(received)} · Harcanan ${tl(spent)}</td><td class="r"></td><td class="r">${tl(balance)}</td></tr></tbody></table>
      <p class="muted" style="margin-top:18px">Harç ve masraf makbuzlarının asılları dosyada saklanmaktadır. Bakiye ${balance >= 0 ? 'müvekkil lehine' : 'büro lehine'} ${tl(Math.abs(balance))}'dir.</p>`;
    await native.printPdf(printDoc('Masraf dökümü', body, 'Bu döküm MASS Hukuk büro yönetim uygulamasından alınmıştır.'), `masraf_dokumu_${client.name.replace(/\s+/g, '_')}_${app.today}.pdf`);
    app.backend.logExport(`Masraf dökümü PDF: ${client.name}`).catch(() => {});
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Masraf ve tahsilat</h1>
          <div className="subtitle flex">Müvekkil:
            <select className="inp" style={{ width: 280, padding: '4px 8px' }} value={clientId} onChange={(e) => go({ page: 'finance', id: e.target.value })}>
              {clientsSorted.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select> · tüm dosyalar
          </div>
        </div>
        <div className="head-actions">
          <button className="btn" onClick={exportPdf}>Masraf dökümü (PDF)</button>
          <button className="btn" onClick={() => setModal('avans')}>+ Avans al</button>
          <button className="btn primary" onClick={() => setModal('masraf')}>+ Masraf gir</button>
        </div>
      </div>

      <div className="stats">
        <div className="stat"><div className="label">Alınan avans</div><div className="value">{tl(received)}</div></div>
        <div className="stat"><div className="label">Harcanan masraf</div><div className="value">{tl(spent)}</div></div>
        <div className={`stat ${balance >= 0 ? 'green' : 'rust'}`}><div className="label">Avans bakiyesi</div><div className="value">{tl(balance)}</div></div>
        <div className="stat"><div className="label">Ücret alacağı</div><div className="value">{tl(receivable)}</div></div>
      </div>

      <div className="grid-main wide" style={{ gridTemplateColumns: 'minmax(0,1fr) 420px' }}>
        <div className="card" style={{ overflow: 'hidden' }}>
          <div className="card-head"><h2>Avans ve masraf hareketleri</h2></div>
          <table className="t">
            <thead><tr><th>Tarih</th><th>Dosya</th><th>Açıklama</th><th>Tür</th><th className="r">Tutar</th><th className="r">Bakiye</th><th></th></tr></thead>
            <tbody>
              {rows.map((r) => {
                const c = r.case_id ? app.cases.get(r.case_id) : undefined;
                return (
                  <tr key={r.id}>
                    <td>{fmt(r.date)}</td>
                    <td>{c ? `${c.esas_no} E. · ${c.court.includes('İcra') ? 'İcra' : c.court.split(' ').slice(-2, -1)[0]}` : '—'}</td>
                    <td>{r.description}</td>
                    <td className={r.kind === 'avans' ? 'txt-green' : ''}>{ledgerLabel(r.kind)}</td>
                    <td className="r">{r.kind === 'avans' ? '+' : '−'}{tl(r.amount)}</td>
                    <td className="r">{tl(r.bal)}</td>
                    <td className="r">{app.canEdit(r.case_id) && <button className="btn sm ghost danger" title="Sil" onClick={() => confirm('Hareket silinsin mi?') && app.remove('ledger', r.id, 'Silindi')}>×</button>}</td>
                  </tr>
                );
              })}
            </tbody>
            {rows.length > 0 && <tfoot><tr><td colSpan={4}>Toplam</td><td className="r">−{tl(spent)}</td><td className="r">{tl(balance)}</td><td /></tr></tfoot>}
          </table>
          {!rows.length && <Empty>Hareket yok.</Empty>}
        </div>

        <div className="card pad">
          <div className="between mb"><h2>Ücret ve tahsilat</h2><button className="btn sm" onClick={() => setModal('fee')}>+ Sözleşme</button></div>
          <div className="list">
            {agreements.map((a) => <AgreementCard key={a.id} a={a} invoices={invoices.filter((i) => i.agreement_id === a.id)} />)}
            {!agreements.length && <div className="sub">Ücret sözleşmesi kaydı yok.</div>}
          </div>
          {freeCollections.length > 0 && (
            <>
              <h3 className="mt">Diğer tahsilatlar</h3>
              <div className="list">
                {freeCollections.map((i) => (
                  <div key={i.id} className="list-row" style={{ padding: '10px 14px' }}>
                    <span>{i.description || 'Tahsilat'}<div className="sub">{fmt(i.paid_on ?? i.due_date)}{i.receipt_no ? ` · ${i.receipt_no}` : ''}</div></span>
                    <span className="flex">{tl(i.amount)}<button className="btn sm ghost danger" title="Sil" onClick={() => confirm('Tahsilat kaydı silinsin mi?') && app.remove('invoices', i.id, 'Silindi')}>×</button></span>
                  </div>
                ))}
              </div>
            </>
          )}
          <div className="row2 mt" style={{ gap: 12 }}>
            <button className="btn primary" onClick={() => setModal('smm')}>Serbest meslek makbuzu</button>
            <button className="btn" onClick={() => setModal('tahsilat')}>Tahsilat gir</button>
          </div>
        </div>
      </div>

      {(modal === 'avans' || modal === 'masraf') && <LedgerModal clientId={client.id} kind={modal} onClose={() => setModal(null)} />}
      {modal === 'fee' && <FeeModal clientId={client.id} onClose={() => setModal(null)} />}
      {(modal === 'smm' || modal === 'tahsilat') && <PaymentModal clientId={client.id} smm={modal === 'smm'} onClose={() => setModal(null)} />}
    </>
  );
}

function AgreementCard({ a, invoices }: { a: FeeAgreement; invoices: Invoice[] }) {
  const app = useApp();
  const c = a.case_id ? app.cases.get(a.case_id) : undefined;
  const paid = invoices.filter((i) => i.paid_on).length;
  const unpaid = invoices.filter((i) => !i.paid_on).sort((x, y) => x.due_date.localeCompare(y.due_date));
  const thisMonth = app.today.slice(0, 7);
  const monthInv = invoices.find((i) => i.due_date.startsWith(thisMonth));

  const makeMonthly = () => app.insert('invoices', { agreement_id: a.id, client_id: a.client_id, due_date: `${thisMonth}-15`, amount: a.amount, paid_on: null, note: 'Fatura kesildi' }, `${MONTHS[parse(app.today).getUTCMonth()]} faturası oluşturuldu`);

  return (
    <div className="list-row" style={{ flexDirection: 'column', alignItems: 'stretch', padding: '16px 20px' }}>
      <div className="between"><span className="strong">{c ? `${c.esas_no} E. · ` : ''}{a.title}</span><span className="flex">{tl(a.amount)}{a.type === 'aylik' ? ' / ay' : ''}
        <button className="btn sm ghost danger" title="Sözleşmeyi sil" style={{ padding: '0 4px' }} onClick={() => confirm(`"${a.title}" ve bağlı tüm taksit/fatura kayıtları silinsin mi?`) && app.remove('fee_agreements', a.id, 'Sözleşme silindi')}>×</button></span></div>
      {a.type === 'aylik' && (
        <div className="sub mt-s" style={{ fontSize: 14 }}>
          {monthInv ? `${MONTHS[parse(app.today).getUTCMonth()]} faturası kesildi · ${monthInv.paid_on ? 'ödendi ' + fmt(monthInv.paid_on) : `ödeme bekleniyor (vade ${fmt(monthInv.due_date).slice(0, 5)})`}` : <button className="link" onClick={makeMonthly}>{MONTHS[parse(app.today).getUTCMonth()]} faturasını oluştur</button>}
          {unpaid.length > 1 && <span className="txt-rust"> · {unpaid.length} ödenmemiş ay</span>}
        </div>
      )}
      {a.type === 'yuzde' && <div className="sub mt-s" style={{ fontSize: 14 }}>%{a.percent} · {a.notes ?? 'Dava sonunda tahsil edilir'} · karşı taraf vekalet ücreti ayrı izlenir</div>}
      {a.type === 'sabit' && <div className="sub mt-s" style={{ fontSize: 14 }}>{unpaid.length ? `Ödenmedi · vade ${fmt(unpaid[0].due_date)}` : 'Ödendi'}</div>}
      {a.type === 'taksitli' && (
        <>
          <div className="between mt-s" style={{ fontSize: 14 }}><span className="sub">Taksit</span><span>{paid} / {invoices.length} ödendi</span></div>
          <div className="progress"><div style={{ width: `${(paid / Math.max(1, invoices.length)) * 100}%` }} /></div>
          <div className="sub" style={{ fontSize: 14 }}>Kalan {tl(unpaid.reduce((s, i) => s + i.amount, 0))}{unpaid[0] ? ` · sonraki taksit ${fmt(unpaid[0].due_date)}` : ''}</div>
        </>
      )}
    </div>
  );
}

export function ExpenseKindInput({ value, onChange }: { value: string; onChange(v: string): void }) {
  const app = useApp();
  const used = [...new Set(app.db.ledger.map((l) => l.kind).filter((k) => !(k in LEDGER_LABEL)))];
  const opts = [...EXPENSE_KINDS.map((k) => LEDGER_LABEL[k]), ...used];
  return (
    <>
      <input list="expense-kinds" value={value} onChange={(e) => onChange(e.target.value)} placeholder="Harç, Bilirkişi… ya da kendiniz yazın" />
      <datalist id="expense-kinds">{opts.map((o) => <option key={o} value={o} />)}</datalist>
    </>
  );
}

function LedgerModal({ clientId, kind, onClose }: { clientId: string; kind: 'avans' | 'masraf'; onClose(): void }) {
  const app = useApp();
  const cases = app.db.cases.filter((c) => c.client_id === clientId && app.canEdit(c.id));
  const { v, bind, setV } = useForm<any>({ date: app.today, amount: '', description: kind === 'avans' ? 'Avans (havale)' : '', kindText: kind === 'avans' ? 'avans' : 'Harç', case_id: kind === 'masraf' ? cases[0]?.id ?? '' : '' });
  const save = async () => {
    const amount = num(v.amount);
    if (amount <= 0) return app.toast('Tutar girin.', true);
    const k = kind === 'avans' ? v.kindText : ledgerKindFromLabel(v.kindText || 'Diğer');
    if (!k) return app.toast('Tür girin.', true);
    const desc = v.description || ledgerLabel(k);
    const ok = await app.run(async () => {
      await app.backend.insert('ledger', { client_id: clientId, case_id: v.case_id || null, date: v.date, kind: k, description: desc, amount });
      if (v.case_id && kind === 'masraf') await app.backend.insert('case_events', { case_id: v.case_id, date: v.date, kind: 'masraf', title: `Masraf · ${desc.toLocaleLowerCase('tr')} ${tl(amount)}`, detail: 'avanstan düşüldü' });
      return true;
    }, kind === 'avans' ? 'Avans kaydedildi' : 'Masraf kaydedildi');
    if (ok) onClose();
  };
  return (
    <Modal title={kind === 'avans' ? 'Avans al' : 'Masraf gir'} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Vazgeç</button><button className="btn primary" onClick={save}>Kaydet</button></>}>
      <div className="row2">
        <Field label="Tarih"><input type="date" {...bind('date')} /></Field>
        <Field label="Tutar (₺)"><input {...bind('amount')} inputMode="decimal" autoFocus /></Field>
      </div>
      {kind === 'masraf' && <div className="row2">
        <Field label="Tür (listeden seçin ya da yazın)"><ExpenseKindInput value={v.kindText} onChange={(x) => setV((s: any) => ({ ...s, kindText: x }))} /></Field>
        <Field label="Dosya"><select {...bind('case_id')}><option value="">Genel (dosyasız)</option>{cases.map((c) => <option key={c.id} value={c.id}>{caseLabel(c)}</option>)}</select></Field>
      </div>}
      {kind === 'avans' && <Field label="Tür"><select {...bind('kindText')}><option value="avans">Avans girişi</option><option value="iade">Müvekkile iade</option></select></Field>}
      <Field label="Açıklama"><input {...bind('description')} /></Field>
    </Modal>
  );
}

function FeeModal({ clientId, onClose }: { clientId: string; onClose(): void }) {
  const app = useApp();
  const cases = app.db.cases.filter((c) => c.client_id === clientId);
  const { v, bind } = useForm<any>({ type: 'aylik', title: '', amount: '', percent: '10', installments: '4', start_date: app.today, case_id: '', notes: '' });
  const save = async () => {
    const amount = num(v.amount);
    const type = v.type as FeeType;
    const title = v.title || { aylik: 'Aylık sabit danışmanlık', yuzde: `%${v.percent} başarı ücreti`, taksitli: 'Taksitli ücret', sabit: 'Dava ücreti' }[type];
    const ok = await app.run(async () => {
      const a = await app.backend.insert('fee_agreements', { client_id: clientId, case_id: v.case_id || null, type, title, amount, percent: type === 'yuzde' ? num(v.percent) : null, installments: type === 'taksitli' ? Number(v.installments) : null, start_date: v.start_date, notes: v.notes || null });
      if (type === 'taksitli') {
        const n = Math.max(1, Number(v.installments));
        const each = Math.round((amount / n) * 100) / 100;
        for (let i = 0; i < n; i++) await app.backend.insert('invoices', { agreement_id: a.id, client_id: clientId, due_date: addMonths(v.start_date, i), amount: i === n - 1 ? Math.round((amount - each * (n - 1)) * 100) / 100 : each, paid_on: null });
      } else if (type === 'sabit') await app.backend.insert('invoices', { agreement_id: a.id, client_id: clientId, due_date: v.start_date, amount, paid_on: null });
      else if (type === 'yuzde') await app.backend.insert('invoices', { agreement_id: a.id, client_id: clientId, due_date: addDays(v.start_date, 365), amount, paid_on: null, note: 'Karar sonrası (tahmini)' });
      else await app.backend.insert('invoices', { agreement_id: a.id, client_id: clientId, due_date: `${app.today.slice(0, 7)}-15`, amount, paid_on: null });
      return true;
    }, 'Ücret sözleşmesi kaydedildi');
    if (ok) onClose();
  };
  return (
    <Modal title="Ücret sözleşmesi" onClose={onClose} footer={<><button className="btn" onClick={onClose}>Vazgeç</button><button className="btn primary" onClick={save}>Kaydet</button></>}>
      <div className="row2">
        <Field label="Tür"><select {...bind('type')}><option value="aylik">Aylık sabit</option><option value="yuzde">Yüzdelik (başarı ücreti)</option><option value="taksitli">Taksitli</option><option value="sabit">Sabit (tek sefer)</option></select></Field>
        <Field label="Dosya"><select {...bind('case_id')}><option value="">Genel</option>{cases.map((c) => <option key={c.id} value={c.id}>{caseLabel(c)}</option>)}</select></Field>
      </div>
      <Field label="Başlık"><input {...bind('title')} placeholder="Boş bırakılırsa türe göre" /></Field>
      <div className="row3">
        <Field label={v.type === 'aylik' ? 'Aylık tutar' : v.type === 'yuzde' ? 'Tahmini ücret (₺)' : 'Toplam tutar'}><input {...bind('amount')} /></Field>
        {v.type === 'yuzde' && <Field label="Yüzde"><input {...bind('percent')} /></Field>}
        {v.type === 'taksitli' && <Field label="Taksit sayısı"><input type="number" min={1} {...bind('installments')} /></Field>}
        <Field label={v.type === 'taksitli' ? 'İlk taksit' : 'Başlangıç'}><input type="date" {...bind('start_date')} /></Field>
      </div>
      <Field label="Not"><input {...bind('notes')} /></Field>
      <div className="notice">Taksitli sözleşmede taksitler aylık olarak otomatik oluşturulur. Avukatlık Kanunu 163 uyarınca sözleşmenin yazılı olması gerekir; şablonlardan “Avukatlık ücret sözleşmesi” ile Word çıktısı alabilirsiniz.</div>
    </Modal>
  );
}

function PaymentModal({ clientId, smm, onClose }: { clientId: string; smm: boolean; onClose(): void }) {
  const app = useApp();
  const client = app.clients.get(clientId)!;
  const ags = app.db.fee_agreements.filter((a) => a.client_id === clientId);
  const open = app.db.invoices.filter((i) => !i.paid_on && i.client_id === clientId && i.agreement_id).sort((a, b) => a.due_date.localeCompare(b.due_date));
  const usedLabels = [...new Set(app.db.invoices.filter((i) => !i.agreement_id && i.description).map((i) => i.description!))];
  const { v, bind } = useForm<any>({ invoice_id: open[0]?.id ?? '__free', paid_on: app.today, receipt_no: '', withholding: client.type === 'sirket', description: '', amount: '' });
  const free = v.invoice_id === '__free';
  const inv = open.find((i) => i.id === v.invoice_id);
  // Brüt ücret üzerinden: KDV %20, şirket müvekkilde %20 gelir vergisi stopajı
  const gross = free ? num(v.amount) : inv?.amount ?? 0;
  const kdv = Math.round(gross * 0.2 * 100) / 100;
  const stopaj = v.withholding ? Math.round(gross * 0.2 * 100) / 100 : 0;
  const save = async () => {
    if (smm && !v.receipt_no) return app.toast('Makbuz numarasını girin.', true);
    const okMsg = smm ? 'Makbuz kaydedildi' : 'Tahsilat kaydedildi';
    if (free) {
      if (!v.description.trim()) return app.toast('Kalemi yazın.', true);
      if (gross <= 0) return app.toast('Tutar girin.', true);
      const r = await app.insert('invoices', { agreement_id: null, client_id: clientId, description: v.description.trim(), amount: gross, due_date: v.paid_on, paid_on: v.paid_on, receipt_no: v.receipt_no || null }, okMsg);
      if (r) onClose();
      return;
    }
    if (!inv) return app.toast('Kalem seçin.', true);
    await app.update('invoices', inv.id, { paid_on: v.paid_on, receipt_no: v.receipt_no || null }, okMsg);
    onClose();
  };
  return (
    <Modal title={smm ? 'Serbest meslek makbuzu' : 'Tahsilat gir'} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Vazgeç</button><button className="btn primary" onClick={save}>Kaydet</button></>}>
      <Field label="Kalem">
        <select {...bind('invoice_id')}>
          {open.map((i) => { const a = ags.find((x) => x.id === i.agreement_id); return <option key={i.id} value={i.id}>{a?.title ?? i.description} · {fmt(i.due_date)} · {tl(i.amount)}</option>; })}
          <option value="__free">✎ Kendim yazacağım…</option>
        </select>
      </Field>
      {free && (
        <div className="row2">
          <Field label="Kalem adı"><input list="free-labels" {...bind('description')} placeholder="Danışmanlık, ihtarname ücreti…" autoFocus /><datalist id="free-labels">{usedLabels.map((l) => <option key={l} value={l} />)}</datalist></Field>
          <Field label="Tutar (₺)"><input {...bind('amount')} inputMode="decimal" /></Field>
        </div>
      )}
      <div className="row2">
        <Field label="Tahsilat tarihi"><input type="date" {...bind('paid_on')} /></Field>
        <Field label={smm ? 'e-SMM numarası' : 'Makbuz no (varsa)'}><input {...bind('receipt_no')} placeholder="GİB e-SMM belge no" /></Field>
      </div>
      {smm && (
        <>
          <label className="chk"><input type="checkbox" checked={v.withholding} onChange={bind('withholding').onChange} /> Müvekkil stopaj (tevkifat) yapıyor</label>
          <table className="t" style={{ border: '1px solid var(--line)', borderRadius: 8 }}>
            <tbody>
              <tr><td>Brüt ücret</td><td className="r">{tl(gross, true)}</td></tr>
              <tr><td>KDV (%20)</td><td className="r">{tl(kdv, true)}</td></tr>
              {v.withholding && <tr><td>Gelir vergisi stopajı (%20)</td><td className="r">−{tl(stopaj, true)}</td></tr>}
              <tr><td className="strong">Tahsil edilecek</td><td className="r strong">{tl(gross + kdv - stopaj, true)}</td></tr>
            </tbody>
          </table>
          <div className="fineprint">Makbuz GİB e-SMM portalında düzenlenir; burada numarası ve tahsilat kaydı tutulur. Oranları mali müşavirinizle teyit edin.</div>
        </>
      )}
    </Modal>
  );
}
