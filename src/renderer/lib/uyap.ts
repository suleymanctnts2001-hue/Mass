// UYAP evrakından (PDF / UDF) mahkeme ve esas numarasını okur, dosya eşleştirmesi önerir.
import JSZip from 'jszip';
import type { Case } from './types';
import { trLower } from './format';

export async function extractText(fileName: string, data: ArrayBuffer): Promise<string> {
  const ext = fileName.toLowerCase().split('.').pop();
  if (ext === 'udf') return extractUdf(data);
  if (ext === 'pdf') return extractPdf(data);
  return '';
}

/** UDF: UYAP Doküman Formatı — içinde content.xml bulunan bir zip arşivi. */
async function extractUdf(data: ArrayBuffer): Promise<string> {
  try {
    const zip = await JSZip.loadAsync(data);
    const f = zip.file('content.xml') ?? Object.values(zip.files).find((x) => x.name.endsWith('.xml'));
    if (!f) return '';
    const xml = await f.async('string');
    const cdata = xml.match(/<content>\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*<\/content>/);
    return cdata ? cdata[1] : xml.replace(/<[^>]+>/g, ' ');
  } catch {
    return '';
  }
}

async function extractPdf(data: ArrayBuffer): Promise<string> {
  const pdfjs = await import('pdfjs-dist');
  const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(data.slice(0)) }).promise;
  const parts: string[] = [];
  for (let i = 1; i <= Math.min(doc.numPages, 3); i++) {
    const page = await doc.getPage(i);
    const tc = await page.getTextContent();
    let line = '';
    let lastY: number | null = null;
    for (const it of tc.items as any[]) {
      const y = it.transform?.[5];
      if (lastY !== null && Math.abs(y - lastY) > 2) { parts.push(line); line = ''; }
      line += it.str;
      lastY = y;
    }
    parts.push(line);
  }
  return parts.join('\n');
}

export interface ParsedDoc { court: string | null; esas: string | null }

const COURT_RE = /([A-ZÇĞİÖŞÜa-zçğıöşü0-9.\s]{3,80}?(?:MAHKEMES[İI]|İCRA DA[İI]RES[İI]|ICRA DAIRESI|HUKUK DA[İI]RES[İI]|CEZA DA[İI]RES[İI]|HAK[İI]ML[İI]Ğ[İI]))/;

export function parseUyapText(text: string): ParsedDoc {
  const t = text.replace(/\r/g, '');
  let esas: string | null = null;
  const labeled = t.match(/(?:ESAS|DOSYA)\s*(?:NO|NUMARASI)?\s*[:：]?\s*(\d{4})\s*\/\s*(\d{1,7})/i);
  if (labeled) esas = `${labeled[1]}/${labeled[2]}`;
  else {
    const loose = t.match(/\b(20\d{2}|19\d{2})\s*\/\s*(\d{1,7})\s*(?:E\.|Esas|E\b)/i);
    if (loose) esas = `${loose[1]}/${loose[2]}`;
  }
  let court: string | null = null;
  const head = t.split('\n').slice(0, 40).join('\n').toLocaleUpperCase('tr-TR');
  const m = head.match(COURT_RE);
  if (m) court = titleCaseTR(m[1].replace(/^\s*T\.\s*C\.\s*/, '').replace(/\s+/g, ' ').trim());
  return { court, esas };
}

export function titleCaseTR(s: string): string {
  // Metin Türkçe büyük harf içermiyorsa (ASCII "I" ile yazılmışsa) "ı"ya çevirmemek için düz küçültme kullan
  const lower = /[İĞŞÇÖÜ]/.test(s) ? s.toLocaleLowerCase('tr-TR') : s.toLowerCase();
  return lower
    .split(' ')
    .map((w) => (w ? w[0].toLocaleUpperCase('tr-TR') + w.slice(1) : w))
    .join(' ');
}

function tokens(s: string): Set<string> {
  return new Set(trLower(s).replace(/[.,]/g, ' ').split(/\s+/).filter((w) => w && !['mahkemesi', 'dairesi', 't.c.'].includes(w)));
}

/** Esas no birebir eşleşen dosyalar içinden mahkeme adı en çok benzeyeni seçer. */
export function suggestCase(p: ParsedDoc, cases: Case[]): { caseId: string | null; exact: boolean } {
  if (!p.esas) return { caseId: null, exact: false };
  const cands = cases.filter((c) => c.esas_no.replace(/\s/g, '') === p.esas);
  if (!cands.length) return { caseId: null, exact: false };
  if (cands.length === 1 && !p.court) return { caseId: cands[0].id, exact: false };
  const pt = tokens(p.court ?? '');
  let best = cands[0];
  let bestScore = -1;
  for (const c of cands) {
    const ct = tokens(c.court.replace(/^İst\./, 'İstanbul'));
    const score = [...pt].filter((w) => ct.has(w)).length / Math.max(1, pt.size);
    if (score > bestScore) { best = c; bestScore = score; }
  }
  return { caseId: best.id, exact: bestScore >= 0.6 };
}
