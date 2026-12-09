import { useEffect, useState, type ReactNode } from 'react';
import { diffDays, fmt, todayISO } from '../lib/dates';

export function Modal(props: { title: string; onClose(): void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && props.onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [props]);
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && props.onClose()}>
      <div className={`modal ${props.wide ? 'wide' : ''}`} role="dialog" aria-label={props.title}>
        <div className="modal-head">
          <h2>{props.title}</h2>
          <button className="x" onClick={props.onClose} aria-label="Kapat">×</button>
        </div>
        <div className="modal-body">{props.children}</div>
        {props.footer && <div className="modal-foot">{props.footer}</div>}
      </div>
    </div>
  );
}

/** Basit form durumu yardımcısı */
export function useForm<T extends Record<string, any>>(init: T) {
  const [v, setV] = useState<T>(init);
  const bind = (k: keyof T) => ({
    value: v[k] ?? '',
    onChange: (e: any) => setV((s) => ({ ...s, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })),
  });
  return { v, setV, bind };
}

export function Field(props: { label: string; children: ReactNode }) {
  return <label className="f">{props.label}{props.children}</label>;
}

export function DaysPill({ date, today = todayISO() }: { date: string; today?: string }) {
  const d = diffDays(today, date);
  const tone = d < 0 ? 'rust' : d <= 3 ? 'rust' : d <= 7 ? 'amber' : 'blue';
  const txt = d < 0 ? `${-d} gün geçti` : d === 0 ? 'Bugün' : `${d} gün`;
  return <span className={`pill ${tone}`}>{txt}</span>;
}

export function DateCell({ date, sub }: { date: string; sub?: string }) {
  return (
    <div>
      <div className="strong">{fmt(date)}</div>
      {sub && <div className="sub" style={{ fontSize: 14 }}>{sub}</div>}
    </div>
  );
}

export function SearchIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
  );
}

export function UploadIcon() {
  return (
    <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#2c5aa0" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 15V4" /><path d="m7 9 5-5 5 5" /><path d="M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4" /></svg>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function num(s: any): number {
  if (typeof s === 'number') return s;
  const t = String(s ?? '').replace(/[₺\s]/g, '');
  // "1.240.000,50" veya "1240000.50"
  const n = t.includes(',') ? Number(t.replace(/\./g, '').replace(',', '.')) : Number(t.replace(/\.(?=\d{3}(\D|$))/g, ''));
  return Number.isFinite(n) ? n : 0;
}
