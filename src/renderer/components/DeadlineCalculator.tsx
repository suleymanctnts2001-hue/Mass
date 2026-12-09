import { useMemo, useState } from 'react';
import { useApp } from '../store';
import { calculateDeadline, describeDue, unitLabel } from '../lib/deadlines';
import { addDays, fmt } from '../lib/dates';
import { caseLabel } from '../lib/derive';

/** Süre hesaplayıcı: tebliğ tarihi + işlem türü → son gün. Sonuç tek tıkla dosyaya süre olarak eklenir. */
export function DeadlineCalculator({ fixedCaseId, onAdded }: { fixedCaseId?: string; onAdded?(): void }) {
  const app = useApp();
  const { db, today } = app;
  const types = useMemo(() => [...db.deadline_types].sort((a, b) => (a.sort ?? 100) - (b.sort ?? 100)), [db.deadline_types]);
  const [typeId, setTypeId] = useState(types.find((t) => t.id === 'istinaf')?.id ?? types[0]?.id);
  const [start, setStart] = useState(today);
  const [acele, setAcele] = useState(false);
  const [caseId, setCaseId] = useState(fixedCaseId ?? '');
  const [remind, setRemind] = useState(3);
  const type = types.find((t) => t.id === typeId);
  const editable = db.cases.filter((c) => app.canEdit(c.id) && c.status === 'acik');

  const res = useMemo(() => (type && start ? calculateDeadline(type, start, db.holidays, { acele }) : null), [type, start, acele, db.holidays]);

  const add = async () => {
    if (!res || !type) return;
    if (!caseId) return app.toast('Önce dosya seçin.', true);
    const c = app.cases.get(caseId)!;
    const detail = [...res.steps, ...res.warnings.map((w) => 'Uyarı: ' + w)].join('\n');
    const ok = await app.run(async () => {
      await app.backend.insert('calendar_events', {
        case_id: caseId, kind: 'sure', title: type.name, date: res.due, done: false, remind_days: remind,
        assignee_id: c.responsible_id, calc_detail: detail,
      });
      await app.backend.insert('case_events', {
        case_id: caseId, date: start, kind: 'tebligat', title: `Tebligat · ${type.name.toLowerCase()}`,
        detail: `süre otomatik hesaplandı (${unitLabel(type.amount, type.unit)}, ${type.law}) · son gün ${fmt(res.due)}`,
      });
      return true;
    }, `Süre eklendi: ${fmt(res.due)} · ${remind} gün önce hatırlatılacak`);
    if (ok) onAdded?.();
  };

  return (
    <div>
      <label className="f">İşlem
        <select value={typeId} onChange={(e) => setTypeId(e.target.value)}>
          {types.map((t) => <option key={t.id} value={t.id}>{t.name} · {unitLabel(t.amount, t.unit)} ({t.law})</option>)}
        </select>
      </label>
      <label className="f">Tebliğ tarihi<input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></label>
      <label className="chk"><input type="checkbox" checked={acele} onChange={(e) => setAcele(e.target.checked)} /> Acele iş (adli tatilde de işler)</label>

      {res && (
        <>
          <div className="calc-result">
            <div className="lbl">SON GÜN</div>
            <div className="big">{fmt(res.due)}</div>
            <div className="sm">{describeDue(res.due)}</div>
          </div>
          <ul className="steps">{res.steps.map((s, i) => <li key={i}>{s}</li>)}</ul>
          {res.warnings.map((w, i) => <div key={i} className="alert amber mb">{w}</div>)}
          {!fixedCaseId && (
            <label className="f">Dosya
              <select value={caseId} onChange={(e) => setCaseId(e.target.value)}>
                <option value="">Dosya seçin…</option>
                {editable.map((c) => <option key={c.id} value={c.id}>{caseLabel(c)} · {app.clients.get(c.client_id)?.name}</option>)}
              </select>
            </label>
          )}
          <div className="flex mb">
            <span className="sub">Hatırlatma:</span>
            {[3, 4, 5].map((n) => (
              <button key={n} className={`chip ${remind === n ? 'active' : ''}`} style={{ padding: '4px 12px' }} onClick={() => setRemind(n)}>{n} gün önce</button>
            ))}
          </div>
          <button className="btn rust block" onClick={add} disabled={!caseId}>Dosyaya süre olarak ekle · {remind} gün önce hatırlat</button>
          {res.due < today && <div className="alert red mt">Hesaplanan son gün geçmişte ({fmt(res.due)}).</div>}
          {res.due >= today && res.due <= addDays(today, 3) && <div className="alert red mt">Dikkat: son güne 3 günden az kaldı.</div>}
        </>
      )}
      <div className="fineprint">Hesap öneridir; resmi ve dini bayram tablosu her yıl güncellenir (Ayarlar › Tatiller). Son kontrol sorumlu avukattadır.</div>
    </div>
  );
}
