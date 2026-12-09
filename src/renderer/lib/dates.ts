// Tarih yardımcıları. Tüm tarihler 'YYYY-MM-DD' (yerel takvim günü) olarak saklanır,
// saat dilimi kaymasını önlemek için hesaplar UTC üzerinden yapılır.

export type ISODate = string;

export function parse(d: ISODate): Date {
  const [y, m, day] = d.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, day));
}

export function iso(d: Date): ISODate {
  return d.toISOString().slice(0, 10);
}

export function todayISO(): ISODate {
  const n = new Date();
  return iso(new Date(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate())));
}

export function addDays(d: ISODate, n: number): ISODate {
  const x = parse(d);
  x.setUTCDate(x.getUTCDate() + n);
  return iso(x);
}

/** Ay ekler; hedef ayda karşılık gelen gün yoksa ayın son günü alınır (HMK 92/2). */
export function addMonths(d: ISODate, n: number): ISODate {
  const x = parse(d);
  const day = x.getUTCDate();
  const target = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + n, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, last));
  return iso(target);
}

export function diffDays(a: ISODate, b: ISODate): number {
  return Math.round((parse(b).getTime() - parse(a).getTime()) / 86400000);
}

export function weekday(d: ISODate): number {
  // 0 = Pazartesi ... 6 = Pazar
  return (parse(d).getUTCDay() + 6) % 7;
}

export const DAY_NAMES = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar'];
export const DAY_SHORT = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
export const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];

export function fmt(d?: ISODate | null): string {
  if (!d) return '—';
  const [y, m, day] = d.slice(0, 10).split('-');
  return `${day}.${m}.${y}`;
}

export function fmtLong(d: ISODate): string {
  const x = parse(d);
  return `${x.getUTCDate()} ${MONTHS[x.getUTCMonth()]} ${x.getUTCFullYear()}, ${DAY_NAMES[weekday(d)]}`;
}

export function dayName(d: ISODate): string {
  return DAY_NAMES[weekday(d)];
}

/** 'GG.AA.YYYY' -> ISO, geçersizse null */
export function parseTR(s: string): ISODate | null {
  const m = s.trim().match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})$/);
  if (!m) return null;
  const d = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return iso(parse(d)) === d ? d : null;
}
