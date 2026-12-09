// Dilekçe şablonları: Word (.docx) dosyaları {yer_tutucu} alanlarıyla doldurulur.
import PizZip from 'pizzip';
import Docxtemplater from 'docxtemplater';
import type { Case, Client, Profile } from './types';
import { fmt, todayISO } from './dates';
import { tl } from './format';

export const PLACEHOLDERS: [string, string][] = [
  ['mahkeme', 'Mahkeme adı (büyük harf)'],
  ['esas_no', 'Esas numarası'],
  ['muvekkil', 'Müvekkil adı / unvanı'],
  ['muvekkil_kimlik', 'TCKN veya VKN'],
  ['muvekkil_adres', 'Müvekkil adresi'],
  ['muvekkil_sifat', 'Davacı / Davalı vb.'],
  ['karsi_taraf', 'Karşı taraf'],
  ['karsi_vekil', 'Karşı taraf vekili'],
  ['dava_turu', 'Dava türü'],
  ['dava_degeri', 'Dava değeri'],
  ['avukat', 'Sorumlu avukat'],
  ['tarih', 'Bugünün tarihi'],
];

const BUILTIN: Record<string, string> = {
  cevap: `{mahkeme} SAYIN HAKİMLİĞİNE

DOSYA NO\t: {esas_no} Esas
{muvekkil_sifat}\t: {muvekkil} ({muvekkil_kimlik})
VEKİLİ\t: Av. {avukat}
KARŞI TARAF\t: {karsi_taraf}
KONU\t: Cevaplarımızın sunulmasıdır.

AÇIKLAMALAR
1. 
2. 

HUKUKİ SEBEPLER\t: HMK ve ilgili mevzuat.
DELİLLER\t: 
SONUÇ VE İSTEM\t: Davanın reddine, yargılama giderleri ile vekalet ücretinin davacı tarafa yükletilmesine karar verilmesini saygıyla arz ve talep ederiz. {tarih}

{muvekkil_sifat} Vekili
Av. {avukat}`,
  istinaf: `{mahkeme} SAYIN HAKİMLİĞİNE
Gönderilmek üzere
BÖLGE ADLİYE MAHKEMESİ İLGİLİ HUKUK DAİRESİNE

DOSYA NO\t: {esas_no} Esas
İSTİNAF EDEN ({muvekkil_sifat})\t: {muvekkil}
VEKİLİ\t: Av. {avukat}
KARŞI TARAF\t: {karsi_taraf}
KONU\t: Yerel mahkeme kararına karşı istinaf başvurusudur.

İSTİNAF SEBEPLERİ
1. 

SONUÇ VE İSTEM\t: Kararın kaldırılmasına karar verilmesini saygıyla arz ve talep ederiz. {tarih}

Av. {avukat}`,
  bilirkisi: `{mahkeme} SAYIN HAKİMLİĞİNE

DOSYA NO\t: {esas_no} Esas
{muvekkil_sifat}\t: {muvekkil}
VEKİLİ\t: Av. {avukat}
KONU\t: Bilirkişi raporuna itirazlarımızın sunulmasıdır.

AÇIKLAMALAR
1. 

SONUÇ VE İSTEM\t: Rapora itirazlarımızın kabulü ile ek rapor / yeni bilirkişi heyetinden rapor alınmasına karar verilmesini saygıyla arz ve talep ederiz. {tarih}

Av. {avukat}`,
  ihtarname: `İHTARNAME

KEŞİDECİ\t: {muvekkil} ({muvekkil_kimlik})
VEKİLİ\t: Av. {avukat}
MUHATAP\t: {karsi_taraf}
KONU\t: 

Sayın Muhatap,
1. 

Keşideci Vekili
Av. {avukat}
{tarih}`,
  ucret: `AVUKATLIK ÜCRET SÖZLEŞMESİ

İş sahibi\t: {muvekkil} ({muvekkil_kimlik})
Adres\t: {muvekkil_adres}
Avukat\t: Av. {avukat}
Konu\t: {dava_turu} — {mahkeme} {esas_no}

Madde 1 — 
Madde 2 — 

Tarih: {tarih}

İş Sahibi\t\t\tAvukat`,
};

function esc(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Düz metinden basit bir .docx üretir (yer tutucular korunur). */
export function textToDocx(text: string): Uint8Array {
  const paras = text.split('\n').map((line) => {
    const runs = line.split('\t').map((seg, i) => `${i ? '<w:r><w:tab/></w:r>' : ''}<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="24"/></w:rPr><w:t xml:space="preserve">${esc(seg)}</w:t></w:r>`).join('');
    const center = /^[A-ZÇĞİÖŞÜ{][A-ZÇĞİÖŞÜ {}_]+$/.test(line.trim()) && line.trim().length < 60;
    return `<w:p><w:pPr>${center ? '<w:jc w:val="center"/>' : ''}<w:spacing w:after="120"/><w:tabs><w:tab w:val="left" w:pos="2400"/></w:tabs></w:pPr>${runs}</w:p>`;
  }).join('');
  const zip = new PizZip();
  zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  zip.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paras}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1418" w:right="1418" w:bottom="1418" w:left="1418" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`);
  return zip.generate({ type: 'uint8array' });
}

export function builtinTemplate(key: string): Uint8Array | null {
  const t = BUILTIN[key];
  return t ? textToDocx(t) : null;
}

export function templateData(c: Case, client: Client, responsible?: Profile) {
  return {
    mahkeme: c.court.toLocaleUpperCase('tr-TR'),
    esas_no: c.esas_no,
    muvekkil: client.name,
    muvekkil_kimlik: client.type === 'sirket' ? `VKN ${client.vkn ?? ''}` : `TCKN ${client.tckn ?? ''}`,
    muvekkil_adres: client.address ?? '',
    muvekkil_sifat: c.client_role.toLocaleUpperCase('tr-TR'),
    karsi_taraf: c.opposing_party,
    karsi_vekil: c.opposing_counsel ?? '',
    dava_turu: c.case_type,
    dava_degeri: c.value ? tl(c.value) : '',
    avukat: responsible?.full_name ?? '',
    tarih: fmt(todayISO()),
  };
}

export function fillTemplate(docx: ArrayBuffer | Uint8Array, data: Record<string, string>): Uint8Array {
  const zip = new PizZip(docx as any);
  const doc = new Docxtemplater(zip, { paragraphLoop: true, linebreaks: true, nullGetter: () => '' });
  doc.render(data);
  return doc.getZip().generate({ type: 'uint8array' });
}
