import { useApp } from '../store';
import { caseLabel, receivableTotal, shortCourt, upcoming, warnings } from '../lib/derive';
import { dayName, fmtLong } from '../lib/dates';
import { initials, tl } from '../lib/format';
import { DateCell, DaysPill, Empty, SearchIcon } from '../components/ui';
import { useState } from 'react';
import { NewCaseModal } from './Cases';

export function Dashboard({ onSearch }: { onSearch(): void }) {
  const { db, me, today, go, cases, clients, users } = useApp();
  const [newCase, setNewCase] = useState(false);
  const firstName = me.full_name.split(' ')[0];
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Günaydın' : hour < 18 ? 'İyi günler' : 'İyi akşamlar';

  const hearings = upcoming(db, 0, today, ['durusma']);
  const deadlines7 = upcoming(db, 7, today);
  const listDeadlines = upcoming(db, 14, today).slice(0, 8);
  const openCases = db.cases.filter((c) => c.status === 'acik').length;
  const receivable = receivableTotal(db);
  const warns = warnings(db, today);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{greet}, Av. {firstName}</h1>
          <div className="subtitle">{fmtLong(today)} · Bugün {hearings.length} duruşma, 7 gün içinde dolan {deadlines7.length} süre var</div>
        </div>
        <div className="head-actions">
          <div className="search" style={{ width: 440 }} onClick={onSearch}>
            <SearchIcon />
            <input readOnly placeholder="Müvekkil, esas no, dosya ara…  (Ctrl+K)" />
          </div>
          <button className="btn primary" onClick={() => setNewCase(true)}>+ Yeni dosya</button>
        </div>
      </div>

      <div className="stats">
        <button className="stat" onClick={() => go({ page: 'calendar' })}><div className="label">Bugünkü duruşma</div><div className="value">{hearings.length}</div></button>
        <button className="stat rust" onClick={() => go({ page: 'calendar' })}><div className="label">7 gün içinde dolan süre</div><div className="value">{deadlines7.length}</div></button>
        <button className="stat" onClick={() => go({ page: 'cases' })}><div className="label">Açık dosya (bana açık)</div><div className="value">{openCases}</div></button>
        <button className="stat" onClick={() => go({ page: 'reports' })}><div className="label">Tahsil bekleyen</div><div className="value">{tl(receivable)}</div></button>
      </div>

      <div className="grid-main wide">
        <div className="card">
          <div className="card-head">
            <h2>Yaklaşan süreler</h2>
            <button className="link" onClick={() => go({ page: 'calendar' })}>Tümünü gör</button>
          </div>
          {listDeadlines.length ? (
            <table className="t">
              <thead><tr><th>Son gün</th><th>Kalan</th><th>İşlem</th><th>Dosya</th><th>Müvekkil</th><th>Sorumlu</th></tr></thead>
              <tbody>
                {listDeadlines.map((e) => {
                  const c = e.case_id ? cases.get(e.case_id) : undefined;
                  const cl = c ? clients.get(c.client_id) : undefined;
                  const resp = users.get(e.assignee_id ?? c?.responsible_id ?? '');
                  return (
                    <tr key={e.id} className="click" onClick={() => c && go({ page: 'case', id: c.id })}>
                      <td><DateCell date={e.date} sub={dayName(e.date)} /></td>
                      <td><DaysPill date={e.date} today={today} /></td>
                      <td>{e.title}</td>
                      <td>{c ? (c.responsible_id === me.id ? <span className="link">{caseLabel(c)}</span> : caseLabel(c)) : '—'}</td>
                      <td>{cl?.name}</td>
                      <td className="nowrap">{resp ? initials(resp.full_name) : '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : <Empty>Önümüzdeki 14 günde süre yok.</Empty>}
        </div>

        <div className="stack">
          <div className="card pad">
            <h2 className="mb">Bugünkü duruşmalar</h2>
            {hearings.length ? hearings.map((h) => {
              const c = h.case_id ? cases.get(h.case_id) : undefined;
              const resp = users.get(h.assignee_id ?? c?.responsible_id ?? '');
              return (
                <div key={h.id} className="flex" style={{ alignItems: 'flex-start', gap: 28, marginBottom: 14, cursor: 'pointer' }} onClick={() => c && go({ page: 'case', id: c.id })}>
                  <div className="strong" style={{ fontSize: 17, width: 50 }}>{h.time ?? '—'}</div>
                  <div>
                    <div>{c ? `${shortCourt(c.court)} · ${c.esas_no} E.` : h.title}</div>
                    <div className="sub" style={{ fontSize: 14 }}>{resp ? `Av. ${initials(resp.full_name)}` : ''}{h.place ? ` · ${h.place}` : ''}</div>
                  </div>
                </div>
              );
            }) : <div className="sub">Bugün duruşma yok.</div>}
          </div>
          <div className="card pad">
            <h2 className="mb">Uyarılar</h2>
            <div className="list">
              {warns.length ? warns.map((w, i) => (
                <div key={i} className={`alert ${w.tone} clickable`} onClick={() => w.target && go(w.target as any)}>
                  {w.text}{w.kind === 'inbox' && <> <span className="link">Eşleştir</span></>}
                </div>
              )) : <div className="sub">Uyarı yok.</div>}
            </div>
          </div>
        </div>
      </div>
      {newCase && <NewCaseModal onClose={() => setNewCase(false)} />}
    </>
  );
}
