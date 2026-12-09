// Ekranlar arasında paylaşılan hesaplar.
import { addDays, diffDays, todayISO, type ISODate } from './dates';
import type { DB } from './demoData';
import type { CalEvent, Case, Client, Invoice, LedgerEntry, PowerOfAttorney } from './types';

export const LOW_BALANCE = 2000; // ₺ — avans bakiyesi bunun altına düşünce uyarı

export function ledgerSign(e: LedgerEntry): number {
  return e.kind === 'avans' ? 1 : -1;
}

export function clientBalance(db: DB, clientId: string): number {
  return db.ledger.filter((l) => l.client_id === clientId).reduce((s, l) => s + ledgerSign(l) * l.amount, 0);
}

export function caseBalanceSpent(db: DB, caseId: string): number {
  return db.ledger.filter((l) => l.case_id === caseId && l.kind !== 'avans').reduce((s, l) => s + l.amount, 0);
}

export function poaStatus(p: PowerOfAttorney | undefined, today = todayISO()): { kind: 'none' | 'suresiz' | 'ok' | 'soon' | 'expired'; days?: number } {
  if (!p) return { kind: 'none' };
  if (!p.expires_on) return { kind: 'suresiz' };
  const d = diffDays(today, p.expires_on);
  if (d < 0) return { kind: 'expired', days: d };
  if (d <= 30) return { kind: 'soon', days: d };
  return { kind: 'ok', days: d };
}

export function latestPoa(db: DB, clientId: string): PowerOfAttorney | undefined {
  return db.powers_of_attorney.filter((p) => p.client_id === clientId).sort((a, b) => b.date.localeCompare(a.date))[0];
}

/** Ücret alacağı: başarı ücreti (yüzdelik) hariç, ödenmemiş taksit/fatura toplamı */
export function unpaidInvoices(db: DB, clientId?: string): (Invoice & { client_id: string; contingent: boolean })[] {
  const ag = new Map(db.fee_agreements.map((a) => [a.id, a]));
  return db.invoices
    .filter((i) => !i.paid_on)
    .map((i) => ({ ...i, client_id: ag.get(i.agreement_id)?.client_id ?? '', contingent: ag.get(i.agreement_id)?.type === 'yuzde' }))
    .filter((i) => !clientId || i.client_id === clientId);
}

export function receivableTotal(db: DB, clientId?: string): number {
  return unpaidInvoices(db, clientId).filter((i) => !i.contingent).reduce((s, i) => s + i.amount, 0);
}

export function upcoming(db: DB, days: number, today = todayISO(), kinds: CalEvent['kind'][] = ['sure']): CalEvent[] {
  const end = addDays(today, days);
  return db.calendar_events
    .filter((e) => kinds.includes(e.kind) && !e.done && e.date >= today && e.date <= end)
    .sort((a, b) => (a.date + (a.time ?? '')).localeCompare(b.date + (b.time ?? '')));
}

export function overdue(db: DB, today = todayISO()): CalEvent[] {
  return db.calendar_events.filter((e) => e.kind === 'sure' && !e.done && e.date < today);
}

export function shortCourt(court: string): string {
  return court
    .replace(/^İstanbul /, 'İst. ')
    .replace(' Mahkemesi', ' Mah.')
    .replace('Asliye Ticaret Mah.', 'Asliye Ticaret')
    .replace('Asliye Hukuk Mah.', 'Asliye Hukuk')
    .replace(' Hukuk Dairesi', ' HD');
}

export function caseLabel(c: Case): string {
  return `${shortCourt(c.court)} ${c.esas_no} E.`;
}

export interface Warning { kind: 'poa' | 'inbox' | 'balance' | 'overdue' | 'invoice'; tone: 'amber' | 'blue' | 'grey' | 'red'; text: string; target?: { page: string; id?: string } }

export function warnings(db: DB, today = todayISO()): Warning[] {
  const out: Warning[] = [];
  for (const e of overdue(db, today)) {
    const c = db.cases.find((x) => x.id === e.case_id);
    out.push({ kind: 'overdue', tone: 'red', text: `Süresi geçmiş ve tamamlanmamış: ${e.title}${c ? ' · ' + caseLabel(c) : ''}. Yapıldıysa işaretleyin.`, target: c ? { page: 'case', id: c.id } : { page: 'calendar' } });
  }
  for (const cl of db.clients) {
    const st = poaStatus(latestPoa(db, cl.id), today);
    const hasOpen = db.cases.some((c) => c.client_id === cl.id && c.status === 'acik');
    if (st.kind === 'soon') out.push({ kind: 'poa', tone: 'amber', text: `${cl.name} vekaletnamesinin süresi ${st.days} gün sonra doluyor.`, target: { page: 'clients', id: cl.id } });
    if (st.kind === 'expired' && hasOpen) out.push({ kind: 'poa', tone: 'red', text: `${cl.name} vekaletnamesinin süresi doldu; açık dosyası var.`, target: { page: 'clients', id: cl.id } });
  }
  if (db.inbox_documents.length)
    out.push({ kind: 'inbox', tone: 'blue', text: `${db.inbox_documents.length} UYAP evrakı dosyayla eşleşmeyi bekliyor.`, target: { page: 'documents' } });
  for (const cl of db.clients) {
    const hasLedger = db.ledger.some((l) => l.client_id === cl.id);
    const b = clientBalance(db, cl.id);
    const hasOpen = db.cases.some((c) => c.client_id === cl.id && c.status === 'acik');
    if (hasLedger && hasOpen && b > 0 && b < LOW_BALANCE) out.push({ kind: 'balance', tone: 'grey', text: `${cl.name} dosyasında avans bakiyesi ₺${b.toLocaleString('tr-TR')}'ye düştü.`, target: { page: 'finance', id: cl.id } });
    if (hasLedger && hasOpen && b < 0) out.push({ kind: 'balance', tone: 'red', text: `${cl.name} avans bakiyesi eksiye düştü (₺${b.toLocaleString('tr-TR')}).`, target: { page: 'finance', id: cl.id } });
  }
  const late = unpaidInvoices(db).filter((i) => !i.contingent && i.due_date < addDays(today, -30));
  if (late.length) out.push({ kind: 'invoice', tone: 'grey', text: `${late.length} ücret alacağının vadesi 30 günü geçti.`, target: { page: 'reports' } });
  return out;
}

export function clientOf(db: DB, c: Case): Client | undefined {
  return db.clients.find((k) => k.id === c.client_id);
}

export function daysLeft(d: ISODate, today = todayISO()): number {
  return diffDays(today, d);
}
