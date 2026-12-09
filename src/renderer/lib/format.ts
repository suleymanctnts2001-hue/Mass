const tl0 = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 });
const tl2 = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function tl(n: number | null | undefined, decimals = false): string {
  const v = Number(n ?? 0);
  const s = (decimals ? tl2 : tl0).format(Math.abs(v));
  return `${v < 0 ? '−' : ''}₺${s}`;
}

export function initials(name: string): string {
  // "Ahmet Yılmaz" -> "A. Yılmaz"
  const p = name.trim().split(/\s+/);
  if (p.length < 2) return name;
  return `${p[0][0]}. ${p[p.length - 1]}`;
}

export function trLower(s: string): string {
  return s.toLocaleLowerCase('tr-TR');
}

export function matches(hay: (string | null | undefined)[], q: string): boolean {
  const n = trLower(q.trim());
  if (!n) return true;
  return hay.some((h) => h && trLower(h).includes(n));
}

export function uid(): string {
  return crypto.randomUUID();
}
