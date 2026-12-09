import type { DB } from './demoData';
import { LIVE } from './config';
import type { AuditEntry, Profile, Role, TableName, Tables, TrashEntry } from './types';

/** Tam yedek: tüm tablolar (işlem kaydı dahil) */
export interface Snapshot { format: 'mass-hukuk-yedek'; version: number; taken_at: string; tables: Record<string, any[]> }
export type RestoreReport = Record<string, { eklenen: number; zaten_var_veya_atlanan: number }>;

export type LoginResult = { ok: true; profile: Profile } | { ok: false; error: string };

export interface NewUser { username: string; full_name: string; role: Role; is_admin: boolean; password: string }

export interface Backend {
  mode: 'demo' | 'supabase';
  restore(): Promise<Profile | null>;
  signIn(username: string, password: string, remember: boolean): Promise<LoginResult>;
  signOut(): Promise<void>;
  verifyPassword(password: string): Promise<boolean>;
  changePassword(newPassword: string): Promise<void>;

  loadAll(): Promise<DB>;
  insert<K extends TableName>(table: K, row: Partial<Tables[K]>): Promise<Tables[K]>;
  update<K extends TableName>(table: K, id: string, patch: Partial<Tables[K]>): Promise<void>;
  remove(table: TableName, id: string): Promise<void>;

  /** Dosya açılışını işlem kaydına yazar. */
  logOpen(caseId: string): Promise<void>;
  logExport(summary: string, caseId?: string | null): Promise<void>;
  listAudit(limit: number): Promise<AuditEntry[]>;

  upload(path: string, data: ArrayBuffer, contentType: string): Promise<void>;
  download(path: string): Promise<ArrayBuffer>;
  removeFile(path: string): Promise<void>;

  // Yönetici işlemleri
  createUser(u: NewUser): Promise<void>;
  updateUser(id: string, patch: Partial<Pick<Profile, 'full_name' | 'role' | 'is_admin' | 'active'>>): Promise<void>;
  resetPassword(id: string, password: string): Promise<void>;
  /** Kullanıcıyı siler (dosya sorumlusuysa reddedilir). */
  deleteUser(id: string): Promise<void>;
  /** Çöp kutusu (ortak): silme işlemleri, zincirleme silinenlerle birlikte */
  trashList(): Promise<TrashEntry[]>;
  /** Bir silme işlemini geri alır; geri eklenen satır sayısı */
  restoreDeleted(tx: number): Promise<number>;
  /** Ortak: çöp kutusundaki işlemi kalıcı siler (veri işlem kaydından da temizlenir, belge dosyaları silinir) */
  purgeDeleted(tx: number): Promise<void>;
  /** Yarıda kalmış dosya silmelerini tamamlar */
  flushPurges(): Promise<void>;
  /** Yönetici: tam yedek */
  backupSnapshot(): Promise<Snapshot>;
  /** Yönetici: yedekteki EKSİK kayıtları ekler; mevcutlara dokunmaz */
  restoreSnapshot(tables: Record<string, any[]>): Promise<RestoreReport>;
  adminUserAccess(userId: string): Promise<{ case_id: string; level: 'edit' | 'view' }[]>;
  /** Yönetici tüm dosyaların künyesini görür (yetki dağıtmak için); içerik görmez. */
  adminCaseIndex(): Promise<{ id: string; court: string; esas_no: string; responsible_id: string; client_name: string }[]>;
  adminCaseAccess(caseId: string): Promise<{ user_id: string; level: 'edit' | 'view' }[]>;
  setCaseAccess(caseId: string, userId: string, level: 'edit' | 'view' | 'none'): Promise<void>;

  subscribe(onChange: (table: TableName) => void): () => void;
}

let current: Backend | null = null;

/** Demo yalnızca geliştirmede (veya VITE_DEMO=1 ile) açılır. Kurulu uygulama her zaman canlı sunucuya bağlanır. */
export const IS_DEMO = import.meta.env.VITE_DEMO === '1' || (import.meta.env.DEV && !import.meta.env.VITE_SUPABASE_URL);

export async function getBackend(): Promise<Backend> {
  if (current) return current;
  if (IS_DEMO) {
    const { DemoBackend } = await import('./demoBackend');
    current = new DemoBackend();
  } else {
    // Bu bilgisayarda önceki test sürümlerinden kalmış demo verileri temizlenir; canlı veriler yalnızca sunucudadır.
    for (const k of Object.keys(localStorage)) if (k.startsWith('mass-demo')) localStorage.removeItem(k);
    const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined) || LIVE.url;
    const key = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) || LIVE.anonKey;
    const { SupabaseBackend } = await import('./supabaseBackend');
    current = new SupabaseBackend(url, key);
  }
  return current;
}

export const LOCK_ATTEMPTS = 5;
export const LOCK_MINUTES = 15;
