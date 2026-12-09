// Süre hesaplama motoru.
// Kurallar:
//  - Gün olarak belirlenen sürelerde tebliğ günü hesaba katılmaz (HMK 92/1).
//  - Hafta ve ay sürelerinde son gün, başlangıç gününe karşılık gelen gündür; ayda karşılığı yoksa ayın son günü (HMK 92/2).
//  - Adli tatil 20 Temmuz – 31 Ağustos (HMK 102). Son gün adli tatile denk gelirse süre, tatilin bitiminden
//    itibaren HMK'da 1 hafta (HMK 104), İYUK'ta 7 gün (İYUK 61/3), CMK'da 3 gün (CMK 331/4) uzar.
//    İcra daireleri işlemleri ve acele işler adli tatilden etkilenmez.
//  - Son gün hafta sonu veya resmi tatile denk gelirse, izleyen ilk iş günü mesai bitiminde sona erer (HMK 93).
//  - Yarım gün tatil (arife, 28 Ekim) iş günü sayılır; uyarı verilir.

import { addDays, addMonths, dayName, fmt, parse, weekday, type ISODate } from './dates';

export type Regime = 'hmk' | 'iik' | 'cmk' | 'iyuk';
export type Unit = 'gun' | 'hafta' | 'ay';

export interface DeadlineType {
  id: string;
  name: string;
  amount: number;
  unit: Unit;
  law: string; // ör. "HMK 345"
  regime: Regime;
  sort?: number;
}

export interface Holiday {
  id?: string;
  date: ISODate;
  name: string;
  half_day: boolean;
}

export interface DeadlineResult {
  start: ISODate;
  rawEnd: ISODate;
  due: ISODate;
  steps: string[];
  warnings: string[];
}

export const TATIL_UZATMA: Record<Regime, number> = { hmk: 7, iyuk: 7, cmk: 3, iik: 0 };
const REGIME_LAW: Record<Regime, string> = { hmk: 'HMK 104', iyuk: 'İYUK 61', cmk: 'CMK 331', iik: '' };

export function unitLabel(amount: number, unit: Unit): string {
  return `${amount} ${unit === 'gun' ? 'gün' : unit === 'hafta' ? 'hafta' : 'ay'}`;
}

export function adliTatil(year: number): { start: ISODate; end: ISODate } {
  return { start: `${year}-07-20`, end: `${year}-08-31` };
}

export function inAdliTatil(d: ISODate): boolean {
  const { start, end } = adliTatil(parse(d).getUTCFullYear());
  return d >= start && d <= end;
}

export function holidayMap(holidays: Holiday[]): Map<ISODate, Holiday> {
  return new Map(holidays.map((h) => [h.date, h]));
}

export function isWorkday(d: ISODate, hm: Map<ISODate, Holiday>): boolean {
  if (weekday(d) >= 5) return false;
  const h = hm.get(d);
  return !h || h.half_day;
}

export function calculateDeadline(
  type: Pick<DeadlineType, 'amount' | 'unit' | 'regime' | 'name' | 'law'>,
  start: ISODate,
  holidays: Holiday[],
  opts: { acele?: boolean } = {},
): DeadlineResult {
  const hm = holidayMap(holidays);
  const steps: string[] = [];
  const warnings: string[] = [];

  let rawEnd: ISODate;
  if (type.unit === 'gun') rawEnd = addDays(start, type.amount);
  else if (type.unit === 'hafta') rawEnd = addDays(start, type.amount * 7);
  else rawEnd = addMonths(start, type.amount);

  steps.push(`Tebliğ ${fmt(start)} · ${type.name.toLowerCase()} süresi ${unitLabel(type.amount, type.unit)} → ${fmt(rawEnd)}`);

  let due = rawEnd;
  const uzatma = TATIL_UZATMA[type.regime];
  const year = parse(rawEnd).getUTCFullYear();
  const tatil = adliTatil(year);

  if (uzatma > 0 && !opts.acele) {
    if (inAdliTatil(rawEnd)) {
      due = addDays(tatil.end, uzatma);
      steps.push(
        `Adli tatile (20 Temmuz–31 Ağustos) denk geldi → tatilin bitiminden itibaren ${uzatma === 7 ? '1 hafta' : uzatma + ' gün'} uzar (${REGIME_LAW[type.regime]}) → ${fmt(due)}`,
      );
    } else if (start >= tatil.start && start <= tatil.end && rawEnd > tatil.end && rawEnd < addDays(tatil.end, uzatma)) {
      warnings.push(
        'Süre adli tatil içinde başladı ve tatilden hemen sonra bitiyor. Yerleşik uygulamada uzama yalnızca son gün tatile denk gelirse uygulanır; dosya özelinde kontrol edin.',
      );
    }
  } else if (opts.acele && inAdliTatil(rawEnd)) {
    steps.push('Acele iş: adli tatil uzaması uygulanmadı');
  } else if (type.regime === 'iik' && inAdliTatil(rawEnd)) {
    steps.push('İcra dairesi işlemi: adli tatil uzaması uygulanmaz');
  }

  let guard = 0;
  while (!isWorkday(due, hm) && guard++ < 30) {
    const h = hm.get(due);
    const reason = h ? h.name : weekday(due) === 5 ? 'Cumartesi' : 'Pazar';
    const next = addDays(due, 1);
    if (isWorkday(next, hm)) steps.push(`${fmt(due)} ${reason} → ilk iş günü ${fmt(next)} (HMK 93)`);
    due = next;
  }

  const h = hm.get(due);
  if (h?.half_day) warnings.push(`Son gün ${h.name} (yarım gün). Mesai öğlene kadar sürer; işlemi önceki iş gününe yetiştirmeniz önerilir.`);

  return { start, rawEnd, due, steps, warnings };
}

export function describeDue(due: ISODate): string {
  return `${dayName(due)} · mesai bitimine kadar`;
}

/** Varsayılan işlem türleri. Ayarlar ekranından düzenlenebilir. */
export const DEFAULT_DEADLINE_TYPES: DeadlineType[] = [
  { id: 'cevap', name: 'Cevap dilekçesi', amount: 2, unit: 'hafta', law: 'HMK 127', regime: 'hmk', sort: 1 },
  { id: 'cevaba-cevap', name: 'Cevaba cevap (replik)', amount: 2, unit: 'hafta', law: 'HMK 136', regime: 'hmk', sort: 2 },
  { id: 'ikinci-cevap', name: 'İkinci cevap (düplik)', amount: 2, unit: 'hafta', law: 'HMK 136', regime: 'hmk', sort: 3 },
  { id: 'bilirkisi-itiraz', name: 'Bilirkişi raporuna itiraz', amount: 2, unit: 'hafta', law: 'HMK 281', regime: 'hmk', sort: 4 },
  { id: 'istinaf', name: 'İstinaf başvurusu', amount: 2, unit: 'hafta', law: 'HMK 345', regime: 'hmk', sort: 5 },
  { id: 'istinaf-cevap', name: 'İstinafa cevap', amount: 2, unit: 'hafta', law: 'HMK 347', regime: 'hmk', sort: 6 },
  { id: 'temyiz', name: 'Temyiz başvurusu', amount: 1, unit: 'ay', law: 'HMK 361', regime: 'hmk', sort: 7 },
  { id: 'temyiz-cevap', name: 'Temyize cevap', amount: 2, unit: 'hafta', law: 'HMK 364', regime: 'hmk', sort: 8 },
  { id: 'kesin-sure', name: 'Kesin süre (gider avansı vb.)', amount: 2, unit: 'hafta', law: 'HMK 94', regime: 'hmk', sort: 9 },
  { id: 'icra-itiraz', name: 'Ödeme emrine itiraz (ilamsız)', amount: 7, unit: 'gun', law: 'İİK 62', regime: 'iik', sort: 20 },
  { id: 'kambiyo-itiraz', name: 'Kambiyo takibine itiraz', amount: 5, unit: 'gun', law: 'İİK 168', regime: 'iik', sort: 21 },
  { id: 'icra-sikayet', name: 'Şikâyet', amount: 7, unit: 'gun', law: 'İİK 16', regime: 'iik', sort: 22 },
  { id: 'itirazin-iptali', name: 'İtirazın iptali davası', amount: 1, unit: 'ay', law: 'İİK 67 (itirazın tebliğinden)', regime: 'hmk', sort: 23 },
  { id: 'itirazin-kaldirilmasi', name: 'İtirazın kaldırılması', amount: 6, unit: 'ay', law: 'İİK 68', regime: 'iik', sort: 24 },
  { id: 'iyuk-dava', name: 'İdari dava açma', amount: 60, unit: 'gun', law: 'İYUK 7', regime: 'iyuk', sort: 30 },
  { id: 'iyuk-istinaf', name: 'İdari yargı istinaf', amount: 30, unit: 'gun', law: 'İYUK 45', regime: 'iyuk', sort: 31 },
  { id: 'iyuk-temyiz', name: 'İdari yargı temyiz', amount: 30, unit: 'gun', law: 'İYUK 46', regime: 'iyuk', sort: 32 },
  { id: 'cmk-istinaf', name: 'Ceza istinaf', amount: 2, unit: 'hafta', law: 'CMK 273', regime: 'cmk', sort: 40 },
  { id: 'cmk-temyiz', name: 'Ceza temyiz', amount: 2, unit: 'hafta', law: 'CMK 291', regime: 'cmk', sort: 41 },
  { id: 'cmk-itiraz', name: 'Karara itiraz', amount: 7, unit: 'gun', law: 'CMK 268', regime: 'cmk', sort: 42 },
];

/**
 * Resmi tatiller. Sabit tatiller her yıl için otomatik üretilir; dini bayramlar tabloya eklenir.
 * Bayram tarihleri Diyanet takvimine göre her yıl Ayarlar > Tatiller ekranından kontrol edilmelidir.
 */
export function fixedHolidays(year: number): Holiday[] {
  return [
    { date: `${year}-01-01`, name: 'Yılbaşı', half_day: false },
    { date: `${year}-04-23`, name: 'Ulusal Egemenlik ve Çocuk Bayramı', half_day: false },
    { date: `${year}-05-01`, name: 'Emek ve Dayanışma Günü', half_day: false },
    { date: `${year}-05-19`, name: 'Atatürk\'ü Anma, Gençlik ve Spor Bayramı', half_day: false },
    { date: `${year}-07-15`, name: 'Demokrasi ve Millî Birlik Günü', half_day: false },
    { date: `${year}-08-30`, name: 'Zafer Bayramı', half_day: false },
    { date: `${year}-10-28`, name: 'Cumhuriyet Bayramı arifesi', half_day: true },
    { date: `${year}-10-29`, name: 'Cumhuriyet Bayramı', half_day: false },
  ];
}

export const RELIGIOUS_HOLIDAYS: Holiday[] = [
  // 2025
  { date: '2025-03-29', name: 'Ramazan Bayramı arifesi', half_day: true },
  { date: '2025-03-30', name: 'Ramazan Bayramı 1. gün', half_day: false },
  { date: '2025-03-31', name: 'Ramazan Bayramı 2. gün', half_day: false },
  { date: '2025-04-01', name: 'Ramazan Bayramı 3. gün', half_day: false },
  { date: '2025-06-05', name: 'Kurban Bayramı arifesi', half_day: true },
  { date: '2025-06-06', name: 'Kurban Bayramı 1. gün', half_day: false },
  { date: '2025-06-07', name: 'Kurban Bayramı 2. gün', half_day: false },
  { date: '2025-06-08', name: 'Kurban Bayramı 3. gün', half_day: false },
  { date: '2025-06-09', name: 'Kurban Bayramı 4. gün', half_day: false },
  // 2026
  { date: '2026-03-19', name: 'Ramazan Bayramı arifesi', half_day: true },
  { date: '2026-03-20', name: 'Ramazan Bayramı 1. gün', half_day: false },
  { date: '2026-03-21', name: 'Ramazan Bayramı 2. gün', half_day: false },
  { date: '2026-03-22', name: 'Ramazan Bayramı 3. gün', half_day: false },
  { date: '2026-05-26', name: 'Kurban Bayramı arifesi', half_day: true },
  { date: '2026-05-27', name: 'Kurban Bayramı 1. gün', half_day: false },
  { date: '2026-05-28', name: 'Kurban Bayramı 2. gün', half_day: false },
  { date: '2026-05-29', name: 'Kurban Bayramı 3. gün', half_day: false },
  { date: '2026-05-30', name: 'Kurban Bayramı 4. gün', half_day: false },
  // 2027
  { date: '2027-03-08', name: 'Ramazan Bayramı arifesi', half_day: true },
  { date: '2027-03-09', name: 'Ramazan Bayramı 1. gün', half_day: false },
  { date: '2027-03-10', name: 'Ramazan Bayramı 2. gün', half_day: false },
  { date: '2027-03-11', name: 'Ramazan Bayramı 3. gün', half_day: false },
  { date: '2027-05-15', name: 'Kurban Bayramı arifesi', half_day: true },
  { date: '2027-05-16', name: 'Kurban Bayramı 1. gün', half_day: false },
  { date: '2027-05-17', name: 'Kurban Bayramı 2. gün', half_day: false },
  { date: '2027-05-18', name: 'Kurban Bayramı 3. gün', half_day: false },
  { date: '2027-05-19', name: 'Kurban Bayramı 4. gün', half_day: false },
];

export function defaultHolidays(years = [2025, 2026, 2027, 2028]): Holiday[] {
  return [...years.flatMap(fixedHolidays), ...RELIGIOUS_HOLIDAYS].sort((a, b) => a.date.localeCompare(b.date));
}
