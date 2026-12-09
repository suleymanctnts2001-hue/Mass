import { useEffect, useState } from 'react';
import { useApp } from '../store';
import { ROLE_LABEL, type Profile, type Role } from '../lib/types';
import { fixedHolidays, unitLabel, type DeadlineType } from '../lib/deadlines';
import { fmt, dayName } from '../lib/dates';
import { Empty, Field, Modal, num, useForm } from '../components/ui';
import { native } from '../lib/native';

type Tab = 'account' | 'users' | 'access' | 'holidays' | 'types' | 'rates' | 'backup';

export function Settings() {
  const { me } = useApp();
  const [tab, setTab] = useState<Tab>('account');
  const tabs: [Tab, string, boolean][] = [
    ['account', 'Hesabım', true], ['users', 'Kullanıcılar', me.is_admin], ['access', 'Dosya yetkileri', me.is_admin],
    ['holidays', 'Tatiller', true], ['types', 'Süre türleri', true], ['rates', 'Faiz oranları', true], ['backup', 'Yedek', me.role === 'ortak'],
  ];
  return (
    <>
      <div className="page-head"><h1>Ayarlar</h1></div>
      <div className="card">
        <div className="tabs">{tabs.filter((t) => t[2]).map(([k, l]) => <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>
        <div style={{ padding: 24 }}>
          {tab === 'account' && <Account />}
          {tab === 'users' && <Users />}
          {tab === 'access' && <AccessAdmin />}
          {tab === 'holidays' && <Holidays />}
          {tab === 'types' && <Types />}
          {tab === 'rates' && <Rates />}
          {tab === 'backup' && <Backup />}
        </div>
      </div>
    </>
  );
}

function Account() {
  const app = useApp();
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [ver, setVer] = useState('');
  useEffect(() => { native.version().then(setVer); }, []);
  return (
    <div style={{ maxWidth: 460 }}>
      <div className="kv mb">
        <div><div className="k">Kullanıcı adı</div><div className="v strong">{app.me.username}</div></div>
        <div><div className="k">Rol</div><div className="v strong">{ROLE_LABEL[app.me.role]}{app.me.is_admin ? ' · yönetici' : ''}</div></div>
        <div><div className="k">Sürüm</div><div className="v">{ver}</div></div>
        <div><div className="k">Bağlantı</div><div className="v">{app.backend.mode === 'demo' ? 'Demo (yerel)' : 'Supabase · şifreli'}</div></div>
      </div>
      <h3>Şifre değiştir</h3>
      <Field label="Yeni şifre"><input type="password" value={a} onChange={(e) => setA(e.target.value)} autoComplete="new-password" /></Field>
      <Field label="Yeni şifre (tekrar)"><input type="password" value={b} onChange={(e) => setB(e.target.value)} autoComplete="new-password" /></Field>
      <button className="btn primary" disabled={!a || a !== b} onClick={() => {
        if (a.length < 10) return app.toast('Şifre en az 10 karakter olmalı.', true);
        app.run(() => app.backend.changePassword(a), 'Şifre değiştirildi').then(() => { setA(''); setB(''); });
      }}>Şifreyi değiştir</button>
    </div>
  );
}

function Users() {
  const app = useApp();
  const [edit, setEdit] = useState<Profile | 'new' | null>(null);
  return (
    <>
      <div className="between mb"><div className="sub">Kullanıcıları yalnızca yönetici ekler. Pasif kullanıcı giriş yapamaz; kayıtları silinmez.</div><button className="btn primary" onClick={() => setEdit('new')}>+ Kullanıcı ekle</button></div>
      <table className="t">
        <thead><tr><th>Ad soyad</th><th>Kullanıcı adı</th><th>Rol</th><th>Yönetici</th><th>Durum</th><th></th></tr></thead>
        <tbody>{app.db.profiles.map((p) => (
          <tr key={p.id}><td>{p.full_name}</td><td>{p.username}</td><td>{ROLE_LABEL[p.role]}</td><td>{p.is_admin ? 'Evet' : ''}</td>
            <td>{p.active ? <span className="pill green">Etkin</span> : <span className="pill grey">Pasif</span>}</td>
            <td className="r"><button className="btn sm" onClick={() => setEdit(p)}>Düzenle</button></td></tr>
        ))}</tbody>
      </table>
      <div className="notice mt">
        <b>Roller:</b> Ortak — her şey, işlem kaydı ve ayarlar · Avukat — kendisine açık dosyalar ve ücret bilgileri · Stajyer — kendisine açık dosyalar, ücret bilgisi görmez · Kâtip — kendisine açık dosyalarda evrak ve masraf işlemleri, dosya açamaz, ücret bilgisi görmez. Dosya içeriğine erişim her durumda dosya bazlı yetkiyle sınırlıdır.
      </div>
      {edit && <UserModal user={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </>
  );
}

function UserModal({ user, onClose }: { user: Profile | null; onClose(): void }) {
  const app = useApp();
  const { v, bind } = useForm<any>(user ? { ...user, password: '' } : { username: '', full_name: '', role: 'avukat', is_admin: false, active: true, password: '' });
  const save = async () => {
    if (!user) {
      if (!/^[a-z0-9._-]{3,32}$/.test(v.username)) return app.toast('Kullanıcı adı 3-32 karakter: küçük harf, rakam, nokta, tire.', true);
      if (String(v.password).length < 10) return app.toast('Şifre en az 10 karakter olmalı.', true);
      const ok = await app.run(async () => { await app.backend.createUser({ username: v.username, full_name: v.full_name, role: v.role as Role, is_admin: !!v.is_admin, password: v.password }); return true; }, 'Kullanıcı eklendi');
      if (ok) onClose();
    } else {
      const ok = await app.run(async () => {
        await app.backend.updateUser(user.id, { full_name: v.full_name, role: v.role, is_admin: !!v.is_admin, active: !!v.active });
        if (v.password) {
          if (String(v.password).length < 10) throw new Error('Şifre en az 10 karakter olmalı.');
          await app.backend.resetPassword(user.id, v.password);
        }
        return true;
      }, 'Kullanıcı güncellendi');
      if (ok) onClose();
    }
  };
  return (
    <Modal title={user ? user.full_name : 'Yeni kullanıcı'} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Vazgeç</button><button className="btn primary" onClick={save}>Kaydet</button></>}>
      <div className="row2">
        <Field label="Ad soyad"><input {...bind('full_name')} /></Field>
        <Field label="Kullanıcı adı"><input {...bind('username')} disabled={!!user} placeholder="ahmet" /></Field>
      </div>
      <div className="row2">
        <Field label="Rol"><select {...bind('role')}>{Object.entries(ROLE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <Field label={user ? 'Yeni şifre (değiştirmek için)' : 'İlk şifre'}><input type="password" {...bind('password')} autoComplete="new-password" /></Field>
      </div>
      <label className="chk"><input type="checkbox" checked={!!v.is_admin} onChange={bind('is_admin').onChange} /> Yönetici (kullanıcı ekler, yetki dağıtır)</label>
      {user && <label className="chk"><input type="checkbox" checked={!!v.active} onChange={bind('active').onChange} /> Etkin</label>}
    </Modal>
  );
}

function AccessAdmin() {
  const app = useApp();
  const [idx, setIdx] = useState<Awaited<ReturnType<typeof app.backend.adminCaseIndex>> | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [acc, setAcc] = useState<{ user_id: string; level: string }[]>([]);
  const [q, setQ] = useState('');
  useEffect(() => { app.backend.adminCaseIndex().then(setIdx).catch((e) => app.toast(e.message, true)); }, []); // eslint-disable-line
  useEffect(() => { if (sel) app.backend.adminCaseAccess(sel).then(setAcc); }, [sel, app.db.case_access]); // eslint-disable-line

  const set = async (uid: string, level: 'edit' | 'view' | 'none') => {
    await app.run(() => app.backend.setCaseAccess(sel!, uid, level), 'Yetki güncellendi');
    setAcc(await app.backend.adminCaseAccess(sel!));
  };
  const rows = (idx ?? []).filter((c) => !q || `${c.court} ${c.esas_no} ${c.client_name}`.toLocaleLowerCase('tr').includes(q.toLocaleLowerCase('tr')));
  return (
    <div className="grid-main" style={{ gridTemplateColumns: 'minmax(0,1fr) 380px' }}>
      <div>
        <div className="sub mb">Yönetici, yetki dağıtmak için tüm dosyaların künyesini görür; içeriğini yalnızca kendisine yetki verilmişse görür.</div>
        <input className="inp mb" placeholder="Ara…" value={q} onChange={(e) => setQ(e.target.value)} />
        <div style={{ maxHeight: 480, overflow: 'auto', border: '1px solid var(--line)', borderRadius: 8 }}>
          <table className="t"><tbody>{rows.map((c) => (
            <tr key={c.id} className={`click ${sel === c.id ? 'sel' : ''}`} onClick={() => setSel(c.id)}><td>{c.court}<div className="sub">{c.esas_no} E.</div></td><td>{c.client_name}</td></tr>
          ))}</tbody></table>
        </div>
      </div>
      <div className="card pad">
        {sel ? app.db.profiles.filter((p) => p.active).map((p) => {
          const cur = acc.find((a) => a.user_id === p.id)?.level ?? 'none';
          return (
            <div key={p.id} className="between" style={{ padding: '6px 0' }}>
              <span>{p.full_name}</span>
              <select className="inp" style={{ width: 160, padding: '4px 8px' }} value={cur} onChange={(e) => set(p.id, e.target.value as any)}>
                <option value="edit">Düzenler</option><option value="view">Yalnızca görür</option><option value="none">Göremez</option>
              </select>
            </div>
          );
        }) : <Empty>Dosya seçin.</Empty>}
      </div>
    </div>
  );
}

function Holidays() {
  const app = useApp();
  const ortak = app.me.role === 'ortak';
  const years = [...new Set(app.db.holidays.map((h) => h.date.slice(0, 4)))].sort();
  const [year, setYear] = useState(app.today.slice(0, 4));
  const { v, bind, setV } = useForm<any>({ date: '', name: '', half_day: false });
  const list = app.db.holidays.filter((h) => h.date.startsWith(year)).sort((a, b) => a.date.localeCompare(b.date));
  const missingFixed = fixedHolidays(Number(year)).filter((f) => !list.some((h) => h.date === f.date));
  const hasBayram = list.some((h) => /Bayramı \d/.test(h.name) && /Ramazan|Kurban/.test(h.name));
  return (
    <>
      <div className="between mb">
        <div className="flex">{[...new Set([...years, String(Number(app.today.slice(0, 4)) + 1)])].map((y) => <button key={y} className={`chip ${y === year ? 'active' : ''}`} onClick={() => setYear(y)}>{y}</button>)}</div>
        {ortak && missingFixed.length > 0 && <button className="btn" onClick={() => app.run(async () => { for (const h of missingFixed) await app.backend.insert('holidays', h); }, 'Sabit tatiller eklendi')}>{year} sabit tatillerini ekle</button>}
      </div>
      {!hasBayram && <div className="alert amber mb">{year} için Ramazan ve Kurban Bayramı tarihleri girilmemiş. Diyanet takviminden ekleyin (arife günleri yarım gün).</div>}
      <table className="t">
        <thead><tr><th>Tarih</th><th>Gün</th><th>Tatil</th><th></th><th></th></tr></thead>
        <tbody>{list.map((h) => <tr key={h.id}><td>{fmt(h.date)}</td><td>{dayName(h.date)}</td><td>{h.name}</td><td>{h.half_day ? <span className="pill amber">Yarım gün</span> : ''}</td><td className="r">{ortak && <button className="btn sm ghost danger" onClick={() => app.remove('holidays', h.id, 'Silindi')}>Sil</button>}</td></tr>)}</tbody>
      </table>
      {ortak && (
        <div className="flex mt" style={{ alignItems: 'flex-end' }}>
          <Field label="Tarih"><input type="date" {...bind('date')} /></Field>
          <div style={{ flex: 1 }}><Field label="Ad"><input {...bind('name')} placeholder="Ramazan Bayramı 1. gün" /></Field></div>
          <label className="chk" style={{ marginBottom: 22 }}><input type="checkbox" checked={v.half_day} onChange={bind('half_day').onChange} /> Yarım gün</label>
          <button className="btn primary" style={{ marginBottom: 14 }} onClick={async () => { if (!v.date || !v.name) return; await app.insert('holidays', { date: v.date, name: v.name, half_day: !!v.half_day }, 'Eklendi'); setV({ date: '', name: '', half_day: false }); }}>Ekle</button>
        </div>
      )}
      <div className="fineprint">Adli tatil (20 Temmuz – 31 Ağustos) otomatik uygulanır. Hafta sonları iş günü sayılmaz.</div>
    </>
  );
}

function Types() {
  const app = useApp();
  const ortak = app.me.role === 'ortak';
  const [edit, setEdit] = useState<DeadlineType | 'new' | null>(null);
  const list = [...app.db.deadline_types].sort((a, b) => (a.sort ?? 100) - (b.sort ?? 100));
  const REG = { hmk: 'HMK (adli tatilde +1 hafta)', iik: 'İİK (adli tatil uygulanmaz)', cmk: 'CMK (adli tatilde +3 gün)', iyuk: 'İYUK (adli tatilde +7 gün)' };
  return (
    <>
      <div className="between mb"><div className="sub">Süre hesaplayıcıda görünen işlem türleri.</div>{ortak && <button className="btn primary" onClick={() => setEdit('new')}>+ Tür ekle</button>}</div>
      <table className="t">
        <thead><tr><th>İşlem</th><th>Süre</th><th>Dayanak</th><th>Usul</th><th></th></tr></thead>
        <tbody>{list.map((t) => <tr key={t.id}><td>{t.name}</td><td>{unitLabel(t.amount, t.unit)}</td><td>{t.law}</td><td>{REG[t.regime]}</td><td className="r">{ortak && <button className="btn sm" onClick={() => setEdit(t)}>Düzenle</button>}</td></tr>)}</tbody>
      </table>
      {edit && <TypeModal t={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </>
  );
}

function TypeModal({ t, onClose }: { t: DeadlineType | null; onClose(): void }) {
  const app = useApp();
  const { v, bind } = useForm<any>(t ?? { name: '', amount: 2, unit: 'hafta', law: '', regime: 'hmk', sort: 100 });
  const save = async () => {
    const row = { name: v.name, amount: Number(v.amount), unit: v.unit, law: v.law, regime: v.regime, sort: Number(v.sort) };
    if (t) await app.update('deadline_types', t.id, row, 'Kaydedildi'); else await app.insert('deadline_types', row, 'Eklendi');
    onClose();
  };
  return (
    <Modal title={t ? t.name : 'Yeni süre türü'} onClose={onClose} footer={<>{t && <button className="btn ghost danger" style={{ marginRight: 'auto' }} onClick={() => app.remove('deadline_types', t.id, 'Silindi').then(onClose)}>Sil</button>}<button className="btn primary" onClick={save}>Kaydet</button></>}>
      <Field label="İşlem adı"><input {...bind('name')} /></Field>
      <div className="row3">
        <Field label="Süre"><input type="number" min={1} {...bind('amount')} /></Field>
        <Field label="Birim"><select {...bind('unit')}><option value="gun">gün</option><option value="hafta">hafta</option><option value="ay">ay</option></select></Field>
        <Field label="Sıra"><input type="number" {...bind('sort')} /></Field>
      </div>
      <div className="row2">
        <Field label="Dayanak"><input {...bind('law')} placeholder="HMK 345" /></Field>
        <Field label="Usul"><select {...bind('regime')}><option value="hmk">HMK</option><option value="iik">İİK</option><option value="cmk">CMK</option><option value="iyuk">İYUK</option></select></Field>
      </div>
    </Modal>
  );
}

function Rates() {
  const app = useApp();
  const ortak = app.me.role === 'ortak';
  const { v, bind } = useForm<any>({ kind: 'ticari_avans', start_date: app.today, rate: '' });
  const list = [...app.db.interest_rates].sort((a, b) => a.kind.localeCompare(b.kind) || b.start_date.localeCompare(a.start_date));
  return (
    <>
      <div className="sub mb">Kapak hesabında takip sonrası faiz bu dönemsel oranlarla hesaplanır. Yasal faiz 3095 s. Kanun md. 1; ticari avans faizi TCMB avans işlemlerinde uygulanan oran (3095 s. K. md. 2/2). Yeni oran yürürlüğe girdiğinde başlangıç tarihiyle ekleyin.</div>
      {!app.db.interest_rates.some((r) => r.kind === 'ticari_avans') && <div className="alert amber mb">Ticari avans faizi oranı girilmemiş; bu faiz türündeki takiplerde faiz 0 hesaplanır.</div>}
      <table className="t">
        <thead><tr><th>Tür</th><th>Başlangıç</th><th className="r">Yıllık oran</th><th></th></tr></thead>
        <tbody>{list.map((r) => <tr key={r.id}><td>{r.kind === 'yasal' ? 'Yasal faiz' : 'Ticari avans faizi'}</td><td>{fmt(r.start_date)}</td><td className="r">%{r.rate.toLocaleString('tr-TR')}</td><td className="r">{ortak && <button className="btn sm ghost danger" onClick={() => app.remove('interest_rates', r.id, 'Silindi')}>Sil</button>}</td></tr>)}</tbody>
      </table>
      {ortak && (
        <div className="flex mt" style={{ alignItems: 'flex-end' }}>
          <Field label="Tür"><select {...bind('kind')}><option value="ticari_avans">Ticari avans faizi</option><option value="yasal">Yasal faiz</option></select></Field>
          <Field label="Başlangıç"><input type="date" {...bind('start_date')} /></Field>
          <Field label="Oran (%)"><input {...bind('rate')} /></Field>
          <button className="btn primary" style={{ marginBottom: 14 }} onClick={() => num(v.rate) > 0 && app.insert('interest_rates', { kind: v.kind, start_date: v.start_date, rate: num(v.rate) }, 'Oran eklendi')}>Ekle</button>
        </div>
      )}
    </>
  );
}

function Backup() {
  const app = useApp();
  const exportAll = async () => {
    const data = await app.backend.loadAll();
    const json = JSON.stringify({ exported_at: new Date().toISOString(), by: app.me.username, data }, null, 1);
    await native.saveFile(`mass-hukuk-yedek-${app.today}.json`, new TextEncoder().encode(json));
    app.backend.logExport('Tam veri yedeği alındı').catch(() => {});
  };
  return (
    <div style={{ maxWidth: 640 }}>
      <p>Sunucu tarafında Supabase otomatik günlük yedek alır (Pro planda 7 gün geriye; Point-in-Time Recovery eklentisiyle dakika bazında). Buradan ek olarak, size açık tüm kayıtların bir kopyasını bilgisayarınıza alabilirsiniz.</p>
      <div className="alert amber mb">Yedek dosyası kişisel veri içerir (KVKK). Şifreli bir diskte saklayın, e-postayla göndermeyin. Bu işlem işlem kaydına yazılır.</div>
      <button className="btn primary" onClick={exportAll}>Yedeği indir (JSON)</button>
      {app.backend.mode === 'demo' && (
        <div className="mt">
          <button className="btn danger" onClick={() => { if (confirm('Demo verisi sıfırlansın mı?')) { (app.backend as any).reset(); location.reload(); } }}>Demo verisini sıfırla</button>
        </div>
      )}
    </div>
  );
}
