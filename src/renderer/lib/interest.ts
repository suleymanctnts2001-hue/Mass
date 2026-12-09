// İcra kapak hesabı: dönemsel faiz oranlarıyla (yasal / ticari avans / sözleşmesel) basit faiz.
import { addDays, diffDays, fmt, type ISODate } from './dates';

export type InterestKind = 'yasal' | 'ticari_avans' | 'sabit' | 'yok';

export interface InterestRate {
  id?: string;
  kind: 'yasal' | 'ticari_avans';
  start_date: ISODate;
  rate: number; // yıllık %
}

export interface InterestSegment { from: ISODate; to: ISODate; days: number; rate: number; amount: number }

/** [from, to] arası faiz (from hariç, to dahil gün sayısı). */
export function interestBetween(
  principal: number,
  from: ISODate,
  to: ISODate,
  kind: InterestKind,
  rates: InterestRate[],
  fixedRate?: number,
): { total: number; segments: InterestSegment[] } {
  if (kind === 'yok' || principal <= 0 || to <= from) return { total: 0, segments: [] };
  let periods: { start: ISODate; rate: number }[];
  if (kind === 'sabit') periods = [{ start: '1900-01-01', rate: fixedRate ?? 0 }];
  else periods = rates.filter((r) => r.kind === kind).sort((a, b) => a.start_date.localeCompare(b.start_date)).map((r) => ({ start: r.start_date, rate: r.rate }));
  if (!periods.length) return { total: 0, segments: [] };

  const segments: InterestSegment[] = [];
  // Faiz, from'un ertesi gününden to dahil işler.
  let cursor = from;
  while (cursor < to) {
    const day = addDays(cursor, 1);
    const idx = periods.findLastIndex((p) => p.start <= day);
    const rate = idx >= 0 ? periods[idx].rate : 0;
    const nextStart = periods[idx + 1]?.start;
    const segEnd = nextStart && nextStart <= to ? addDays(nextStart, -1) : to;
    const days = diffDays(cursor, segEnd);
    const amount = round2((principal * rate * days) / 36500);
    segments.push({ from: day, to: segEnd, days, rate, amount });
    cursor = segEnd;
  }
  return { total: round2(segments.reduce((s, x) => s + x.amount, 0)), segments };
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export interface CoverInput {
  principal: number;
  pre_interest: number; // takip öncesi işlemiş faiz (talepte yazılan)
  start_date: ISODate; // takip tarihi
  interest_kind: InterestKind;
  fixed_rate?: number | null;
  costs: { label: string; amount: number }[]; // takip gideri, harçlar, haciz yol vs.
  counsel_fee: number;
  collections: { date: ISODate; amount: number }[];
}

export interface CoverLine { label: string; amount: number; kind?: 'credit' | 'total' }

/**
 * Kapak hesabı. Tahsilatlar İİK md. 100 / TBK md. 100 sırasıyla önce masraf ve faize, sonra anaparaya mahsup edilir;
 * tahsilat sonrası takip faizi kalan anapara üzerinden yürür.
 */
export function coverAccount(input: CoverInput, asOf: ISODate, rates: InterestRate[]) {
  const lines: CoverLine[] = [];
  lines.push({ label: 'Asıl alacak', amount: input.principal });
  if (input.pre_interest) lines.push({ label: 'Takip öncesi işlemiş faiz', amount: input.pre_interest });

  // Tahsilatları tarih sırasıyla uygulayıp faizi dönemsel hesapla
  let principal = input.principal;
  let accruedInterest = 0;
  let unpaidOther = input.pre_interest + input.counsel_fee + input.costs.reduce((s, c) => s + c.amount, 0);
  let cursor = input.start_date;
  const cols = [...input.collections].filter((c) => c.date <= asOf).sort((a, b) => a.date.localeCompare(b.date));
  let totalInterest = 0;
  for (const c of cols) {
    const i = interestBetween(principal, cursor, c.date, input.interest_kind, rates, input.fixed_rate ?? undefined).total;
    accruedInterest += i;
    totalInterest += i;
    let pay = c.amount;
    const toOther = Math.min(pay, unpaidOther); unpaidOther -= toOther; pay -= toOther;
    const toInt = Math.min(pay, accruedInterest); accruedInterest -= toInt; pay -= toInt;
    principal = Math.max(0, principal - pay);
    cursor = c.date;
  }
  const tail = interestBetween(principal, cursor, asOf, input.interest_kind, rates, input.fixed_rate ?? undefined).total;
  totalInterest = round2(totalInterest + tail);

  lines.push({ label: `Takip sonrası faiz (${fmt(input.start_date).slice(0, 5)} – ${fmt(asOf)})`, amount: totalInterest });
  for (const c of input.costs) lines.push({ label: c.label, amount: c.amount });
  if (input.counsel_fee) lines.push({ label: 'Vekalet ücreti (AAÜT)', amount: input.counsel_fee });
  const collected = round2(cols.reduce((s, c) => s + c.amount, 0));
  if (collected) lines.push({ label: 'Yapılan tahsilat', amount: -collected, kind: 'credit' });
  const gross = input.principal + input.pre_interest + totalInterest + input.costs.reduce((s, c) => s + c.amount, 0) + input.counsel_fee;
  const remaining = round2(Math.max(0, gross - collected));
  lines.push({ label: 'Kalan borç', amount: remaining, kind: 'total' });
  return { lines, remaining, totalInterest, collected };
}
