// Demo verisi: Supabase yapılandırılmadığında uygulama bu kurgusal verilerle açılır.
// Tarihler bugüne göre göreli üretilir, böylece ana sayfa her gün anlamlı görünür.
import { addDays, todayISO } from './dates';
import { DEFAULT_DEADLINE_TYPES, defaultHolidays } from './deadlines';
import type { Tables, TableName } from './types';

export type DB = { [K in TableName]: Tables[K][] };

export const DEMO_PASSWORD = 'demo1234';

export function buildDemoDB(): DB {
  const T = todayISO();
  const r = (n: number) => addDays(T, n);
  const U = { ahmet: 'u-ahmet', selin: 'u-selin', elif: 'u-elif', mert: 'u-mert', ayse: 'u-ayse' };

  const profiles: DB['profiles'] = [
    { id: U.ahmet, username: 'ahmet', full_name: 'Ahmet Yılmaz', role: 'ortak', is_admin: true, active: true },
    { id: U.selin, username: 'selin', full_name: 'Selin Arslan', role: 'ortak', is_admin: false, active: true },
    { id: U.elif, username: 'elif', full_name: 'Elif Çelik', role: 'avukat', is_admin: false, active: true },
    { id: U.mert, username: 'mert', full_name: 'Mert Şahin', role: 'avukat', is_admin: false, active: true },
    { id: U.ayse, username: 'ayse', full_name: 'Ayşe Kaya', role: 'katip', is_admin: false, active: true },
  ];

  const clients: DB['clients'] = [
    { id: 'k-demir', type: 'sirket', name: 'Demir Lojistik A.Ş.', vkn: '1234567890', tax_office: 'Nilüfer V.D.', city: 'Bursa', phone: '0224 000 00 00', email: 'hukuk@demirlojistik.example', contact_person: 'Hakan Demir', contact_title: 'Genel Müdür', address: 'Nilüfer / Bursa' },
    { id: 'k-kaya', type: 'kisi', name: 'Mehmet Kaya', tckn: '10000000146', city: 'Bursa', phone: '0532 000 00 01' },
    { id: 'k-ozturk', type: 'sirket', name: 'Öztürk Depo Ltd. Şti.', vkn: '2345678901', tax_office: 'Gemlik V.D.', city: 'Gemlik', phone: '0224 000 00 02', contact_person: 'Ali Öztürk', contact_title: 'Müdür' },
    { id: 'k-aydin', type: 'kisi', name: 'Zeynep Aydın', tckn: '10000000214', city: 'İstanbul', phone: '0533 000 00 03' },
    { id: 'k-kara', type: 'sirket', name: 'Kara İnşaat A.Ş.', vkn: '9876543210', tax_office: 'Kozyatağı V.D.', city: 'İstanbul', phone: '0216 000 00 04', contact_person: 'Burak Kara', contact_title: 'Yönetim Kurulu Üyesi' },
    { id: 'k-sen', type: 'kisi', name: 'Elif ve Murat Şen', tckn: '10000000382', city: 'Mudanya', phone: '0535 000 00 05' },
  ];

  const powers_of_attorney: DB['powers_of_attorney'] = [
    { id: 'v1', client_id: 'k-demir', notary: 'Bursa 5. Noterliği', date: '2021-12-29', journal_no: '12345', scope: 'Genel dava + icra, ahzu kabz yetkili', expires_on: r(20) },
    { id: 'v2', client_id: 'k-kaya', notary: 'Bursa 2. Noterliği', date: '2025-02-11', journal_no: '2201', scope: 'Genel dava vekaletnamesi', expires_on: null },
    { id: 'v3', client_id: 'k-ozturk', notary: 'Gemlik 1. Noterliği', date: '2023-03-14', journal_no: '881', scope: 'Genel dava + icra', expires_on: '2028-03-14' },
    { id: 'v4', client_id: 'k-aydin', notary: 'Kadıköy 4. Noterliği', date: '2026-01-20', journal_no: '415', scope: 'Genel dava vekaletnamesi', expires_on: null },
    { id: 'v5', client_id: 'k-kara', notary: 'Ataşehir 1. Noterliği', date: '2022-07-01', journal_no: '7781', scope: 'Genel dava + icra, ahzu kabz, sulh, feragat', expires_on: '2027-07-01' },
    { id: 'v6', client_id: 'k-sen', notary: 'Mudanya Noterliği', date: '2024-05-02', journal_no: '311', scope: 'Özel vekaletname (tapu iptal)', expires_on: r(-30) },
  ];

  const cases: DB['cases'] = [
    { id: 'd1', client_id: 'k-demir', case_type: 'Alacak davası', court: 'İstanbul 14. Asliye Ticaret Mahkemesi', esas_no: '2026/412', client_role: 'Davacı', opposing_party: 'Yıldız Gıda San. A.Ş.', value: 1240000, stage: 'ilk_derece', status: 'acik', responsible_id: U.ahmet, current_step: 'Cevap dilekçesi' },
    { id: 'd2', client_id: 'k-demir', case_type: 'İlamsız icra takibi', court: 'Bursa 9. İcra Dairesi', esas_no: '2026/3381', client_role: 'Alacaklı', opposing_party: 'Yıldırım Taşımacılık Ltd.', value: 250000, stage: 'icra', status: 'acik', responsible_id: U.ahmet, current_step: 'Haciz' },
    { id: 'd3', client_id: 'k-demir', case_type: 'Tazminat davası', court: 'Bursa 2. Asliye Ticaret Mahkemesi', esas_no: '2025/640', client_role: 'Davalı', opposing_party: 'Ege Nakliyat A.Ş.', value: 380000, stage: 'ilk_derece', status: 'acik', responsible_id: U.elif, current_step: 'Bilirkişide' },
    { id: 'd4', client_id: 'k-kaya', case_type: 'İşçilik alacağı', court: 'Bursa 3. İş Mahkemesi', esas_no: '2025/988', client_role: 'Davacı', opposing_party: 'Marmara Tekstil A.Ş.', value: 210000, stage: 'istinaf', status: 'acik', responsible_id: U.selin, current_step: 'İstinaf' },
    { id: 'd5', client_id: 'k-kaya', case_type: 'Boşanma', court: 'Bursa 2. Aile Mahkemesi', esas_no: '2026/301', client_role: 'Davacı', opposing_party: 'Ayşe Kaya', value: null, stage: 'ilk_derece', status: 'acik', responsible_id: U.selin, current_step: 'Tahkikat' },
    { id: 'd6', client_id: 'k-ozturk', case_type: 'Tazminat davası', court: 'Gemlik 1. Asliye Hukuk Mahkemesi', esas_no: '2026/77', client_role: 'Davacı', opposing_party: 'Körfez Sigorta A.Ş.', value: 145000, stage: 'ilk_derece', status: 'acik', responsible_id: U.ahmet, current_step: 'Bilirkişi raporu' },
    { id: 'd7', client_id: 'k-ozturk', case_type: 'İlamlı icra takibi', court: 'Gemlik İcra Dairesi', esas_no: '2026/615', client_role: 'Alacaklı', opposing_party: 'Mavi Ambar Lojistik', value: 96000, stage: 'icra', status: 'acik', responsible_id: U.ahmet, current_step: 'Tahsil edildi' },
    { id: 'd8', client_id: 'k-aydin', case_type: 'Tüketici davası', court: 'İstanbul 3. Tüketici Mahkemesi', esas_no: '2026/1190', client_role: 'Davacı', opposing_party: 'Nova Elektronik A.Ş.', value: 48000, stage: 'ilk_derece', status: 'acik', responsible_id: U.elif, current_step: 'Ön inceleme' },
    { id: 'd9', client_id: 'k-kara', case_type: 'Eser sözleşmesi', court: 'İstanbul BAM 12. Hukuk Dairesi', esas_no: '2025/2204', client_role: 'Davalı', opposing_party: 'Akın Mimarlık Ltd.', value: 920000, stage: 'istinaf', status: 'acik', responsible_id: U.mert, current_step: 'Temyiz' },
    { id: 'd10', client_id: 'k-kara', case_type: 'Kambiyo takibi', court: 'İstanbul 21. İcra Dairesi', esas_no: '2026/9102', client_role: 'Alacaklı', opposing_party: 'Ekin Yapı Malz. Ltd.', value: 480000, stage: 'icra', status: 'acik', responsible_id: U.mert, current_step: 'İtiraz' },
    { id: 'd11', client_id: 'k-kara', case_type: 'İtirazın kaldırılması', court: 'İstanbul 7. İcra Hukuk Mahkemesi', esas_no: '2026/55', client_role: 'Davacı', opposing_party: 'Ekin Yapı Malz. Ltd.', value: 480000, stage: 'ilk_derece', status: 'acik', responsible_id: U.ahmet, current_step: 'Duruşma' },
    { id: 'd12', client_id: 'k-sen', case_type: 'Tapu iptali ve tescil', court: 'Mudanya Asliye Hukuk Mahkemesi', esas_no: '2024/233', client_role: 'Davacı', opposing_party: 'Hazine', value: 650000, stage: 'yargitay', status: 'acik', responsible_id: U.selin, current_step: 'Yargıtay incelemesi' },
    { id: 'd13', client_id: 'k-demir', case_type: 'İş davası (gizli)', court: 'Bursa 1. İş Mahkemesi', esas_no: '2026/140', client_role: 'Davalı', opposing_party: 'Cem Aktaş', value: 95000, stage: 'ilk_derece', status: 'acik', responsible_id: U.selin, current_step: 'Dilekçeler' },
  ];

  // Sayfalamayı göstermek için ek dosyalar
  const fillerCourts = ['Bursa 4. Asliye Hukuk Mahkemesi', 'İstanbul 9. Asliye Ticaret Mahkemesi', 'Bursa 2. Sulh Hukuk Mahkemesi', 'Bursa 5. İcra Dairesi', 'İstanbul 2. İş Mahkemesi'];
  const fillerTypes = ['Alacak davası', 'Tazminat davası', 'Kira tespiti', 'İlamsız icra takibi', 'İşe iade'];
  const fillerClients = ['k-demir', 'k-kara', 'k-ozturk', 'k-kaya'];
  for (let i = 0; i < 14; i++) {
    cases.push({
      id: `d${20 + i}`, client_id: fillerClients[i % 4], case_type: fillerTypes[i % 5], court: fillerCourts[i % 5], esas_no: `${2024 + (i % 3)}/${300 + i * 17}`,
      client_role: i % 3 ? 'Davacı' : 'Davalı', opposing_party: `Örnek Karşı Taraf ${i + 1}`, value: 50000 + i * 12500, stage: i % 5 === 3 ? 'icra' : 'ilk_derece',
      status: i % 6 === 5 ? 'kapali' : 'acik', responsible_id: [U.ahmet, U.elif, U.mert][i % 3], current_step: i % 6 === 5 ? 'Kesinleşti' : 'Tahkikat',
    });
  }
  cases.forEach((c, i) => { c.created_at = `${r(-400 + i * 30)}T09:00:00Z`; });
  cases.find((c) => c.id === 'd1')!.created_at = `${r(-36)}T09:00:00Z`;
  cases.find((c) => c.id === 'd2')!.created_at = `${r(-20)}T09:00:00Z`;

  const access: [string, string, 'edit' | 'view'][] = [
    ['d1', U.ahmet, 'edit'], ['d1', U.elif, 'edit'], ['d1', U.mert, 'view'],
    ['d2', U.ahmet, 'edit'], ['d2', U.ayse, 'edit'],
    ['d3', U.elif, 'edit'], ['d3', U.ahmet, 'edit'],
    ['d4', U.selin, 'edit'], ['d4', U.ahmet, 'view'],
    ['d5', U.selin, 'edit'], ['d5', U.ahmet, 'view'],
    ['d6', U.ahmet, 'edit'], ['d6', U.ayse, 'view'],
    ['d7', U.ahmet, 'edit'],
    ['d8', U.elif, 'edit'], ['d8', U.ahmet, 'view'],
    ['d9', U.mert, 'edit'], ['d9', U.ahmet, 'view'],
    ['d10', U.mert, 'edit'], ['d10', U.ahmet, 'edit'],
    ['d11', U.ahmet, 'edit'], ['d11', U.mert, 'edit'],
    ['d12', U.selin, 'edit'], ['d12', U.ahmet, 'view'],
    ['d13', U.selin, 'edit'],
    ...Array.from({ length: 14 }, (_, i): [string, string, 'edit' | 'view'] => [`d${20 + i}`, U.ahmet, 'edit']),
    ...Array.from({ length: 14 }, (_, i): [string, string, 'edit' | 'view'] => [`d${20 + i}`, [U.ahmet, U.elif, U.mert][i % 3], 'edit']).filter((a) => a[1] !== U.ahmet),
  ];
  const case_access: DB['case_access'] = access.map(([case_id, user_id, level], i) => ({ id: `a${i}`, case_id, user_id, level }));

  const case_events: DB['case_events'] = [
    { id: 'e1', case_id: 'd1', date: r(-36), kind: 'belge', title: 'Dosya açıldı', detail: 'arabuluculuk son tutanağı eklendi', created_by: U.ahmet },
    { id: 'e2', case_id: 'd1', date: r(-29), kind: 'dilekce', title: 'Dava dilekçesi verildi', detail: 'UYAP evrakı eşleştirildi · dava_dilekcesi.udf', created_by: U.ahmet },
    { id: 'e3', case_id: 'd1', date: r(-27), kind: 'masraf', title: 'Masraf · gider avansı ₺3.400', detail: 'avanstan düşüldü', created_by: U.elif },
    { id: 'e4', case_id: 'd1', date: r(-12), kind: 'tebligat', title: 'Tebligat · davalı cevap dilekçesi', detail: 'e-Tebligat · süre otomatik hesaplandı (2 hafta)', created_by: U.ahmet },
    { id: 'e5', case_id: 'd2', date: r(-20), kind: 'dilekce', title: 'Takip talebi verildi', detail: 'Örnek 7 ödeme emri', created_by: U.ahmet },
    { id: 'e6', case_id: 'd2', date: r(-11), kind: 'diger', title: 'Banka haczi', detail: '89/1 ihbarnamesi gönderildi', created_by: U.ahmet },
    { id: 'e7', case_id: 'd6', date: r(-8), kind: 'belge', title: 'Bilirkişi raporu tebliğ edildi', detail: 'e-Tebligat', created_by: U.ahmet },
  ];

  const calendar_events: DB['calendar_events'] = [
    { id: 't1', case_id: 'd1', kind: 'sure', title: 'Cevap dilekçesi', date: r(2), done: false, remind_days: 3, assignee_id: U.ahmet, calc_detail: 'Tebliğ + 2 hafta (HMK 127)' },
    { id: 't2', case_id: 'd4', kind: 'sure', title: 'İstinaf başvurusu', date: r(5), done: false, remind_days: 3, assignee_id: U.selin },
    { id: 't3', case_id: 'd6', kind: 'sure', title: 'Bilirkişi raporuna itiraz', date: r(6), done: false, remind_days: 3, assignee_id: U.ahmet },
    { id: 't4', case_id: 'd8', kind: 'sure', title: 'Gider avansı tamamlama', date: r(7), done: false, remind_days: 3, assignee_id: U.elif },
    { id: 't5', case_id: 'd9', kind: 'sure', title: 'Temyiz başvurusu', date: r(9), done: false, remind_days: 5, assignee_id: U.mert },
    { id: 't6', case_id: 'd5', kind: 'durusma', title: 'Duruşma', date: T, time: '10:30', place: 'Salon 4', done: false, remind_days: 1, assignee_id: U.selin },
    { id: 't7', case_id: 'd11', kind: 'durusma', title: 'Duruşma', date: T, time: '14:15', place: 'e-Duruşma', done: false, remind_days: 1, assignee_id: U.ahmet },
    { id: 't8', case_id: 'd3', kind: 'durusma', title: 'Duruşma', date: r(13), time: '11:00', place: 'Salon 2', done: false, remind_days: 2, assignee_id: U.elif },
    { id: 't9', case_id: 'd1', kind: 'durusma', title: 'Ön inceleme duruşması', date: r(56), time: '11:00', place: 'Salon 1', done: false, remind_days: 3, assignee_id: U.ahmet },
    { id: 't11', case_id: 'd6', kind: 'Keşif', title: 'Mahallinde keşif', date: r(15), time: '10:00', place: 'Gemlik depo', done: false, remind_days: 2, assignee_id: U.ahmet },
    { id: 't10', case_id: 'd2', kind: 'hatirlatma', title: 'Araç için satış talebi', date: r(40), done: false, remind_days: 5, assignee_id: U.ahmet },
  ];

  const ledger: DB['ledger'] = [
    { id: 'l1', client_id: 'k-demir', case_id: null, date: r(-37), kind: 'avans', description: 'Avans (havale)', amount: 30000 },
    { id: 'l2', client_id: 'k-demir', case_id: 'd1', date: r(-29), kind: 'harc', description: 'Başvuru ve peşin harç', amount: 5950 },
    { id: 'l3', client_id: 'k-demir', case_id: 'd1', date: r(-27), kind: 'gider_avansi', description: 'Gider avansı', amount: 3400 },
    { id: 'l4', client_id: 'k-demir', case_id: 'd2', date: r(-20), kind: 'harc', description: 'Takip harcı ve tebligat', amount: 1450 },
    { id: 'l5', client_id: 'k-demir', case_id: 'd2', date: r(-8), kind: 'yol', description: 'Haciz yol masrafı', amount: 800 },
    { id: 'l6', client_id: 'k-kaya', case_id: null, date: r(-200), kind: 'avans', description: 'Avans (nakit)', amount: 8000 },
    { id: 'l7', client_id: 'k-kaya', case_id: 'd4', date: r(-190), kind: 'harc', description: 'Başvuru harcı', amount: 1850 },
    { id: 'l8', client_id: 'k-kaya', case_id: 'd4', date: r(-150), kind: 'bilirkisi', description: 'Bilirkişi ücreti', amount: 3000 },
    { id: 'l9', client_id: 'k-ozturk', case_id: null, date: r(-120), kind: 'avans', description: 'Avans (havale)', amount: 15000 },
    { id: 'l10', client_id: 'k-ozturk', case_id: 'd6', date: r(-100), kind: 'harc', description: 'Peşin harç', amount: 2700 },
    { id: 'l11', client_id: 'k-ozturk', case_id: 'd6', date: r(-60), kind: 'bilirkisi', description: 'Bilirkişi ücreti', amount: 2500 },
    { id: 'l12', client_id: 'k-aydin', case_id: null, date: r(-60), kind: 'avans', description: 'Avans', amount: 5000 },
    { id: 'l13', client_id: 'k-aydin', case_id: 'd8', date: r(-55), kind: 'harc', description: 'Başvuru harcı', amount: 1150 },
    { id: 'l14', client_id: 'k-aydin', case_id: 'd8', date: r(-3), kind: 'gider_avansi', description: 'Gider avansı', amount: 2600 },
    { id: 'l15', client_id: 'k-kara', case_id: null, date: r(-90), kind: 'avans', description: 'Avans (havale)', amount: 50000 },
    { id: 'l16', client_id: 'k-kara', case_id: 'd10', date: r(-70), kind: 'harc', description: 'Takip harcı', amount: 8000 },
    { id: 'l17', client_id: 'k-sen', case_id: null, date: r(-400), kind: 'avans', description: 'Avans', amount: 12000 },
    { id: 'l18', client_id: 'k-sen', case_id: 'd12', date: r(-390), kind: 'harc', description: 'Nispi harç', amount: 12000 },
  ];

  const fee_agreements: DB['fee_agreements'] = [
    { id: 'f1', client_id: 'k-demir', case_id: null, type: 'aylik', title: 'Aylık sabit danışmanlık', amount: 25000, start_date: '2025-01-01' },
    { id: 'f2', client_id: 'k-demir', case_id: 'd1', type: 'yuzde', title: '%10 başarı ücreti', amount: 124000, percent: 10, start_date: r(-36), notes: 'Dava sonunda tahsil edilir' },
    { id: 'f3', client_id: 'k-demir', case_id: 'd2', type: 'taksitli', title: 'İcra dosyası · taksitli ücret', amount: 120000, installments: 4, start_date: r(-60) },
    { id: 'f4', client_id: 'k-kara', case_id: null, type: 'aylik', title: 'Aylık sabit danışmanlık', amount: 40000, start_date: '2024-06-01' },
    { id: 'f5', client_id: 'k-kaya', case_id: 'd4', type: 'sabit', title: 'Dava ücreti', amount: 45000, start_date: r(-200) },
    { id: 'f6', client_id: 'k-ozturk', case_id: 'd6', type: 'sabit', title: 'Dava ücreti', amount: 60000, start_date: r(-100) },
  ];

  const monthStart = T.slice(0, 8) + '01';
  const prevMonth = addDays(monthStart, -1).slice(0, 8) + '01';
  const invoices: DB['invoices'] = [
    { id: 'i1', agreement_id: 'f1', client_id: 'k-demir', due_date: addDays(prevMonth, 14), amount: 25000, paid_on: addDays(prevMonth, 12), receipt_no: 'SMM-2026-118' },
    { id: 'i2', agreement_id: 'f1', client_id: 'k-demir', due_date: addDays(monthStart, 14), amount: 25000, paid_on: null, note: 'Fatura kesildi' },
    { id: 'i3', agreement_id: 'f3', client_id: 'k-demir', due_date: r(-60), amount: 30000, paid_on: r(-58), receipt_no: 'SMM-2026-097' },
    { id: 'i4', agreement_id: 'f3', client_id: 'k-demir', due_date: r(-30), amount: 30000, paid_on: r(-28), receipt_no: 'SMM-2026-109' },
    { id: 'i5', agreement_id: 'f3', client_id: 'k-demir', due_date: r(27), amount: 30000, paid_on: null },
    { id: 'i6', agreement_id: 'f3', client_id: 'k-demir', due_date: r(57), amount: 30000, paid_on: null },
    { id: 'i7', agreement_id: 'f4', client_id: 'k-kara', due_date: addDays(monthStart, 9), amount: 40000, paid_on: null },
    { id: 'i8', agreement_id: 'f4', client_id: 'k-kara', due_date: addDays(prevMonth, 9), amount: 40000, paid_on: null },
    { id: 'i9', agreement_id: 'f5', client_id: 'k-kaya', due_date: r(-150), amount: 45000, paid_on: null },
    { id: 'i10', agreement_id: 'f6', client_id: 'k-ozturk', due_date: r(-20), amount: 60000, paid_on: r(-15), receipt_no: 'SMM-2026-115' },
    { id: 'i11', agreement_id: 'f2', client_id: 'k-demir', due_date: r(180), amount: 124000, paid_on: null, note: 'Karar sonrası' },
  ];

  const counsel_fees: DB['counsel_fees'] = [
    { id: 'cf1', case_id: 'd7', amount: 14600, awarded_on: r(-120), collected: 14600, note: 'İlamdaki karşı taraf vekalet ücreti' },
  ];

  const documents: DB['documents'] = [
    { id: 'doc1', case_id: 'd1', name: 'dava_dilekcesi.udf', current_version: 1, created_by: U.ahmet, created_at: r(-29) },
    { id: 'doc2', case_id: 'd1', name: 'arabuluculuk_son_tutanak.pdf', current_version: 1, created_by: U.ahmet, created_at: r(-36) },
    { id: 'doc3', case_id: 'd1', name: 'cevap_dilekcesi_taslak.docx', current_version: 3, created_by: U.elif, created_at: r(-5) },
  ];
  const document_versions: DB['document_versions'] = [
    { id: 'dv1', document_id: 'doc1', case_id: 'd1', version: 1, storage_path: 'demo/doc1-v1', size: 48000, uploaded_by: U.ahmet, uploaded_at: r(-29) },
    { id: 'dv2', document_id: 'doc2', case_id: 'd1', version: 1, storage_path: 'demo/doc2-v1', size: 210000, uploaded_by: U.ahmet, uploaded_at: r(-36) },
    { id: 'dv3', document_id: 'doc3', case_id: 'd1', version: 1, storage_path: 'demo/doc3-v1', size: 31000, uploaded_by: U.elif, uploaded_at: r(-5) },
    { id: 'dv4', document_id: 'doc3', case_id: 'd1', version: 2, storage_path: 'demo/doc3-v2', size: 33000, uploaded_by: U.elif, uploaded_at: r(-3), note: 'Deliller eklendi' },
    { id: 'dv5', document_id: 'doc3', case_id: 'd1', version: 3, storage_path: 'demo/doc3-v3', size: 34500, uploaded_by: U.ahmet, uploaded_at: r(-1), note: 'Ortak düzeltmeleri' },
  ];

  const inbox_documents: DB['inbox_documents'] = [
    { id: 'in1', file_name: 'bilirkisi_raporu.pdf', storage_path: 'demo/in1', size: 2100000, parsed_court: 'Gemlik 1. Asliye Hukuk Mahkemesi', parsed_esas: '2026/77', suggested_case_id: 'd6', uploaded_by: U.ayse, uploaded_at: r(0) },
    { id: 'in2', file_name: 'tensip_zapti.udf', storage_path: 'demo/in2', size: 84000, parsed_court: 'İstanbul 3. Tüketici Mahkemesi', parsed_esas: '2026/1190', suggested_case_id: 'd8', uploaded_by: U.ayse, uploaded_at: r(0) },
    { id: 'in3', file_name: `evrak_${r(-1).replace(/-/g, '')}.pdf`, storage_path: 'demo/in3', size: 310000, parsed_court: null, parsed_esas: null, suggested_case_id: null, uploaded_by: U.ayse, uploaded_at: r(-1) },
  ];

  const templates: DB['templates'] = [
    { id: 'tp1', name: 'Cevap dilekçesi', version: 3, storage_path: 'builtin:cevap', updated_by: U.elif },
    { id: 'tp2', name: 'İstinaf başvuru dilekçesi', version: 2, storage_path: 'builtin:istinaf', updated_by: U.ahmet },
    { id: 'tp3', name: 'Bilirkişi raporuna itiraz', version: 1, storage_path: 'builtin:bilirkisi', updated_by: U.selin },
    { id: 'tp4', name: 'İhtarname', version: 4, storage_path: 'builtin:ihtarname', updated_by: U.mert },
    { id: 'tp5', name: 'Avukatlık ücret sözleşmesi', version: 2, storage_path: 'builtin:ucret', updated_by: U.ahmet },
  ];

  const enforcements: DB['enforcements'] = [
    { id: 'en1', case_id: 'd2', type: 'ilamsiz', form: 'örnek 7', debtor: 'Yıldırım Taşımacılık Ltd.', principal: 250000, pre_interest: 18750, start_date: r(-20), interest_kind: 'ticari_avans', counsel_fee: 27500, phase: 'haciz' },
    { id: 'en2', case_id: 'd10', type: 'kambiyo', form: 'örnek 10', debtor: 'Ekin Yapı Malz. Ltd.', principal: 480000, pre_interest: 12400, start_date: r(-70), interest_kind: 'ticari_avans', counsel_fee: 52000, phase: 'itiraz' },
    { id: 'en3', case_id: 'd7', type: 'ilamli', form: 'örnek 4-5', debtor: 'Mavi Ambar Lojistik', principal: 96000, pre_interest: 0, start_date: r(-150), interest_kind: 'yasal', counsel_fee: 14600, phase: 'tahsil' },
  ];
  const collections: DB['collections'] = [
    { id: 'co1', case_id: 'd2', date: r(-11), amount: 40000, note: 'Banka blokesi' },
    { id: 'co2', case_id: 'd7', date: r(-110), amount: 115000, note: 'Borçlu ödemesi (tamamı)' },
  ];
  const seizures: DB['seizures'] = [
    { id: 's1', case_id: 'd2', kind: 'banka', date: r(-11), title: 'Banka hesaplarına 89/1 haciz ihbarnamesi', detail: '2 bankadan cevap geldi, ₺40.000 bloke' },
    { id: 's2', case_id: 'd2', kind: 'arac', date: r(-8), title: 'Araç kaydına haciz şerhi', detail: '16 ABC 123 · yakalama talebi hazır', sale_deadline: r(-8 + 365) },
  ];

  const holidays: DB['holidays'] = defaultHolidays().map((h, i) => ({ ...h, id: `h${i}` }));
  const deadline_types: DB['deadline_types'] = DEFAULT_DEADLINE_TYPES.map((d) => ({ ...d }));
  const interest_rates: DB['interest_rates'] = [
    { id: 'ir1', kind: 'yasal', start_date: '2006-01-01', rate: 9 },
    { id: 'ir2', kind: 'yasal', start_date: '2024-06-01', rate: 24 },
    // DEMO amaçlı örnek oran. Gerçek kullanımda TCMB avans faiz oranları Ayarlar ekranından girilmelidir.
    { id: 'ir3', kind: 'ticari_avans', start_date: '2025-01-01', rate: 46.8 },
  ];

  const audit_log: DB['audit_log'] = [
    { id: 'au1', at: `${r(-1)}T09:12:00Z`, user_id: U.elif, action: 'update', table_name: 'documents', row_id: 'doc3', case_id: 'd1', summary: 'Cevap dilekçesi taslağı v2 yüklendi' },
    { id: 'au2', at: `${r(0)}T08:40:00Z`, user_id: U.mert, action: 'open', table_name: 'cases', row_id: 'd1', case_id: 'd1', summary: 'Dosya açıldı' },
  ];

  return {
    profiles, clients, powers_of_attorney, cases, case_access, case_events, calendar_events, ledger, fee_agreements,
    invoices, counsel_fees, documents, document_versions, inbox_documents, templates, enforcements, collections,
    seizures, holidays, deadline_types, interest_rates, audit_log,
  };
}
