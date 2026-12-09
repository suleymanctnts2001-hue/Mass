import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../store';
import { ROLE_LABEL, type Profile, type Role } from '../lib/types';
import { Empty, Field, Modal, useForm } from '../components/ui';

type Idx = { id: string; court: string; esas_no: string; responsible_id: string; client_name: string }[];
type Level = 'edit' | 'view' | 'none';

/** Yönetici ekranı: kullanıcı ekle / düzenle / sil ve yetki ver (kişi bazında ya da dosya bazında). */
export function Users() {
  const app = useApp();
  const [tab, setTab] = useState<'users' | 'cases'>('users');
  const [idx, setIdx] = useState<Idx | null>(null);
  useEffect(() => { app.backend.adminCaseIndex().then(setIdx).catch((e) => app.toast(e.message, true)); }, [app.db.cases.length]); // eslint-disable-line

  if (!app.me.is_admin) return <Empty>Bu ekran yalnızca yöneticiler içindir.</Empty>;
  return (
    <>
      <div className="page-head">
        <div><h1>Kullanıcılar ve yetkiler</h1><div className="subtitle">Kullanıcı ekleyin, rolünü ve şifresini değiştirin, hangi dosyaları görüp düzenleyebileceğini belirleyin.</div></div>
      </div>
      <div className="chips" style={{ marginTop: -8 }}>
        <button className={`chip ${tab === 'users' ? 'active' : ''}`} onClick={() => setTab('users')}>Kişiye göre</button>
        <button className={`chip ${tab === 'cases' ? 'active' : ''}`} onClick={() => setTab('cases')}>Dosyaya göre</button>
      </div>
      {tab === 'users' ? <ByUser idx={idx} /> : <ByCase idx={idx} />}
    </>
  );
}

function ByUser({ idx }: { idx: Idx | null }) {
  const app = useApp();
  const [sel, setSel] = useState<string>(app.db.profiles[0]?.id);
  const [edit, setEdit] = useState<Profile | 'new' | null>(null);
  const [acc, setAcc] = useState<Map<string, Level>>(new Map());
  const [q, setQ] = useState('');
  const user = app.db.profiles.find((p) => p.id === sel);

  const load = async (uid: string) => setAcc(new Map((await app.backend.adminUserAccess(uid)).map((a) => [a.case_id, a.level])));
  useEffect(() => { if (sel) load(sel).catch((e) => app.toast(e.message, true)); }, [sel, app.db.case_access]); // eslint-disable-line

  const set = async (caseId: string, level: Level) => {
    await app.run(() => app.backend.setCaseAccess(caseId, sel, level));
    await load(sel);
  };
  const bulk = async (level: Level, onlyRows: Idx) => {
    if (!confirm(`${user?.full_name} için ${onlyRows.length} dosyada yetki "${level === 'edit' ? 'Düzenler' : level === 'view' ? 'Yalnızca görür' : 'Göremez'}" yapılacak. Devam?`)) return;
    await app.run(async () => { for (const c of onlyRows) if (c.responsible_id !== sel) await app.backend.setCaseAccess(c.id, sel, level); }, 'Yetkiler güncellendi');
    await load(sel);
  };

  const rows = useMemo(() => (idx ?? []).filter((c) => !q || `${c.court} ${c.esas_no} ${c.client_name}`.toLocaleLowerCase('tr').includes(q.toLocaleLowerCase('tr'))), [idx, q]);
  const counts = { edit: [...acc.values()].filter((l) => l === 'edit').length, view: [...acc.values()].filter((l) => l === 'view').length };

  return (
    <div className="grid-main" style={{ gridTemplateColumns: '460px minmax(0,1fr)' }}>
      <div className="card" style={{ overflow: 'hidden' }}>
        <div className="card-head"><h2>Kullanıcılar</h2><button className="btn primary sm" onClick={() => setEdit('new')}>+ Kullanıcı ekle</button></div>
        <table className="t">
          <thead><tr><th>Ad soyad</th><th>Rol</th><th>Durum</th><th /></tr></thead>
          <tbody>{app.db.profiles.map((p) => (
            <tr key={p.id} className={`click ${p.id === sel ? 'sel' : ''}`} onClick={() => setSel(p.id)}>
              <td><div className="strong">{p.full_name}</div><div className="sub">{p.username}{p.is_admin ? ' · yönetici' : ''}</div></td>
              <td>{ROLE_LABEL[p.role]}</td>
              <td>{p.active ? <span className="pill green">Etkin</span> : <span className="pill grey">Pasif</span>}</td>
              <td className="r"><button className="btn sm" onClick={(e) => { e.stopPropagation(); setEdit(p); }}>Düzenle</button></td>
            </tr>
          ))}</tbody>
        </table>
        <div className="notice" style={{ margin: 16 }}>
          <b>Roller:</b> Ortak — her şey, işlem kaydı ve ayarlar · Avukat — kendisine açık dosyalar ve ücret bilgileri · Stajyer — kendisine açık dosyalar, ücret bilgisi görmez · Kâtip — kendisine açık dosyalarda evrak ve masraf işlemleri, dosya açamaz. Dosya içeriğine erişim her rolde aşağıdaki dosya yetkileriyle sınırlıdır.
        </div>
      </div>

      <div className="card">
        <div className="card-head">
          <div><h2>{user?.full_name} · dosya yetkileri</h2><div className="sub mt-s">{counts.edit} dosyada düzenler · {counts.view} dosyada yalnızca görür · diğerlerini göremez</div></div>
        </div>
        <div className="flex" style={{ padding: '0 24px 14px', flexWrap: 'wrap' }}>
          <input className="inp" style={{ width: 280 }} placeholder="Dosya, mahkeme, müvekkil ara…" value={q} onChange={(e) => setQ(e.target.value)} />
          <span className="sub">{q ? 'Listelenenlere' : 'Tümüne'}:</span>
          <button className="btn sm" onClick={() => bulk('edit', rows)}>Düzenler</button>
          <button className="btn sm" onClick={() => bulk('view', rows)}>Yalnızca görür</button>
          <button className="btn sm danger" onClick={() => bulk('none', rows)}>Göremez</button>
        </div>
        <div style={{ maxHeight: 560, overflow: 'auto', borderTop: '1px solid var(--line)' }}>
          <table className="t">
            <tbody>{rows.map((c) => {
              const lvl = acc.get(c.id) ?? 'none';
              const resp = c.responsible_id === sel;
              return (
                <tr key={c.id}>
                  <td>{c.court}<div className="sub">{c.esas_no} E.</div></td>
                  <td>{c.client_name}</td>
                  <td className="r">
                    {resp ? <span className="txt-green">Sorumlu · düzenler</span> : (
                      <select className="inp" style={{ width: 160, padding: '4px 8px', color: lvl === 'none' ? 'var(--muted)' : undefined }} value={lvl} onChange={(e) => set(c.id, e.target.value as Level)}>
                        <option value="edit">Düzenler</option><option value="view">Yalnızca görür</option><option value="none">Göremez</option>
                      </select>
                    )}
                  </td>
                </tr>
              );
            })}</tbody>
          </table>
          {idx === null && <Empty>Yükleniyor…</Empty>}
        </div>
      </div>
      {edit && <UserModal user={edit === 'new' ? null : edit} onClose={() => setEdit(null)} onCreated={(id) => id && setSel(id)} />}
    </div>
  );
}

function ByCase({ idx }: { idx: Idx | null }) {
  const app = useApp();
  const [sel, setSel] = useState<string | null>(null);
  const [acc, setAcc] = useState<{ user_id: string; level: string }[]>([]);
  const [q, setQ] = useState('');
  useEffect(() => { if (sel) app.backend.adminCaseAccess(sel).then(setAcc); }, [sel, app.db.case_access]); // eslint-disable-line
  const set = async (uid: string, level: Level) => {
    await app.run(() => app.backend.setCaseAccess(sel!, uid, level), 'Yetki güncellendi');
    setAcc(await app.backend.adminCaseAccess(sel!));
  };
  const rows = (idx ?? []).filter((c) => !q || `${c.court} ${c.esas_no} ${c.client_name}`.toLocaleLowerCase('tr').includes(q.toLocaleLowerCase('tr')));
  const selCase = idx?.find((c) => c.id === sel);
  return (
    <div className="grid-main" style={{ gridTemplateColumns: 'minmax(0,1fr) 420px' }}>
      <div className="card" style={{ overflow: 'hidden' }}>
        <div style={{ padding: 16 }}><input className="inp" placeholder="Dosya ara…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <div style={{ maxHeight: 600, overflow: 'auto' }}>
          <table className="t"><tbody>{rows.map((c) => (
            <tr key={c.id} className={`click ${sel === c.id ? 'sel' : ''}`} onClick={() => setSel(c.id)}><td>{c.court}<div className="sub">{c.esas_no} E.</div></td><td>{c.client_name}</td></tr>
          ))}</tbody></table>
        </div>
      </div>
      <div className="card pad">
        {selCase ? <>
          <h2 className="mb">{selCase.court} · {selCase.esas_no} E.</h2>
          {app.db.profiles.filter((p) => p.active).map((p) => {
            const cur = acc.find((a) => a.user_id === p.id)?.level ?? 'none';
            return (
              <div key={p.id} className="between" style={{ padding: '6px 0' }}>
                <span>{p.full_name} <span className="sub">· {ROLE_LABEL[p.role]}</span></span>
                {p.id === selCase.responsible_id ? <span className="txt-green">Sorumlu · düzenler</span> : (
                  <select className="inp" style={{ width: 160, padding: '4px 8px' }} value={cur} onChange={(e) => set(p.id, e.target.value as Level)}>
                    <option value="edit">Düzenler</option><option value="view">Yalnızca görür</option><option value="none">Göremez</option>
                  </select>
                )}
              </div>
            );
          })}
          <div className="notice mt">Yönetici tüm dosyaların yalnızca künyesini görür; içeriği görmek için kendine de yetki vermesi gerekir. Her değişiklik işlem kaydına yazılır.</div>
        </> : <Empty>Soldan bir dosya seçin.</Empty>}
      </div>
    </div>
  );
}

function UserModal({ user, onClose, onCreated }: { user: Profile | null; onClose(): void; onCreated?(id?: string): void }) {
  const app = useApp();
  const { v, bind } = useForm<any>(user ? { ...user, password: '' } : { username: '', full_name: '', role: 'avukat', is_admin: false, active: true, password: '' });
  const save = async () => {
    if (!v.full_name?.trim()) return app.toast('Ad soyad girin.', true);
    if (!user) {
      if (!/^[a-z0-9._-]{3,32}$/.test(v.username)) return app.toast('Kullanıcı adı 3-32 karakter: küçük harf, rakam, nokta, tire.', true);
      if (String(v.password).length < 10) return app.toast('Şifre en az 10 karakter olmalı.', true);
      const ok = await app.run(async () => { await app.backend.createUser({ username: v.username, full_name: v.full_name.trim(), role: v.role as Role, is_admin: !!v.is_admin, password: v.password }); return true; }, 'Kullanıcı eklendi');
      if (ok) { onCreated?.(app.db.profiles.find((p) => p.username === v.username)?.id); onClose(); }
    } else {
      const ok = await app.run(async () => {
        await app.backend.updateUser(user.id, { full_name: v.full_name.trim(), role: v.role, is_admin: !!v.is_admin, active: !!v.active });
        if (v.password) {
          if (String(v.password).length < 10) throw new Error('Şifre en az 10 karakter olmalı.');
          await app.backend.resetPassword(user.id, v.password);
        }
        return true;
      }, 'Kullanıcı güncellendi');
      if (ok) onClose();
    }
  };
  const del = async () => {
    if (!user) return;
    if (!confirm(`${user.full_name} kalıcı olarak silinecek. Eklediği kayıtlar kalır, işlem kaydındaki geçmişi korunur. Emin misiniz?`)) return;
    const ok = await app.run(async () => { await app.backend.deleteUser(user.id); return true; }, 'Kullanıcı silindi');
    if (ok) onClose();
  };
  return (
    <Modal title={user ? user.full_name : 'Yeni kullanıcı'} onClose={onClose} footer={<>
      {user && user.id !== app.me.id && <button className="btn ghost danger" style={{ marginRight: 'auto' }} onClick={del}>Kullanıcıyı sil</button>}
      <button className="btn" onClick={onClose}>Vazgeç</button><button className="btn primary" onClick={save}>Kaydet</button></>}>
      <div className="row2">
        <Field label="Ad soyad"><input {...bind('full_name')} autoFocus /></Field>
        <Field label="Kullanıcı adı"><input {...bind('username')} disabled={!!user} placeholder="ahmet" /></Field>
      </div>
      <div className="row2">
        <Field label="Rol"><select {...bind('role')}>{Object.entries(ROLE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <Field label={user ? 'Yeni şifre (değiştirmek için)' : 'İlk şifre (en az 10 karakter)'}><input type="password" {...bind('password')} autoComplete="new-password" /></Field>
      </div>
      <label className="chk"><input type="checkbox" checked={!!v.is_admin} onChange={bind('is_admin').onChange} /> Yönetici (kullanıcı ekler, yetki dağıtır)</label>
      {user && <label className="chk"><input type="checkbox" checked={!!v.active} onChange={bind('active').onChange} disabled={user.id === app.me.id} /> Etkin (pasif kullanıcı giriş yapamaz)</label>}
      {!user && <div className="notice">Yeni kullanıcı hiçbir dosyayı göremez. Kaydettikten sonra sağdaki listeden dosya yetkisi verin.</div>}
    </Modal>
  );
}
