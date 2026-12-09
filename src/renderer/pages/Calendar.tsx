import { useMemo, useState } from 'react';
import { useApp } from '../store';
import { DeadlineCalculator } from '../components/DeadlineCalculator';
import { addDays, DAY_SHORT, fmt, fmtLong, iso, MONTHS, weekday } from '../lib/dates';
import { caseLabel } from '../lib/derive';
import { inAdliTatil } from '../lib/deadlines';
import { Field, Modal, useForm } from '../components/ui';
import { initials } from '../lib/format';
import { calKindClass, calKindFromLabel, calKindLabel, CAL_KIND_LABEL, type CalEvent } from '../lib/types';

function shortWho(app: ReturnType<typeof useApp>, e: CalEvent) {
  const c = e.case_id ? app.cases.get(e.case_id) : undefined;
  if (e.kind === 'durusma') {
    const court = c ? c.court.replace(/^\S+ (\d+\. )?/, '').replace(' Mahkemesi', ' Mah.').replace('Hukuk Mah.', 'Huk.') : e.title;
    return `${e.time ?? ''} ${court}`.trim();
  }
  if (!(e.kind in CAL_KIND_LABEL)) return `${e.time ? e.time + ' ' : ''}${e.kind}: ${e.title}`;
  const cl = c ? app.clients.get(c.client_id) : undefined;
  let who = '';
  if (cl) {
    const w = cl.name.split(' ');
    who = cl.type === 'sirket' ? `${w[0]}${w[1] && !/^(A\.Ş\.|Ltd\.)/.test(w[1]) ? ' ' + w[1].slice(0, 3) + '.' : ''}` : w[w.length - 1];
  }
  return `${e.title.split(' ')[0]}${who ? ' · ' + who : ''}`;
}

export function CalendarPage() {
  const app = useApp();
  const { db, today, me } = app;
  const [month, setMonth] = useState(today.slice(0, 7));
  const [mine, setMine] = useState(false);
  const [day, setDay] = useState<string | null>(null);

  const first = `${month}-01`;
  const startCell = addDays(first, -weekday(first));
  const cells = Array.from({ length: 42 }, (_, i) => addDays(startCell, i));
  const lastRowNeeded = cells.findLastIndex((d) => d.startsWith(month));
  const shown = cells.slice(0, Math.ceil((lastRowNeeded + 1) / 7) * 7);
  const holidays = useMemo(() => new Map(db.holidays.map((h) => [h.date, h])), [db.holidays]);

  const events = useMemo(() => db.calendar_events.filter((e) => {
    if (!mine) return true;
    if (e.assignee_id === me.id) return true;
    const c = e.case_id ? app.cases.get(e.case_id) : undefined;
    return c?.responsible_id === me.id || (!e.case_id && e.created_by === me.id);
  }), [db.calendar_events, mine, me.id, app.cases]);

  const byDay = useMemo(() => {
    const m = new Map<string, CalEvent[]>();
    for (const e of events) { const a = m.get(e.date) ?? []; a.push(e); m.set(e.date, a); }
    for (const a of m.values()) a.sort((x, y) => (x.time ?? '99').localeCompare(y.time ?? '99'));
    return m;
  }, [events]);

  const shift = (n: number) => {
    const [y, m] = month.split('-').map(Number);
    setMonth(iso(new Date(Date.UTC(y, m - 1 + n, 1))).slice(0, 7));
  };
  const [y, m] = month.split('-').map(Number);

  return (
    <>
      <div className="page-head">
        <h1>Takvim ve süreler</h1>
        <div className="head-actions">
          <div className="legend">
            <span><i style={{ background: 'var(--rust)' }} />Süre sonu</span>
            <span><i style={{ background: 'var(--blue)' }} />Duruşma</span>
            <span><i style={{ background: '#d9a43a' }} />Hatırlatma</span>
            <span><i style={{ background: '#8a6bbd' }} />Diğer</span>
          </div>
          <button className={`btn ${mine ? 'primary' : ''}`} onClick={() => setMine(!mine)}>Sadece benim dosyalarım</button>
        </div>
      </div>
      <div className="grid-main wide" style={{ gridTemplateColumns: 'minmax(0,1fr) 420px' }}>
        <div className="card">
          <div className="card-head">
            <h2 style={{ fontSize: 20, fontWeight: 500 }}>{MONTHS[m - 1]} {y}</h2>
            <div className="flex">
              <button className="btn" onClick={() => shift(-1)} aria-label="Önceki ay">‹</button>
              <button className="btn" onClick={() => setMonth(today.slice(0, 7))}>Bugün</button>
              <button className="btn" onClick={() => shift(1)} aria-label="Sonraki ay">›</button>
            </div>
          </div>
          <div className="cal">
            <div className="cal-grid">
              {DAY_SHORT.map((d) => <div key={d} className="cal-dow">{d}</div>)}
              {shown.map((d) => {
                const inMonth = d.startsWith(month);
                if (!inMonth) return <div key={d} className="cal-cell out" />;
                const h = holidays.get(d);
                const evs = byDay.get(d) ?? [];
                const cls = ['cal-cell', weekday(d) >= 5 ? 'weekend' : '', h && !h.half_day ? 'holiday' : ''].join(' ');
                return (
                  <div key={d} className={cls} onClick={() => setDay(d)} title={inAdliTatil(d) ? 'Adli tatil' : undefined}>
                    <div className="between">
                      <span className={`dnum ${d === today ? 'today' : ''}`}>{Number(d.slice(8))}</span>
                      {inAdliTatil(d) && <span className="hname">AT</span>}
                    </div>
                    {h && <div className="hname">{h.name}</div>}
                    {evs.slice(0, 3).map((e) => (
                      <div key={e.id} className={`ev ${calKindClass(e.kind)} ${e.done ? 'done' : ''}`}>{shortWho(app, e)}</div>
                    ))}
                    {evs.length > 3 && <div className="sub" style={{ fontSize: 11 }}>+{evs.length - 3} daha</div>}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
        <div className="card pad">
          <h2 style={{ fontSize: 22, marginBottom: 14 }}>Süre hesapla</h2>
          <DeadlineCalculator />
        </div>
      </div>
      {day && <DayModal date={day} events={byDay.get(day) ?? []} onClose={() => setDay(null)} />}
    </>
  );
}

function DayModal({ date, events, onClose }: { date: string; events: CalEvent[]; onClose(): void }) {
  const app = useApp();
  const [adding, setAdding] = useState(false);
  const { v, bind } = useForm<any>({ kindText: 'Hatırlatma', title: '', time: '', place: '', case_id: '', remind_days: 3 });
  const usedKinds = [...new Set(app.db.calendar_events.map((e) => e.kind).filter((k) => !(k in CAL_KIND_LABEL)))];
  const kind = calKindFromLabel(v.kindText || 'Hatırlatma');
  const h = app.db.holidays.find((x) => x.date === date);
  const editable = app.db.cases.filter((c) => app.canEdit(c.id) && c.status === 'acik');

  const save = async () => {
    if (!v.title && kind !== 'durusma') return app.toast('Başlık girin.', true);
    if (!kind) return app.toast('Tür girin.', true);
    const c = v.case_id ? app.cases.get(v.case_id) : undefined;
    await app.insert('calendar_events', {
      kind, title: v.title || 'Duruşma', date, time: v.time || null, place: v.place || null, case_id: v.case_id || null,
      done: false, remind_days: Number(v.remind_days), assignee_id: c?.responsible_id ?? app.me.id,
    }, 'Takvime eklendi');
    setAdding(false);
  };

  return (
    <Modal title={fmtLong(date)} onClose={onClose}>
      {h && <div className="alert amber mb">{h.name}{h.half_day ? ' (yarım gün)' : ''}</div>}
      {inAdliTatil(date) && <div className="alert grey mb">Adli tatil (20 Temmuz – 31 Ağustos)</div>}
      <div className="list">
        {events.map((e) => {
          const c = e.case_id ? app.cases.get(e.case_id) : undefined;
          return (
            <div key={e.id} className="list-row" style={{ opacity: e.done ? 0.5 : 1 }}>
              <div style={{ cursor: c ? 'pointer' : 'default' }} onClick={() => { if (c) { app.go({ page: 'case', id: c.id }); onClose(); } }}>
                <div className="strong">{e.time ? e.time + ' · ' : ''}{e.title} <span className={`ev ${calKindClass(e.kind)}`} style={{ display: 'inline-block', padding: '1px 6px' }}>{calKindLabel(e.kind)}</span></div>
                <div className="sub">{c ? `${caseLabel(c)} · ${app.clients.get(c.client_id)?.name}` : 'Genel'}{e.place ? ` · ${e.place}` : ''} · {initials(app.users.get(e.assignee_id ?? '')?.full_name ?? '')}</div>
              </div>
              {app.canEdit(e.case_id) && <span className="flex">
                <button className="btn sm" onClick={() => app.update('calendar_events', e.id, { done: !e.done })}>{e.done ? 'Geri al' : 'Yapıldı'}</button>
                <button className="btn sm ghost danger" title="Sil" onClick={() => confirm('Takvim kaydı silinsin mi?') && app.remove('calendar_events', e.id, 'Silindi')}>×</button>
              </span>}
            </div>
          );
        })}
        {!events.length && <div className="sub">Bu gün için kayıt yok.</div>}
      </div>
      {adding ? (
        <div className="mt">
          <div className="row2">
            <Field label="Tür (seçin ya da yazın)"><input list="cal-kinds" {...bind('kindText')} placeholder="Keşif, toplantı, müvekkil görüşmesi…" /><datalist id="cal-kinds">{[...Object.values(CAL_KIND_LABEL), ...usedKinds].map((k) => <option key={k} value={k} />)}</datalist></Field>
            <Field label="Saat"><input type="time" {...bind('time')} /></Field>
          </div>
          <Field label="Başlık"><input {...bind('title')} autoFocus /></Field>
          <div className="row2">
            <Field label="Dosya (isteğe bağlı)"><select {...bind('case_id')}><option value="">—</option>{editable.map((c) => <option key={c.id} value={c.id}>{caseLabel(c)}</option>)}</select></Field>
            <Field label="Kaç gün önce hatırlat"><input type="number" min={0} max={30} {...bind('remind_days')} /></Field>
          </div>
          {kind === 'durusma' && <Field label="Salon / e-Duruşma"><input {...bind('place')} /></Field>}
          <div className="flex"><button className="btn primary" onClick={save}>Ekle</button><button className="btn" onClick={() => setAdding(false)}>Vazgeç</button></div>
        </div>
      ) : (
        <div className="flex mt mb"><button className="btn" onClick={() => setAdding(true)}>+ Bu güne ekle</button><span className="sub">{fmt(date)}</span></div>
      )}
    </Modal>
  );
}
