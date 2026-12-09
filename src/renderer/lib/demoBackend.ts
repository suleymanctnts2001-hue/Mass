// Supabase'siz çalışan demo arka uç. Supabase'deki RLS kurallarını taklit eder:
// kullanıcı yalnızca case_access'te kaydı olan dosyaları ve bunlara bağlı kayıtları görür.
import { buildDemoDB, DEMO_PASSWORD, type DB } from './demoData';
import type { Backend, LoginResult, NewUser } from './backend';
import { LOCK_ATTEMPTS, LOCK_MINUTES } from './backend';
import type { AuditEntry, Profile, TableName, Tables } from './types';
import { ALL_TABLES, type TrashEntry } from './types';

const KEY = 'mass-demo-db-v2';
const SESSION = 'mass-demo-session';
const LOCKS = 'mass-demo-locks';
const TRASH = 'mass-demo-trash';

const CASE_CHILD: Partial<Record<TableName, true>> = {
  case_events: true, calendar_events: true, documents: true, enforcements: true, collections: true, seizures: true, counsel_fees: true,
};

export class DemoBackend implements Backend {
  mode = 'demo' as const;
  private db: DB;
  private passwords: Record<string, string>;
  private me: Profile | null = null;
  private files = new Map<string, ArrayBuffer>();
  private listeners = new Set<(t: TableName) => void>();

  constructor() {
    const saved = localStorage.getItem(KEY);
    this.db = saved ? JSON.parse(saved) : buildDemoDB();
    this.passwords = JSON.parse(localStorage.getItem(KEY + '-pw') || '{}');
  }

  private persist() {
    localStorage.setItem(KEY, JSON.stringify(this.db));
    localStorage.setItem(KEY + '-pw', JSON.stringify(this.passwords));
  }

  private audit(e: Omit<AuditEntry, 'id' | 'at' | 'user_id'>) {
    if (!this.me) return;
    this.db.audit_log.push({ id: crypto.randomUUID(), at: new Date().toISOString(), user_id: this.me.id, ...e });
  }

  async restore() {
    const id = localStorage.getItem(SESSION) || sessionStorage.getItem(SESSION);
    this.me = this.db.profiles.find((p) => p.id === id && p.active) ?? null;
    return this.me;
  }

  async signIn(username: string, password: string, remember: boolean): Promise<LoginResult> {
    const u = username.trim().toLowerCase();
    const locks = JSON.parse(localStorage.getItem(LOCKS) || '{}');
    const l = locks[u] ?? { fails: 0, until: 0 };
    if (l.until > Date.now()) {
      const mins = Math.ceil((l.until - Date.now()) / 60000);
      return { ok: false, error: `Hesap kilitli. ${mins} dakika sonra tekrar deneyin.` };
    }
    const p = this.db.profiles.find((x) => x.username === u);
    const pw = p ? this.passwords[p.id] ?? DEMO_PASSWORD : null;
    if (!p || !p.active || pw !== password) {
      l.fails += 1;
      if (l.fails >= LOCK_ATTEMPTS) { l.until = Date.now() + LOCK_MINUTES * 60000; l.fails = 0; }
      locks[u] = l;
      localStorage.setItem(LOCKS, JSON.stringify(locks));
      if (l.until > Date.now()) return { ok: false, error: `${LOCK_ATTEMPTS} hatalı deneme. Hesap ${LOCK_MINUTES} dakika kilitlendi.` };
      return { ok: false, error: `Kullanıcı adı veya şifre hatalı. (${LOCK_ATTEMPTS - l.fails} deneme hakkı kaldı)` };
    }
    delete locks[u];
    localStorage.setItem(LOCKS, JSON.stringify(locks));
    this.me = p;
    (remember ? localStorage : sessionStorage).setItem(SESSION, p.id);
    this.audit({ action: 'login', table_name: 'auth', summary: 'Giriş yapıldı' });
    this.persist();
    return { ok: true, profile: p };
  }

  async signOut() {
    localStorage.removeItem(SESSION);
    sessionStorage.removeItem(SESSION);
    this.me = null;
  }

  async verifyPassword(password: string) {
    return !!this.me && (this.passwords[this.me.id] ?? DEMO_PASSWORD) === password;
  }

  async changePassword(newPassword: string) {
    if (this.me) { this.passwords[this.me.id] = newPassword; this.persist(); }
  }

  private visibleCaseIds(): Set<string> {
    const me = this.me!;
    return new Set(this.db.case_access.filter((a) => a.user_id === me.id).map((a) => a.case_id));
  }

  canEdit(caseId: string) {
    return this.db.case_access.some((a) => a.case_id === caseId && a.user_id === this.me?.id && a.level === 'edit');
  }

  async loadAll(): Promise<DB> {
    if (!this.me) throw new Error('Oturum yok');
    const vis = this.visibleCaseIds();
    const docIds = new Set(this.db.documents.filter((d) => vis.has(d.case_id)).map((d) => d.id));
    const finance = this.me.role === 'ortak' || this.me.role === 'avukat';
    const out = {} as DB;
    for (const t of ALL_TABLES) {
      let rows: any[] = this.db[t];
      if (t === 'cases') rows = rows.filter((c) => vis.has(c.id));
      else if (t === 'case_access') rows = rows.filter((a) => vis.has(a.case_id));
      else if (CASE_CHILD[t]) rows = rows.filter((r) => !r.case_id || vis.has(r.case_id));
      else if (t === 'ledger') rows = rows.filter((r) => !r.case_id || vis.has(r.case_id));
      else if (t === 'document_versions') rows = rows.filter((r) => docIds.has(r.document_id));
      else if (t === 'fee_agreements') rows = finance ? rows.filter((r) => !r.case_id || vis.has(r.case_id)) : [];
      else if (t === 'invoices') {
        const ag = new Set((out.fee_agreements ?? []).map((a) => a.id));
        rows = finance ? rows.filter((r) => !r.agreement_id || ag.has(r.agreement_id)) : [];
      }
      (out as any)[t] = structuredClone(rows);
    }
    out.audit_log = [];
    return out;
  }

  private caseIdOf(table: TableName, row: any): string | null {
    if (table === 'cases') return row.id;
    if (table === 'document_versions') return this.db.documents.find((d) => d.id === row.document_id)?.case_id ?? null;
    return row.case_id ?? null;
  }

  private checkWrite(table: TableName, row: any) {
    const cid = this.caseIdOf(table, row);
    if (table === 'cases' && !this.db.cases.some((c) => c.id === row.id)) return; // yeni dosya
    if (cid && !this.canEdit(cid)) throw new Error('Bu dosyada düzenleme yetkiniz yok.');
    if (['holidays', 'deadline_types', 'interest_rates', 'profiles'].includes(table) && !this.me?.is_admin && this.me?.role !== 'ortak')
      throw new Error('Bu ayarı yalnızca ortaklar değiştirebilir.');
  }

  async insert<K extends TableName>(table: K, row: Partial<Tables[K]>): Promise<Tables[K]> {
    const rec: any = { id: crypto.randomUUID(), created_by: this.me?.id, created_at: new Date().toISOString(), ...row };
    this.checkWrite(table, rec);
    (this.db[table] as any[]).push(rec);
    if (table === 'cases') {
      this.db.case_access.push({ id: crypto.randomUUID(), case_id: rec.id, user_id: this.me!.id, level: 'edit' });
      if (rec.responsible_id && rec.responsible_id !== this.me!.id)
        this.db.case_access.push({ id: crypto.randomUUID(), case_id: rec.id, user_id: rec.responsible_id, level: 'edit' });
    }
    this.audit({ action: 'insert', table_name: table, row_id: rec.id, case_id: this.caseIdOf(table, rec), summary: rec.title ?? rec.name ?? rec.description ?? null });
    this.persist();
    this.emit(table);
    return structuredClone(rec);
  }

  async update<K extends TableName>(table: K, id: string, patch: Partial<Tables[K]>) {
    const rows = this.db[table] as any[];
    const i = rows.findIndex((r) => r.id === id);
    if (i < 0) throw new Error('Kayıt bulunamadı');
    this.checkWrite(table, rows[i]);
    rows[i] = { ...rows[i], ...patch };
    this.audit({ action: 'update', table_name: table, row_id: id, case_id: this.caseIdOf(table, rows[i]), summary: Object.keys(patch).join(', ') });
    this.persist();
    this.emit(table);
  }

  async remove(table: TableName, id: string) {
    const rows = this.db[table] as any[];
    const i = rows.findIndex((r) => r.id === id);
    if (i < 0) return;
    this.checkWrite(table, rows[i]);
    if ((table === 'cases' || table === 'clients') && this.me?.role !== 'ortak') throw new Error('Silme işlemini yalnızca ortaklar yapabilir.');
    if (table === 'clients' && this.db.cases.some((c) => c.client_id === id))
      throw new Error('Müvekkilin dosyaları var. Önce dosyaları silin ya da başka müvekkile taşıyın.');
    const before = JSON.parse(JSON.stringify(this.db));
    const [old] = rows.splice(i, 1);
    this.cascade(table, id);
    // Çöp kutusu: bu silmede kaybolan bütün satırlar (zincirleme silinenler dahil)
    const lost: Record<string, any[]> = {};
    let count = 0;
    for (const t of ALL_TABLES) {
      const now = new Set((this.db[t] as any[]).map((r) => JSON.stringify(r)));
      const gone = (before[t] as any[]).filter((r) => !now.has(JSON.stringify(r)));
      if (gone.length) { lost[t] = gone; count += gone.length; }
    }
    this.trash.unshift({ tx: Date.now(), at: new Date().toISOString(), user_id: this.me!.id, table_name: table, summary: old.title ?? old.name ?? old.description ?? old.esas_no ?? null, case_id: this.caseIdOf(table, old), row_count: count, restored_at: null, rows: lost });
    localStorage.setItem(TRASH, JSON.stringify(this.trash));
    this.audit({ action: 'delete', table_name: table, row_id: id, case_id: this.caseIdOf(table, old), summary: old.title ?? old.name ?? old.description ?? null });
    this.persist();
    this.emit(table);
  }

  /** Supabase'deki ON DELETE CASCADE / SET NULL kurallarının karşılığı */
  private cascade(table: TableName, id: string) {
    const db = this.db as any;
    const drop = (t: TableName, f: (r: any) => boolean) => { db[t] = db[t].filter((r: any) => !f(r)); };
    if (table === 'cases') {
      const docs = this.db.documents.filter((d) => d.case_id === id).map((d) => d.id);
      drop('document_versions', (v) => docs.includes(v.document_id));
      for (const t of ['case_access', 'case_events', 'calendar_events', 'documents', 'enforcements', 'collections', 'seizures', 'counsel_fees'] as TableName[]) drop(t, (r) => r.case_id === id);
      for (const t of ['ledger', 'fee_agreements'] as TableName[]) db[t].forEach((r: any) => { if (r.case_id === id) r.case_id = null; });
      db.inbox_documents.forEach((r: any) => { if (r.suggested_case_id === id) r.suggested_case_id = null; });
    }
    if (table === 'clients') {
      const ags = this.db.fee_agreements.filter((a) => a.client_id === id).map((a) => a.id);
      drop('invoices', (r) => r.client_id === id || ags.includes(r.agreement_id));
      for (const t of ['powers_of_attorney', 'ledger', 'fee_agreements'] as TableName[]) drop(t, (r) => r.client_id === id);
    }
    if (table === 'documents') drop('document_versions', (v) => v.document_id === id);
    if (table === 'fee_agreements') drop('invoices', (r) => r.agreement_id === id);
  }

  async logOpen(caseId: string) {
    this.audit({ action: 'open', table_name: 'cases', row_id: caseId, case_id: caseId, summary: 'Dosya açıldı' });
    this.persist();
  }

  async logExport(summary: string, caseId?: string | null) {
    this.audit({ action: 'export', table_name: 'export', case_id: caseId ?? null, summary });
    this.persist();
  }

  async listAudit(limit: number) {
    if (this.me?.role !== 'ortak') return [];
    return [...this.db.audit_log].sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit);
  }

  async upload(path: string, data: ArrayBuffer) {
    this.files.set(path, data);
  }

  async download(path: string) {
    const f = this.files.get(path);
    if (!f && path.startsWith('demo/')) return demoPdf(path);
    if (!f) throw new Error('Demo modunda yalnızca bu oturumda yüklenen dosyalar açılabilir.');
    return f;
  }

  async removeFile(path: string) {
    this.files.delete(path);
  }

  private requireAdmin() {
    if (!this.me?.is_admin) throw new Error('Bu işlem için yönetici yetkisi gerekir.');
  }

  async createUser(u: NewUser) {
    this.requireAdmin();
    if (this.db.profiles.some((p) => p.username === u.username)) throw new Error('Bu kullanıcı adı kullanılıyor.');
    const id = crypto.randomUUID();
    this.db.profiles.push({ id, username: u.username, full_name: u.full_name, role: u.role, is_admin: u.is_admin, active: true });
    this.passwords[id] = u.password;
    this.audit({ action: 'insert', table_name: 'profiles', row_id: id, summary: `Kullanıcı eklendi: ${u.username}` });
    this.persist();
    this.emit('profiles');
  }

  async updateUser(id: string, patch: Partial<Profile>) {
    this.requireAdmin();
    const p = this.db.profiles.find((x) => x.id === id);
    if (p) Object.assign(p, patch);
    this.audit({ action: 'update', table_name: 'profiles', row_id: id, summary: Object.keys(patch).join(', ') });
    this.persist();
    this.emit('profiles');
  }

  async resetPassword(id: string, password: string) {
    this.requireAdmin();
    this.passwords[id] = password;
    this.audit({ action: 'update', table_name: 'profiles', row_id: id, summary: 'Şifre sıfırlandı' });
    this.persist();
  }

  async deleteUser(id: string) {
    this.requireAdmin();
    if (id === this.me!.id) throw new Error('Kendinizi silemezsiniz.');
    const n = this.db.cases.filter((c) => c.responsible_id === id).length;
    if (n) throw new Error(`Kullanıcı ${n} dosyanın sorumlusu. Önce bu dosyaların sorumlusunu değiştirin ya da kullanıcıyı pasif yapın.`);
    const u = this.db.profiles.find((p) => p.id === id);
    this.db.profiles = this.db.profiles.filter((p) => p.id !== id);
    this.db.case_access = this.db.case_access.filter((a) => a.user_id !== id);
    this.audit({ action: 'delete', table_name: 'profiles', row_id: id, summary: `Kullanıcı silindi: ${u?.username}` });
    this.persist();
    this.emit('profiles');
  }

  private trash: (TrashEntry & { rows: Record<string, any[]> })[] = JSON.parse(localStorage.getItem(TRASH) || '[]');

  async trashList(): Promise<TrashEntry[]> {
    if (this.me?.role !== 'ortak') throw new Error('Çöp kutusunu yalnızca ortaklar görebilir');
    return this.trash.map(({ rows: _r, ...e }) => e);
  }

  async restoreDeleted(tx: number) {
    if (this.me?.role !== 'ortak') throw new Error('Geri yüklemeyi yalnızca ortaklar yapabilir');
    const e = this.trash.find((x) => x.tx === tx);
    if (!e) throw new Error('Kayıt bulunamadı');
    let n = 0;
    for (const [t, rows] of Object.entries(e.rows)) {
      const cur = (this.db as any)[t] as any[];
      for (const r of rows) {
        const j = cur.findIndex((x) => x.id === r.id);
        if (j < 0) { cur.push(r); n++; }
        else if (t === 'ledger' || t === 'fee_agreements' || t === 'inbox_documents') cur[j] = { ...cur[j], ...r };
      }
      this.emit(t as TableName);
    }
    e.restored_at = new Date().toISOString();
    localStorage.setItem(TRASH, JSON.stringify(this.trash));
    this.persist();
    return n;
  }

  async purgeDeleted(tx: number) {
    if (this.me?.role !== 'ortak') throw new Error('Kalıcı silmeyi yalnızca ortaklar yapabilir');
    const e = this.trash.find((x) => x.tx === tx);
    if (e?.restored_at) throw new Error('Bu kayıt geri yüklenmiş durumda; kalıcı silmek için önce kaydı uygulamadan silin.');
    this.trash = this.trash.filter((x) => x.tx !== tx);
    localStorage.setItem(TRASH, JSON.stringify(this.trash));
  }

  async flushPurges() {}

  async backupSnapshot() {
    this.requireAdmin();
    return { format: 'mass-hukuk-yedek' as const, version: 1, taken_at: new Date().toISOString(), tables: JSON.parse(JSON.stringify(this.db)) };
  }

  async restoreSnapshot(tables: Record<string, any[]>) {
    this.requireAdmin();
    const report: Record<string, { eklenen: number; zaten_var_veya_atlanan: number }> = {};
    for (const t of ALL_TABLES) {
      if (t === 'profiles') continue;
      const cur = (this.db as any)[t] as any[];
      const ids = new Set(cur.map((r) => r.id));
      let a = 0, k = 0;
      for (const r of tables[t] ?? []) { if (ids.has(r.id)) k++; else { cur.push(r); a++; } }
      report[t] = { eklenen: a, zaten_var_veya_atlanan: k };
      this.emit(t);
    }
    this.persist();
    return report;
  }

  async adminUserAccess(userId: string) {
    this.requireAdmin();
    return this.db.case_access.filter((a) => a.user_id === userId).map(({ case_id, level }) => ({ case_id, level }));
  }

  async adminCaseIndex() {
    this.requireAdmin();
    return this.db.cases.map((c) => ({
      id: c.id, court: c.court, esas_no: c.esas_no, responsible_id: c.responsible_id,
      client_name: this.db.clients.find((k) => k.id === c.client_id)?.name ?? '',
    }));
  }

  async adminCaseAccess(caseId: string) {
    this.requireAdmin();
    return this.db.case_access.filter((a) => a.case_id === caseId).map(({ user_id, level }) => ({ user_id, level }));
  }

  async setCaseAccess(caseId: string, userId: string, level: 'edit' | 'view' | 'none') {
    if (!this.me?.is_admin && !this.canEdit(caseId)) throw new Error('Yetki vermek için dosyada düzenleme yetkiniz olmalı.');
    this.db.case_access = this.db.case_access.filter((a) => !(a.case_id === caseId && a.user_id === userId));
    if (level !== 'none') this.db.case_access.push({ id: crypto.randomUUID(), case_id: caseId, user_id: userId, level });
    this.audit({ action: 'update', table_name: 'case_access', case_id: caseId, summary: `${this.db.profiles.find((p) => p.id === userId)?.full_name}: ${level}` });
    this.persist();
    this.emit('case_access');
  }

  private emit(t: TableName) {
    this.listeners.forEach((l) => l(t));
  }

  subscribe(onChange: (t: TableName) => void) {
    this.listeners.add(onChange);
    return () => this.listeners.delete(onChange);
  }

  /** Demo verisini sıfırla */
  reset() {
    localStorage.removeItem(KEY);
    localStorage.removeItem(KEY + '-pw');
    this.db = buildDemoDB();
    this.passwords = {};
  }
}

/** Demo kayıtları için tek sayfalık örnek PDF üretir. */
function demoPdf(label: string): ArrayBuffer {
  const text = `MASS Hukuk demo belgesi (${label})`;
  const stream = `BT /F1 14 Tf 72 760 Td (${text}) Tj ET`;
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let out = '%PDF-1.4\n';
  const offs: number[] = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new TextEncoder().encode(out).buffer as ArrayBuffer;
}
