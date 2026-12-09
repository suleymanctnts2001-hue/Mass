import { describe, expect, it } from 'vitest';
import { calculateDeadline, DEFAULT_DEADLINE_TYPES, defaultHolidays } from '../src/renderer/lib/deadlines';
import { addMonths, weekday } from '../src/renderer/lib/dates';

const H = defaultHolidays();
const T = (id: string) => DEFAULT_DEADLINE_TYPES.find((t) => t.id === id)!;
const due = (id: string, start: string, acele = false) => calculateDeadline(T(id), start, H, { acele }).due;

describe('süre hesaplama', () => {
  it('istinaf: son gün adli tatilde → tatil bitiminden itibaren 1 hafta (HMK 104)', () => {
    const r = calculateDeadline(T('istinaf'), '2026-07-10', H);
    expect(r.rawEnd).toBe('2026-07-24');
    expect(r.due).toBe('2026-09-07');
    expect(weekday(r.due)).toBe(0); // Pazartesi
  });
  it('acele işte adli tatil uzaması uygulanmaz', () => {
    expect(due('istinaf', '2026-07-10', true)).toBe('2026-07-24');
  });
  it('adli tatil uzaması hafta sonuna denk gelirse ilk iş günü', () => {
    expect(due('istinaf', '2025-07-15')).toBe('2025-09-08'); // 7 Eylül 2025 Pazar
  });
  it('tatil öncesi başlayıp tatilde biten ay süresi de uzar', () => {
    expect(due('temyiz', '2026-07-01')).toBe('2026-09-07');
  });
  it('adli tatili aşarak biten süre uzamaz', () => {
    expect(due('temyiz', '2026-08-10')).toBe('2026-09-10');
  });
  it('cevap süresi 2 hafta', () => {
    expect(due('cevap', '2026-11-27')).toBe('2026-12-11');
  });
  it('gün sürelerinde ilk gün sayılmaz; cumartesiye düşen son gün pazartesiye kayar', () => {
    expect(due('icra-itiraz', '2026-12-04')).toBe('2026-12-11');
    expect(due('icra-itiraz', '2026-12-05')).toBe('2026-12-14');
  });
  it('resmi tatile düşen son gün ertesi iş gününe kayar', () => {
    expect(due('icra-itiraz', '2026-10-22')).toBe('2026-10-30');
  });
  it('arife (yarım gün) iş günü sayılır ama uyarı verilir', () => {
    const r = calculateDeadline(T('icra-itiraz'), '2026-10-21', H);
    expect(r.due).toBe('2026-10-28');
    expect(r.warnings.length).toBe(1);
  });
  it('bayram + hafta sonu zinciri', () => {
    expect(due('cevap', '2026-05-13')).toBe('2026-06-01');
  });
  it('ay sürelerinde karşılık gelen gün yoksa ayın son günü', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(due('temyiz', '2026-01-31')).toBe('2026-03-02'); // 28 Şubat Cumartesi
  });
  it('icra dairesi süreleri adli tatilden etkilenmez', () => {
    expect(due('icra-itiraz', '2026-07-25')).toBe('2026-08-03');
  });
  it('CMK: adli tatilde biten süre 3 gün uzar', () => {
    expect(due('cmk-istinaf', '2026-08-10')).toBe('2026-09-03');
  });
  it('İYUK: adli tatilde biten süre 7 gün uzar', () => {
    expect(due('iyuk-istinaf', '2026-07-01')).toBe('2026-09-07');
  });
});
