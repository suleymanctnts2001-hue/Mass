import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { LIVE } from './config';
import type { Backend, LoginResult, NewUser, Snapshot } from './backend';
import type { DB } from './demoData';
import type { Profile, TableName, Tables, TrashEntry } from './types';
import { ALL_TABLES } from './types';

const BUCKET = 'belgeler';
const REMEMBER = 'mass-remember';

/** "Beni hatırla" kapalıysa oturum sessionStorage'da tutulur ve uygulama kapanınca düşer. */
const switchingStorage = {
  getItem: (k: string) => localStorage.getItem(k) ?? sessionStorage.getItem(k),
  setItem: (k: string, v: string) => {
    if (localStorage.getItem(REMEMBER) === '1') { localStorage.setItem(k, v); sessionStorage.removeItem(k); }
    else { sessionStorage.setItem(k, v); localStorage.removeItem(k); }
  },
  removeItem: (k: string) => { localStorage.removeItem(k); sessionStorage.removeItem(k); },
};

export class SupabaseBackend implements Backend {
  mode = 'supabase' as const;
  sb: SupabaseClient;
  private me: Profile | null = null;
  private domain = (import.meta.env.VITE_LOGIN_DOMAIN as string) || LIVE.loginDomain;

  constructor(url: string, key: string) {
    this.sb = createClient(url, key, { auth: { storage: switchingStorage, persistSession: true, autoRefreshToken: true } });
  }

  private email(username: string) {
    return `${username.trim().toLowerCase()}@${this.domain}`;
  }

  private async loadProfile(): Promise<Profile | null> {
    const { data: u } = await this.sb.auth.getUser();
    if (!u.user) return null;
    const { data } = await this.sb.from('profiles').select('*').eq('id', u.user.id).maybeSingle();
    this.me = (data as Profile) ?? null;
    return this.me;
  }

  async restore() {
    const { data } = await this.sb.auth.getSession();
    if (!data.session) return null;
    return this.loadProfile();
  }

  async signIn(username: string, password: string, remember: boolean): Promise<LoginResult> {
    const u = username.trim().toLowerCase();
    const { data: lockedUntil } = await this.sb.rpc('login_status', { p_username: u });
    if (lockedUntil) return { ok: false, error: `Hesap kilitli. ${minsLeft(lockedUntil)} dakika sonra tekrar deneyin.` };

    localStorage.setItem(REMEMBER, remember ? '1' : '0');
    const { error } = await this.sb.auth.signInWithPassword({ email: this.email(u), password });
    if (error) {
      const { data: until } = await this.sb.rpc('login_failed', { p_username: u });
      if (until) return { ok: false, error: `5 hatalı deneme. Hesap 15 dakika kilitlendi.` };
      return { ok: false, error: 'Kullanıcı adı veya şifre hatalı.' };
    }
    await this.sb.rpc('login_succeeded');
    const p = await this.loadProfile();
    if (!p || !p.active) {
      await this.sb.auth.signOut();
      return { ok: false, error: 'Hesap pasif ya da profil tanımlı değil. Yöneticiye başvurun.' };
    }
    return { ok: true, profile: p };
  }

  async signOut() {
    await this.sb.auth.signOut();
    this.me = null;
  }

  async verifyPassword(password: string) {
    if (!this.me) return false;
    const { error } = await this.sb.auth.signInWithPassword({ email: this.email(this.me.username), password });
    if (error) await this.sb.rpc('login_failed', { p_username: this.me.username });
    return !error;
  }

  async changePassword(newPassword: string) {
    const { error } = await this.sb.auth.updateUser({ password: newPassword });
    if (error) throw new Error(error.message);
  }

  async loadAll(): Promise<DB> {
    const out = {} as DB;
    await Promise.all(
      ALL_TABLES.map(async (t) => {
        const rows: any[] = [];
        // 1000 satır sınırını aşmak için sayfalı oku
        for (let from = 0; ; from += 1000) {
          const { data, error } = await this.sb.from(t).select('*').range(from, from + 999);
          if (error) throw new Error(`${t}: ${error.message}`);
          rows.push(...(data ?? []).map(normalize));
          if (!data || data.length < 1000) break;
        }
        (out as any)[t] = rows;
      }),
    );
    out.audit_log = [];
    return out;
  }

  async insert<K extends TableName>(table: K, row: Partial<Tables[K]>): Promise<Tables[K]> {
    if (table === 'cases') {
      // Dosya yetkisi (case_access) ekleme bittikten sonra tetikleyiciyle oluşur; bu yüzden eklenen dosya aynı
      // komut içinde geri okunamaz. Kimliği burada verip önce ekler, sonra okuruz.
      const id = (row as any).id ?? crypto.randomUUID();
      const ins = await this.sb.from(table).insert({ ...(row as any), id });
      if (ins.error) throw new Error(friendly(ins.error.message));
      const { data, error } = await this.sb.from(table).select('*').eq('id', id).single();
      if (error) throw new Error(friendly(error.message));
      return normalize(data) as Tables[K];
    }
    const { data, error } = await this.sb.from(table).insert(row as any).select().single();
    if (error) throw new Error(friendly(error.message));
    return normalize(data) as Tables[K];
  }

  async update<K extends TableName>(table: K, id: string, patch: Partial<Tables[K]>) {
    const { error, count } = await this.sb.from(table).update(patch as any, { count: 'exact' }).eq('id', id);
    if (error) throw new Error(friendly(error.message));
    if (count === 0) throw new Error('Kayıt güncellenemedi (yetkiniz olmayabilir).');
  }

  async remove(table: TableName, id: string) {
    const { error } = await this.sb.from(table).delete().eq('id', id);
    if (error) throw new Error(friendly(error.message));
  }

  async logOpen(caseId: string) {
    await this.sb.rpc('log_event', { p_action: 'open', p_case_id: caseId, p_summary: 'Dosya açıldı' });
  }

  async logExport(summary: string, caseId?: string | null) {
    await this.sb.rpc('log_event', { p_action: 'export', p_case_id: caseId ?? null, p_summary: summary });
  }

  async listAudit(limit: number) {
    const { data, error } = await this.sb.from('audit_log').select('id,at,user_id,action,table_name,row_id,case_id,summary').order('at', { ascending: false }).limit(limit);
    if (error) throw new Error(error.message);
    return (data ?? []).map((d: any) => ({ ...d, id: String(d.id) }));
  }

  async upload(path: string, data: ArrayBuffer, contentType: string) {
    const { error } = await this.sb.storage.from(BUCKET).upload(path, data, { contentType, upsert: false });
    if (error) throw new Error(friendly(error.message));
  }

  async download(path: string) {
    const { data, error } = await this.sb.storage.from(BUCKET).download(path);
    if (error || !data) throw new Error(error?.message ?? 'İndirilemedi');
    return data.arrayBuffer();
  }

  // Belge dosyaları sunucudan hiç silinmez (veri güvencesi): kayıt çöp kutusundan geri yüklenince dosya yerindedir.
  async removeFile(_path: string) {}

  private async fn(body: Record<string, unknown>) {
    const { data, error } = await this.sb.functions.invoke('admin-users', { body });
    if (error) {
      let msg = error.message;
      try { msg = (await (error as any).context.json()).error ?? msg; } catch { /* yoksay */ }
      throw new Error(msg);
    }
    return data;
  }

  async createUser(u: NewUser) {
    await this.fn({ action: 'create', ...u });
  }

  async updateUser(id: string, patch: Partial<Profile>) {
    const { error } = await this.sb.rpc('admin_update_user', {
      p_id: id, p_full_name: patch.full_name ?? null, p_role: patch.role ?? null,
      p_is_admin: patch.is_admin ?? null, p_active: patch.active ?? null,
    });
    if (error) throw new Error(friendly(error.message));
    if (patch.active !== undefined) await this.fn({ action: 'set_active', id, active: patch.active });
  }

  async resetPassword(id: string, password: string) {
    const { data } = await this.sb.from('profiles').select('username').eq('id', id).single();
    await this.fn({ action: 'reset_password', id, password, username: data?.username });
  }

  async deleteUser(id: string) {
    await this.fn({ action: 'delete', id });
  }

  async trashList() {
    const { data, error } = await this.sb.rpc('trash_list', { p_limit: 500 });
    if (error) throw new Error(friendly(error.message));
    return (data ?? []) as TrashEntry[];
  }

  async restoreDeleted(tx: number) {
    const { data, error } = await this.sb.rpc('restore_deleted', { p_tx: tx });
    if (error) throw new Error(friendly(error.message));
    return data as number;
  }

  async purgeDeleted(tx: number) {
    const { error } = await this.sb.rpc('purge_deleted', { p_tx: tx });
    if (error) throw new Error(friendly(error.message));
    await this.flushPurges();
  }

  async flushPurges() {
    const { data, error } = await this.sb.rpc('pending_purge_files');
    if (error) throw new Error(friendly(error.message));
    const paths = (data ?? []) as string[];
    for (let i = 0; i < paths.length; i += 100) {
      const chunk = paths.slice(i, i + 100);
      const r = await this.sb.storage.from(BUCKET).remove(chunk);
      if (r.error) throw new Error(friendly(r.error.message));
      await this.sb.rpc('purge_files_done', { p_paths: chunk });
    }
  }

  async backupSnapshot() {
    const { data, error } = await this.sb.rpc('backup_snapshot');
    if (error) throw new Error(friendly(error.message));
    return data as Snapshot;
  }

  async restoreSnapshot(tables: Record<string, any[]>) {
    const { data, error } = await this.sb.rpc('restore_snapshot', { p_tables: tables });
    if (error) throw new Error(friendly(error.message));
    return data;
  }

  async adminUserAccess(userId: string) {
    const { data, error } = await this.sb.rpc('admin_user_access', { p_user: userId });
    if (error) throw new Error(friendly(error.message));
    return data ?? [];
  }

  async adminCaseIndex() {
    const { data, error } = await this.sb.rpc('admin_case_index');
    if (error) throw new Error(friendly(error.message));
    return data ?? [];
  }

  async adminCaseAccess(caseId: string) {
    const { data, error } = await this.sb.rpc('admin_case_access', { p_case: caseId });
    if (error) throw new Error(friendly(error.message));
    return data ?? [];
  }

  async setCaseAccess(caseId: string, userId: string, level: 'edit' | 'view' | 'none') {
    const { error } = await this.sb.rpc('set_case_access', { p_case: caseId, p_user: userId, p_level: level });
    if (error) throw new Error(friendly(error.message));
  }

  subscribe(onChange: (t: TableName) => void) {
    const ch = this.sb
      .channel('mass-changes')
      .on('postgres_changes', { event: '*', schema: 'public' }, (p) => onChange(p.table as TableName))
      .subscribe();
    return () => { this.sb.removeChannel(ch); };
  }
}

function minsLeft(until: string) {
  return Math.max(1, Math.ceil((new Date(until).getTime() - Date.now()) / 60000));
}

/** numeric kolonlar PostgREST'ten string gelebilir; sayıya çevir. */
const NUMERIC = new Set(['value', 'amount', 'percent', 'principal', 'pre_interest', 'fixed_rate', 'counsel_fee', 'collected', 'rate', 'size']);
function normalize(row: any) {
  for (const k of Object.keys(row)) if (NUMERIC.has(k) && row[k] != null) row[k] = Number(row[k]);
  return row;
}

function friendly(msg: string) {
  if (/row-level security|permission denied|yetkisiz/i.test(msg)) return 'Bu işlem için yetkiniz yok.';
  if (/duplicate key/i.test(msg)) return 'Bu kayıt zaten var.';
  if (/foreign key/i.test(msg)) return 'Bu kayda bağlı başka kayıtlar olduğu için silinemedi (ör. müvekkilin dosyaları).';
  return msg;
}
