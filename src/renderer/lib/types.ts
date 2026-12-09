import type { ISODate } from './dates';
import type { DeadlineType, Holiday } from './deadlines';
import type { InterestKind, InterestRate } from './interest';

export type Role = 'ortak' | 'avukat' | 'stajyer' | 'katip';
export const ROLE_LABEL: Record<Role, string> = { ortak: 'Ortak', avukat: 'Avukat', stajyer: 'Stajyer', katip: 'Kâtip' };

export interface Profile {
  id: string;
  username: string;
  full_name: string;
  role: Role;
  is_admin: boolean;
  active: boolean;
}

export interface Client {
  id: string;
  type: 'kisi' | 'sirket';
  name: string;
  tckn?: string | null;
  vkn?: string | null;
  tax_office?: string | null;
  city?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  contact_person?: string | null;
  contact_title?: string | null;
  notes?: string | null;
  created_at?: string;
}

export interface PowerOfAttorney {
  id: string;
  client_id: string;
  notary: string;
  date: ISODate;
  journal_no?: string | null;
  scope: string;
  expires_on?: ISODate | null; // null = süresiz
  storage_path?: string | null;
}

export type Stage = 'ilk_derece' | 'istinaf' | 'yargitay' | 'icra';
export const STAGES: { id: Stage; label: string }[] = [
  { id: 'ilk_derece', label: 'İlk derece' },
  { id: 'istinaf', label: 'İstinaf' },
  { id: 'yargitay', label: 'Yargıtay' },
  { id: 'icra', label: 'İcra' },
];

export interface Case {
  id: string;
  client_id: string;
  case_type: string; // dava türü
  court: string;
  esas_no: string; // "2026/412"
  karar_no?: string | null;
  client_role: string; // davacı / davalı / alacaklı / borçlu / müşteki ...
  opposing_party: string;
  opposing_counsel?: string | null;
  value?: number | null;
  stage: Stage;
  status: 'acik' | 'kapali';
  responsible_id: string;
  current_step?: string | null; // "Cevap dilekçesi", "Haciz" vb. kısa durum
  notes?: string | null;
  created_by?: string;
  created_at?: string;
}

export interface CaseAccess { id: string; case_id: string; user_id: string; level: 'edit' | 'view' }

export type EventKind = 'tebligat' | 'dilekce' | 'durusma' | 'karar' | 'masraf' | 'belge' | 'not' | 'diger';
export interface CaseEvent {
  id: string;
  case_id: string;
  date: ISODate;
  kind: EventKind;
  title: string;
  detail?: string | null;
  created_by?: string;
  created_at?: string;
}

/** Takvim türü: üç sabit tür ya da kullanıcının yazdığı serbest tür */
export type CalKind = 'sure' | 'durusma' | 'hatirlatma' | (string & {});
export const CAL_KIND_LABEL: Record<string, string> = { sure: 'Süre sonu', durusma: 'Duruşma', hatirlatma: 'Hatırlatma' };
export function calKindLabel(k: string): string { return CAL_KIND_LABEL[k] ?? k; }
export function calKindClass(k: string): string { return k in CAL_KIND_LABEL ? k : 'ozel'; }
export function calKindFromLabel(label: string): string {
  const t = label.trim();
  const hit = Object.entries(CAL_KIND_LABEL).find(([, l]) => l.toLocaleLowerCase('tr') === t.toLocaleLowerCase('tr'));
  return hit ? hit[0] : t;
}
export interface CalEvent {
  id: string;
  case_id?: string | null;
  kind: CalKind;
  title: string;
  date: ISODate;
  time?: string | null;
  place?: string | null; // salon, e-duruşma
  done: boolean;
  remind_days: number;
  assignee_id?: string | null;
  calc_detail?: string | null;
  created_by?: string;
}

/** Masraf türü: sabit türler ya da kullanıcının yazdığı serbest tür. 'avans' bakiyeyi artırır, diğerleri azaltır. */
export type LedgerKind = 'avans' | 'harc' | 'gider_avansi' | 'bilirkisi' | 'yol' | 'tebligat' | 'diger' | 'iade' | (string & {});
export const EXPENSE_KINDS = ['harc', 'gider_avansi', 'bilirkisi', 'yol', 'tebligat', 'diger'];
export function ledgerLabel(k: string): string { return LEDGER_LABEL[k] ?? k; }
export function ledgerKindFromLabel(label: string): string {
  const t = label.trim();
  const hit = Object.entries(LEDGER_LABEL).find(([, l]) => l.toLocaleLowerCase('tr') === t.toLocaleLowerCase('tr'));
  return hit ? hit[0] : t;
}
export const LEDGER_LABEL: Record<string, string> = {
  avans: 'Avans', harc: 'Harç', gider_avansi: 'Gider avansı', bilirkisi: 'Bilirkişi', yol: 'Yol', tebligat: 'Tebligat', diger: 'Diğer', iade: 'İade',
};
export interface LedgerEntry {
  id: string;
  client_id: string;
  case_id?: string | null;
  date: ISODate;
  kind: LedgerKind;
  description: string;
  amount: number; // pozitif tutar; avans girişi artırır, diğerleri azaltır
  created_by?: string;
}

export type FeeType = 'aylik' | 'yuzde' | 'taksitli' | 'sabit';
export interface FeeAgreement {
  id: string;
  client_id: string;
  case_id?: string | null;
  type: FeeType;
  title: string;
  amount: number; // aylık tutar / toplam ücret / tahmini başarı ücreti
  percent?: number | null;
  installments?: number | null;
  start_date: ISODate;
  notes?: string | null;
}

export interface Invoice {
  id: string;
  agreement_id: string | null; // boşsa serbest tahsilat kalemi
  client_id: string;
  description?: string | null;
  due_date: ISODate;
  amount: number;
  paid_on?: ISODate | null;
  receipt_no?: string | null; // serbest meslek makbuzu no
  note?: string | null;
}

export interface CounselFee {
  id: string;
  case_id: string;
  amount: number;
  awarded_on: ISODate;
  collected: number;
  note?: string | null;
}

export interface DocumentRec {
  id: string;
  case_id: string;
  name: string;
  current_version: number;
  created_by?: string;
  created_at?: string;
}
export interface DocumentVersion {
  id: string;
  document_id: string;
  case_id: string;
  version: number;
  storage_path: string;
  size: number;
  uploaded_by?: string;
  uploaded_at?: string;
  note?: string | null;
}

export interface InboxDoc {
  id: string;
  file_name: string;
  storage_path: string;
  size: number;
  parsed_court?: string | null;
  parsed_esas?: string | null;
  suggested_case_id?: string | null;
  uploaded_by?: string;
  uploaded_at?: string;
}

export interface Template {
  id: string;
  name: string;
  version: number;
  storage_path: string;
  updated_by?: string;
  updated_at?: string;
}

export type EnfType = 'ilamli' | 'ilamsiz' | 'kambiyo';
export const ENF_LABEL: Record<EnfType, string> = { ilamli: 'İlamlı', ilamsiz: 'İlamsız', kambiyo: 'Kambiyo' };
export interface Enforcement {
  id: string;
  case_id: string; // stage='icra' olan dosya
  type: EnfType;
  form: string; // "örnek 7"
  debtor: string;
  principal: number;
  pre_interest: number;
  start_date: ISODate;
  interest_kind: InterestKind;
  fixed_rate?: number | null;
  counsel_fee: number;
  phase: 'odeme_emri' | 'itiraz' | 'kesinlesti' | 'haciz' | 'satis' | 'tahsil' | 'kapandi';
}
export const PHASE_LABEL: Record<Enforcement['phase'], string> = {
  odeme_emri: 'Ödeme emri', itiraz: 'İtiraz edildi', kesinlesti: 'Kesinleşti', haciz: 'Haciz aşaması', satis: 'Satış aşaması', tahsil: 'Tahsil edildi', kapandi: 'Kapandı',
};

export interface Collection { id: string; case_id: string; date: ISODate; amount: number; note?: string | null }

export interface Seizure {
  id: string;
  case_id: string;
  kind: 'banka' | 'arac' | 'tasinmaz' | 'maas' | 'menkul' | 'diger';
  date: ISODate;
  title: string;
  detail?: string | null;
  sale_deadline?: ISODate | null;
}
export const SEIZURE_LABEL: Record<Seizure['kind'], string> = {
  banka: 'Banka (89/1)', arac: 'Araç', tasinmaz: 'Taşınmaz', maas: 'Maaş', menkul: 'Menkul', diger: 'Diğer',
};

export interface AuditEntry {
  id: string;
  at: string;
  user_id: string;
  action: 'open' | 'insert' | 'update' | 'delete' | 'login' | 'export';
  table_name: string;
  row_id?: string | null;
  case_id?: string | null;
  summary?: string | null;
}

export interface Tables {
  profiles: Profile;
  clients: Client;
  powers_of_attorney: PowerOfAttorney;
  cases: Case;
  case_access: CaseAccess;
  case_events: CaseEvent;
  calendar_events: CalEvent;
  ledger: LedgerEntry;
  fee_agreements: FeeAgreement;
  invoices: Invoice;
  counsel_fees: CounselFee;
  documents: DocumentRec;
  document_versions: DocumentVersion;
  inbox_documents: InboxDoc;
  templates: Template;
  enforcements: Enforcement;
  collections: Collection;
  seizures: Seizure;
  holidays: Holiday & { id: string };
  deadline_types: DeadlineType;
  interest_rates: InterestRate & { id: string };
  audit_log: AuditEntry;
}
export type TableName = keyof Tables;
export const ALL_TABLES: TableName[] = [
  'profiles', 'clients', 'powers_of_attorney', 'cases', 'case_access', 'case_events', 'calendar_events', 'ledger',
  'fee_agreements', 'invoices', 'counsel_fees', 'documents', 'document_versions', 'inbox_documents', 'templates',
  'enforcements', 'collections', 'seizures', 'holidays', 'deadline_types', 'interest_rates',
];

export interface TrashEntry {
  tx: number; at: string; user_id: string | null; table_name: string; summary: string | null;
  case_id: string | null; row_count: number; restored_at: string | null;
}
