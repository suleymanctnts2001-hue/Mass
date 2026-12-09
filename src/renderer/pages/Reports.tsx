import { useMemo, useState } from 'react';
import { useApp } from '../store';
import { addDays, fmt, parse } from '../lib/dates';
import { initials, tl } from '../lib/format';
import { caseLabel, unpaidInvoices, upcoming } from '../lib/derive';
import { STAGES } from '../lib/types';
import { DaysPill, Empty } from '../components/ui';
import { native, printDoc } from '../lib/native';

type Tab = 'deadlines' | 'workload' | 'open' | 'receivables' | 'income';

export function Reports() {
  const app = useApp();
  const { db, today, users, clients, cases } = app;
  const [tab, setTab] = useState<Tab>('deadlines');
  const [range, setRange] = useState(30);
  const [year, setYear] = useState(Number(today.slice(0, 4)));

  const dl = upcoming(db, range, today, ['sure', 'durusma']);
  const staff = db.profiles.filter((p) => p.active && p.role !== 'katip');
  const workload = staff.map((p) => {
    const mine = db.cases.filter((c) => c.responsible_id === p.id && c.status === 'acik');
    const d30 = upcoming(db, 30, today).filter((e) => (e.assignee_id ?? cases.get(e.case_id ?? '')?.responsible_id) === p.id).length;
    const hear = upcoming(db, 30, today, ['durusma']).filter((e) => (e.assignee_id ?? cases.get(e.case_id ?? '')?.responsible_id) === p.id).length;
    return { p, open: mine.length, d30, hear, byStage: STAGES.map((s) => mine.filter((c) => c.stage === s.id).length) };
  });
  const maxOpen = Math.max(1, ...workload.map((w) => w.open));
  const unpaid = unpaidInvoices(db).filter((i) => !i.contingent).sort((a, b) => a.due_date.localeCompare(b.due_date));
  const income = useMemo(() => {
    const ag = new Map(db.fee_agreements.map((a) => [a.id, a]));
    const m = new Map<string, { fee: number; months: number[] }>();
    for (const i of db.invoices) {
      if (!i.paid_on || !i.paid_on.startsWith(String(year))) continue;
      const cid = ag.get(i.agreement_id)?.client_id ?? '';
      const r = m.get(cid) ?? { fee: 0, months: Array(12).fill(0) };
      r.fee += i.amount; r.months[parse(i.paid_on).getUTCMonth()] += i.amount;
      m.set(cid, r);
    }
    for (const cf of db.counsel_fees) {
      if (!cf.awarded_on.startsWith(String(year)) || !cf.collected) continue;
      const cid = cases.get(cf.case_id)?.client_id ?? '';
      const r = m.get(cid) ?? { fee: 0, months: Array(12).fill(0) };
      r.fee += cf.collected; r.months[parse(cf.awarded_on).getUTCMonth()] += cf.collected;
      m.set(cid, r);
    }
    return [...m.entries()].map(([cid, r]) => ({ client: clients.get(cid), ...r })).sort((a, b) => b.fee - a.fee);
  }, [db.invoices, db.fee_agreements, db.counsel_fees, year, clients, cases]);
  const incomeTotal = income.reduce((s, r) => s + r.fee, 0);

  const exportCsv = (name: string, rows: (string | number)[][]) => {
    const csv = '﻿' + rows.map((r) => r.map((x) => `"${String(x).replace(/"/g, '""')}"`).join(';')).join('\n');
    native.saveFile(`${name}_${today}.csv`, new TextEncoder().encode(csv));
    app.backend.logExport(`Rapor CSV: ${name}`).catch(() => {});
  };

  const tabs: [Tab, string][] = [['deadlines', 'Yaklaşan süreler'], ['workload', 'Avukat başına iş yükü'], ['open', 'Açık dosyalar'], ['receivables', 'Tahsil edilmemiş alacaklar'], ['income', 'Müvekkil bazında gelir']];

  return (
    <>
      <div className="page-head"><h1>Raporlar</h1></div>
      <div className="card">
        <div className="tabs">{tabs.map(([k, l]) => <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>

        {tab === 'deadlines' && (
          <>
            <div className="between" style={{ padding: 16 }}>
              <div className="flex">{[7, 30, 90].map((n) => <button key={n} className={`chip ${range === n ? 'active' : ''}`} onClick={() => setRange(n)}>{n} gün</button>)}</div>
              <div className="flex">
                <button className="btn sm" onClick={() => exportCsv('yaklasan_sureler', [['Tarih', 'Saat', 'Tür', 'İşlem', 'Dosya', 'Müvekkil', 'Sorumlu'], ...dl.map((e) => { const c = cases.get(e.case_id ?? ''); return [fmt(e.date), e.time ?? '', e.kind, e.title, c ? caseLabel(c) : '', c ? clients.get(c.client_id)?.name ?? '' : '', users.get(e.assignee_id ?? '')?.full_name ?? '']; })])}>CSV</button>
                <button className="btn sm" onClick={() => native.printPdf(printDoc('Yaklaşan süreler', `<h1>Yaklaşan süreler ve duruşmalar</h1><div class="muted">${fmt(today)} – ${fmt(addDays(today, range))}</div><table><thead><tr><th>Tarih</th><th>İşlem</th><th>Dosya</th><th>Müvekkil</th><th>Sorumlu</th></tr></thead><tbody>${dl.map((e) => { const c = cases.get(e.case_id ?? ''); return `<tr><td>${fmt(e.date)} ${e.time ?? ''}</td><td>${e.title}</td><td>${c ? caseLabel(c) : ''}</td><td>${c ? clients.get(c.client_id)?.name ?? '' : ''}</td><td>${users.get(e.assignee_id ?? '')?.full_name ?? ''}</td></tr>`; }).join('')}</tbody></table>`), `yaklasan_sureler_${today}.pdf`)}>PDF</button>
              </div>
            </div>
            <table className="t">
              <thead><tr><th>Tarih</th><th>Kalan</th><th>İşlem</th><th>Dosya</th><th>Müvekkil</th><th>Sorumlu</th></tr></thead>
              <tbody>{dl.map((e) => { const c = cases.get(e.case_id ?? ''); return (
                <tr key={e.id} className="click" onClick={() => c && app.go({ page: 'case', id: c.id })}>
                  <td className="nowrap">{fmt(e.date)} {e.time}</td><td><DaysPill date={e.date} today={today} /></td>
                  <td>{e.kind === 'durusma' ? 'Duruşma' : e.title}</td><td>{c ? caseLabel(c) : '—'}</td><td>{c ? clients.get(c.client_id)?.name : ''}</td>
                  <td>{initials(users.get(e.assignee_id ?? '')?.full_name ?? '')}</td>
                </tr>); })}</tbody>
            </table>
            {!dl.length && <Empty>Kayıt yok.</Empty>}
          </>
        )}

        {tab === 'workload' && (
          <div style={{ padding: 24 }}>
            <div className="bars">
              {workload.map((w) => (
                <div key={w.p.id} className="bar-row">
                  <span>Av. {w.p.full_name}</span>
                  <div className="bar" title={STAGES.map((s, i) => `${s.label}: ${w.byStage[i]}`).join(' · ')}>
                    {w.byStage.map((n, i) => <div key={i} style={{ width: `${(n / maxOpen) * 100}%`, background: ['#1a2440', '#2c5aa0', '#7c93c4', '#b5532a'][i] }} />)}
                  </div>
                  <span className="strong">{w.open}</span>
                </div>
              ))}
            </div>
            <div className="legend mt" style={{ fontSize: 13 }}>{STAGES.map((s, i) => <span key={s.id}><i style={{ background: ['#1a2440', '#2c5aa0', '#7c93c4', '#b5532a'][i] }} />{s.label}</span>)}</div>
            <table className="t mt">
              <thead><tr><th>Avukat</th><th className="r">Açık dosya (sorumlu)</th><th className="r">30 gün içinde süre</th><th className="r">30 gün içinde duruşma</th></tr></thead>
              <tbody>{workload.map((w) => <tr key={w.p.id}><td>Av. {w.p.full_name}</td><td className="r">{w.open}</td><td className="r">{w.d30}</td><td className="r">{w.hear}</td></tr>)}</tbody>
            </table>
            <div className="fineprint">Yalnızca size açık dosyalar sayılır.</div>
          </div>
        )}

        {tab === 'open' && (
          <>
            <div style={{ padding: 16 }} className="flex">
              {STAGES.map((s) => <span key={s.id} className="pill grey">{s.label}: {db.cases.filter((c) => c.status === 'acik' && c.stage === s.id).length}</span>)}
              <button className="btn sm" style={{ marginLeft: 'auto' }} onClick={() => exportCsv('acik_dosyalar', [['Mahkeme', 'Esas', 'Müvekkil', 'Karşı taraf', 'Tür', 'Aşama', 'Değer', 'Sorumlu'], ...db.cases.filter((c) => c.status === 'acik').map((c) => [c.court, c.esas_no, clients.get(c.client_id)?.name ?? '', c.opposing_party, c.case_type, c.stage, c.value ?? '', users.get(c.responsible_id)?.full_name ?? ''])])}>CSV</button>
            </div>
            <table className="t">
              <thead><tr><th>Dosya</th><th>Müvekkil</th><th>Tür</th><th>Aşama</th><th className="r">Değer</th><th>Sorumlu</th></tr></thead>
              <tbody>{db.cases.filter((c) => c.status === 'acik').map((c) => (
                <tr key={c.id} className="click" onClick={() => app.go({ page: 'case', id: c.id })}><td>{caseLabel(c)}</td><td>{clients.get(c.client_id)?.name}</td><td>{c.case_type}</td><td>{STAGES.find((s) => s.id === c.stage)?.label}</td><td className="r">{c.value ? tl(c.value) : '—'}</td><td>{initials(users.get(c.responsible_id)?.full_name ?? '')}</td></tr>
              ))}</tbody>
              <tfoot><tr><td colSpan={4}>Toplam dava değeri</td><td className="r">{tl(db.cases.filter((c) => c.status === 'acik').reduce((s, c) => s + (c.value ?? 0), 0))}</td><td /></tr></tfoot>
            </table>
          </>
        )}

        {tab === 'receivables' && (
          <>
            <table className="t">
              <thead><tr><th>Vade</th><th>Gecikme</th><th>Müvekkil</th><th>Kalem</th><th className="r">Tutar</th></tr></thead>
              <tbody>{unpaid.map((i) => { const a = db.fee_agreements.find((x) => x.id === i.agreement_id); const late = i.due_date < today; return (
                <tr key={i.id} className="click" onClick={() => app.go({ page: 'finance', id: i.client_id })}>
                  <td>{fmt(i.due_date)}</td><td>{late ? <DaysPill date={i.due_date} today={today} /> : <span className="sub">Vadesi gelmedi</span>}</td>
                  <td>{clients.get(i.client_id)?.name}</td><td>{a?.title}</td><td className="r">{tl(i.amount)}</td>
                </tr>); })}</tbody>
              <tfoot><tr><td colSpan={4}>Toplam (başarı ücretleri hariç)</td><td className="r">{tl(unpaid.reduce((s, i) => s + i.amount, 0))}</td></tr></tfoot>
            </table>
            <div className="fineprint" style={{ padding: '0 16px 16px' }}>Karşı taraf vekalet ücretlerinden tahsil edilmeyen: {tl(db.counsel_fees.reduce((s, f) => s + Math.max(0, f.amount - f.collected), 0))}</div>
          </>
        )}

        {tab === 'income' && (
          <>
            <div style={{ padding: 16 }} className="flex">
              <select className="inp" style={{ width: 120 }} value={year} onChange={(e) => setYear(Number(e.target.value))}>{[0, 1, 2].map((d) => <option key={d}>{Number(today.slice(0, 4)) - d}</option>)}</select>
              <span className="sub">Tahsil edilen ücretler ve karşı taraf vekalet ücretleri (masraf avansları hariç)</span>
            </div>
            <table className="t">
              <thead><tr><th>Müvekkil</th><th className="r">Tahsil edilen</th><th className="r">Pay</th><th>Aylara göre</th></tr></thead>
              <tbody>{income.map((r, idx) => { const max = Math.max(1, ...r.months); return (
                <tr key={idx}><td>{r.client?.name ?? '—'}</td><td className="r">{tl(r.fee)}</td><td className="r">%{incomeTotal ? Math.round((r.fee / incomeTotal) * 100) : 0}</td>
                  <td><div style={{ display: 'flex', gap: 2, alignItems: 'flex-end', height: 22 }}>{r.months.map((m, i) => <div key={i} title={`${i + 1}. ay: ${tl(m)}`} style={{ width: 10, height: `${Math.max(2, (m / max) * 22)}px`, background: m ? '#2c5aa0' : '#e5e3dd', borderRadius: 2 }} />)}</div></td></tr>); })}</tbody>
              <tfoot><tr><td>Toplam</td><td className="r">{tl(incomeTotal)}</td><td /><td /></tr></tfoot>
            </table>
            {!income.length && <Empty>Bu yıl tahsilat kaydı yok.</Empty>}
          </>
        )}
      </div>
    </>
  );
}
