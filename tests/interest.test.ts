import { describe, expect, it } from 'vitest';
import { coverAccount, interestBetween } from '../src/renderer/lib/interest';
import { parseUyapText, suggestCase } from '../src/renderer/lib/uyap';

const rates = [
  { kind: 'yasal' as const, start_date: '2006-01-01', rate: 9 },
  { kind: 'yasal' as const, start_date: '2024-06-01', rate: 24 },
];

describe('faiz', () => {
  it('tek dönem', () => {
    expect(interestBetween(100000, '2025-01-01', '2026-01-01', 'yasal', rates).total).toBe(24000);
  });
  it('oran değişimini dönemlere böler', () => {
    const r = interestBetween(100000, '2024-05-01', '2024-07-01', 'yasal', rates);
    expect(r.segments.length).toBe(2);
    expect(r.segments[0].days).toBe(30); // 2–31 Mayıs (%9)
    expect(r.segments[1].days).toBe(31); // 1 Haziran – 1 Temmuz (%24)
    expect(r.total).toBeCloseTo((100000 * 9 * 30) / 36500 + (100000 * 24 * 31) / 36500, 1);
  });
  it('sabit oran', () => {
    expect(interestBetween(250000, '2026-11-19', '2026-12-09', 'sabit', [], 46.8).total).toBe(6410.96);
  });
});

describe('kapak hesabı', () => {
  it('tahsilat önce masraf ve faize, sonra anaparaya mahsup edilir', () => {
    const r = coverAccount({
      principal: 100000, pre_interest: 0, start_date: '2026-01-01', interest_kind: 'sabit', fixed_rate: 36.5,
      costs: [{ label: 'Harç', amount: 1000 }], counsel_fee: 0, collections: [{ date: '2026-01-11', amount: 2000 }],
    }, '2026-01-21', []);
    // 10 gün faiz = 1000; tahsilat 2000 → 1000 masraf + 1000 faiz; anapara 100000 kalır; sonraki 10 gün 1000 faiz
    expect(r.totalInterest).toBe(2000);
    expect(r.remaining).toBe(100000 + 2000 + 1000 - 2000);
  });
});

describe('UYAP okuma', () => {
  it('mahkeme ve esas no', () => {
    const p = parseUyapText('T.C.\nGEMLİK 1. ASLİYE HUKUK MAHKEMESİ\nESAS NO : 2026/77 Esas\nKARAR NO: 2026/12');
    expect(p.esas).toBe('2026/77');
    expect(p.court).toBe('Gemlik 1. Asliye Hukuk Mahkemesi');
    const s = suggestCase(p, [{ id: 'x', esas_no: '2026/77', court: 'Gemlik 1. Asliye Hukuk Mahkemesi' } as any, { id: 'y', esas_no: '2026/77', court: 'Bursa 3. İş Mahkemesi' } as any]);
    expect(s).toEqual({ caseId: 'x', exact: true });
  });
  it('etiketsiz esas no', () => {
    expect(parseUyapText('Dosya 2025/988 E. sayılı').esas).toBe('2025/988');
  });
});
