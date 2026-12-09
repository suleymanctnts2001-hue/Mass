import type { DB } from './demoData';
import type { AuditEntry, Profile, Role, TableName, Tables } from './types';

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
  adminUserAccess(userId: string): Promise<{ case_id: string; level: 'edit' | 'view' }[]>;
  /** Yönetici tüm dosyaların künyesini görür (yetki dağıtmak için); içerik görmez. */
  adminCaseIndex(): Promise<{ id: string; court: string; esas_no: string; responsible_id: string; client_name: string }[]>;
  adminCaseAccess(caseId: string): Promise<{ user_id: string; level: 'edit' | 'view' }[]>;
  setCaseAccess(caseId: string, userId: string, level: 'edit' | 'view' | 'none'): Promise<void>;

  subscribe(onChange: (table: TableName) => void): () => void;
}

let current: Backend | null = null;

export async function getBackend(): Promise<Backend> {
  if (current) return current;
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
  if (url && key && !url.includes('xxxxxxxx')) {
    const { SupabaseBackend } = await import('./supabaseBackend');
    current = new SupabaseBackend(url, key);
  } else {
    const { DemoBackend } = await import('./demoBackend');
    current = new DemoBackend();
  }
  return current;
}

export const LOCK_ATTEMPTS = 5;
export const LOCK_MINUTES = 15;
