import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getBackend, type Backend } from './lib/backend';
import type { DB } from './lib/demoData';
import type { Profile } from './lib/types';
import { ROLE_LABEL, calKindLabel } from './lib/types';
import { AppProvider, useApp, type Page } from './store';
import { Login } from './pages/Login';
import { Dashboard } from './pages/Dashboard';
import { Clients } from './pages/Clients';
import { Cases } from './pages/Cases';
import { CaseDetail } from './pages/CaseDetail';
import { CalendarPage } from './pages/Calendar';
import { Finance } from './pages/Finance';
import { Documents } from './pages/Documents';
import { Enforcement } from './pages/Enforcement';
import { Reports } from './pages/Reports';
import { Settings } from './pages/Settings';
import { AuditLog } from './pages/AuditLog';
import { Users } from './pages/Users';
import { Trash } from './pages/Trash';
import { AskTextHost } from './components/AskText';
import { runBackup } from './lib/backupService';
import { CommandPalette } from './components/CommandPalette';
import { native, type UpdateStatus } from './lib/native';
import { daysLeft } from './lib/derive';
import { caseLabel } from './lib/derive';
import { fmt } from './lib/dates';

const IDLE_LOCK_MIN = 15;

export function Root() {
  const [backend, setBackend] = useState<Backend | null>(null);
  const [me, setMe] = useState<Profile | null>(null);
  const [db, setDb] = useState<DB | null>(null);
  const [booting, setBooting] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const enter = useCallback(async (b: Backend, p: Profile) => {
    try {
      setDb(await b.loadAll());
      setMe(p);
    } catch (e: any) {
      setError(e.message);
    }
  }, []);

  useEffect(() => {
    (async () => {
      const b = await getBackend();
      setBackend(b);
      const p = await b.restore().catch(() => null);
      if (p) await enter(b, p);
      setBooting(false);
    })();
  }, [enter]);

  const signOut = useCallback(async () => {
    await backend?.signOut();
    setMe(null);
    setDb(null);
  }, [backend]);

  if (booting || !backend) return <div className="empty" style={{ paddingTop: 120 }}>Yükleniyor…</div>;
  if (error) return <div className="empty" style={{ paddingTop: 120 }}>Veri yüklenemedi: {error}<br /><button className="btn mt" onClick={() => location.reload()}>Tekrar dene</button></div>;
  if (!me || !db) return <Login backend={backend} onLogin={(p) => enter(backend, p)} />;

  return (
    <AppProvider me={me} backend={backend} initial={db} onSignOut={signOut}>
      <Shell />
    </AppProvider>
  );
}

const NAV: { page: Page; label: string; ortakOnly?: boolean }[] = [
  { page: 'home', label: 'Ana sayfa' },
  { page: 'clients', label: 'Müvekkiller' },
  { page: 'cases', label: 'Dosyalar' },
  { page: 'calendar', label: 'Takvim ve süreler' },
  { page: 'finance', label: 'Masraf ve tahsilat' },
  { page: 'documents', label: 'Belgeler' },
  { page: 'enforcement', label: 'İcra takibi' },
];
const NAV2: { page: Page; label: string; ortakOnly?: boolean; adminOnly?: boolean }[] = [
  { page: 'reports', label: 'Raporlar' },
  { page: 'users', label: 'Kullanıcılar ve yetkiler', adminOnly: true },
  { page: 'audit', label: 'İşlem kaydı', ortakOnly: true },
  { page: 'trash', label: 'Çöp kutusu', ortakOnly: true },
  { page: 'settings', label: 'Ayarlar' },
];

function UpdateBanner({ s }: { s: UpdateStatus }) {
  if (s.state === 'downloading') return (
    <div className="update-box">
      <div>Yeni sürüm {s.version} indiriliyor… %{s.percent}</div>
      <div className="bar"><i style={{ width: `${s.percent}%` }} /></div>
    </div>
  );
  if (s.state === 'ready') return (
    <div className="update-box">
      <div>Sürüm {s.version} hazır.</div>
      <button className="btn sm rust" onClick={() => native.installUpdate()}>Yeniden başlat ve güncelle</button>
    </div>
  );
  if (s.state === 'manual') return (
    <div className="update-box">
      <div>Sürüm {s.version} çıktı. {s.message}</div>
      <button className="btn sm" onClick={() => native.openReleasePage()}>İndirme sayfası</button>
    </div>
  );
  return null;
}

function Shell() {
  const app = useApp();
  const { route, go, me, db, backend } = app;
  const [palette, setPalette] = useState(false);
  const [locked, setLocked] = useState(false);
  const [update, setUpdate] = useState<UpdateStatus>({ state: 'idle' });

  // Ctrl/Cmd+K hızlı arama
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette(true); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  // Hareketsizlikte ekran kilidi (KVKK)
  const last = useRef(Date.now());
  useEffect(() => {
    const bump = () => { last.current = Date.now(); };
    ['mousemove', 'keydown', 'mousedown', 'wheel'].forEach((ev) => window.addEventListener(ev, bump));
    const t = window.setInterval(() => { if (Date.now() - last.current > IDLE_LOCK_MIN * 60000) setLocked(true); }, 30000);
    return () => { ['mousemove', 'keydown', 'mousedown', 'wheel'].forEach((ev) => window.removeEventListener(ev, bump)); clearInterval(t); };
  }, []);

  useEffect(() => native.onUpdateStatus(setUpdate), []);

  // Otomatik yedek: yönetici bilgisayarında, son doğrulanmış yedek 20 saatten eskiyse (açılışta ve saatte bir denetlenir)
  const [backupWarn, setBackupWarn] = useState('');
  useEffect(() => {
    if (!me.is_admin || backend.mode !== 'supabase') return;
    const tick = async () => {
      const st = await native.backupStatus().catch(() => null);
      if (!st) return;
      const age = st.lastAt ? Date.now() - new Date(st.lastAt).getTime() : Infinity;
      if (age < 20 * 3600000) { setBackupWarn(''); return; }
      try {
        const r = await runBackup(backend);
        setBackupWarn(r.failedFiles.length ? `Son yedekte ${r.failedFiles.length} belge alınamadı` : '');
      } catch (e: any) {
        setBackupWarn('Otomatik yedek alınamadı: ' + e.message);
      }
    };
    const t0 = window.setTimeout(tick, 60000);
    const t = window.setInterval(tick, 3600000);
    return () => { clearTimeout(t0); clearInterval(t); };
  }, [me.is_admin, backend]);

  // Süre ve duruşma bildirimleri (3-5 gün önceden; her olay için günde bir kez)
  useEffect(() => {
    const check = () => {
      if (!('Notification' in window)) return;
      const key = 'mass-notified';
      const sent: Record<string, string> = JSON.parse(localStorage.getItem(key) || '{}');
      for (const e of db.calendar_events) {
        if (e.done) continue;
        if (e.assignee_id && e.assignee_id !== me.id) continue;
        if (!e.assignee_id && e.case_id && !app.canEdit(e.case_id)) continue;
        const d = daysLeft(e.date, app.today);
        if (d < 0 || d > e.remind_days) continue;
        const tag = `${e.id}:${app.today}`;
        if (sent[e.id] === tag) continue;
        const c = e.case_id ? app.cases.get(e.case_id) : undefined;
        const when = d === 0 ? 'Bugün' : `${d} gün kaldı (${fmt(e.date)})`;
        const n = new Notification(`${calKindLabel(e.kind)}: ${e.title}`, {
          body: `${when}${e.time ? ' · ' + e.time : ''}${c ? '\n' + caseLabel(c) : ''}`,
        });
        n.onclick = () => { window.focus(); if (c) go({ page: 'case', id: c.id }); };
        sent[e.id] = tag;
      }
      localStorage.setItem(key, JSON.stringify(sent));
    };
    if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().then(check);
    else check();
    const t = window.setInterval(check, 30 * 60000);
    return () => clearInterval(t);
  }, [db.calendar_events, me.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const counts = useMemo(() => ({ documents: db.inbox_documents.length }), [db.inbox_documents.length]);
  const active = route.page === 'case' ? 'cases' : route.page;

  let page;
  switch (route.page) {
    case 'home': page = <Dashboard onSearch={() => setPalette(true)} />; break;
    case 'clients': page = <Clients />; break;
    case 'cases': page = <Cases />; break;
    case 'case': page = <CaseDetail key={route.id} />; break;
    case 'calendar': page = <CalendarPage />; break;
    case 'finance': page = <Finance />; break;
    case 'documents': page = <Documents />; break;
    case 'enforcement': page = <Enforcement />; break;
    case 'reports': page = <Reports />; break;
    case 'settings': page = <Settings />; break;
    case 'audit': page = <AuditLog />; break;
    case 'trash': page = <Trash />; break;
    case 'users': page = <Users />; break;
  }

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">MASS<br />Hukuk</div>
        <nav className="nav">
          {NAV.map((n) => (
            <button key={n.page} className={active === n.page ? 'active' : ''} onClick={() => go({ page: n.page })}>
              {n.label}
              {n.page === 'documents' && counts.documents > 0 && <span className="count">{counts.documents}</span>}
            </button>
          ))}
          <div className="nav-sep" />
          {NAV2.filter((n) => (!n.ortakOnly || me.role === 'ortak') && (!n.adminOnly || me.is_admin)).map((n) => (
            <button key={n.page} className={active === n.page ? 'active' : ''} onClick={() => go({ page: n.page })}>{n.label}</button>
          ))}
        </nav>
        <UpdateBanner s={update} />
        {backupWarn && <button className="update-box" style={{ textAlign: 'left', color: '#f3c7a8', border: 0, cursor: 'pointer' }} onClick={() => go({ page: 'settings' })}>⚠ {backupWarn}</button>}
        {backend.mode === 'demo' && <div className="demo-tag">DEMO modu · veriler bu bilgisayarda</div>}
        <div className="me">
          <div>Av. {me.full_name}</div>
          <div className="sub">{ROLE_LABEL[me.role]} · çevrimiçi</div>
          <div className="actions">
            <button onClick={() => setLocked(true)}>Kilitle</button>
            <button onClick={app.signOut}>Çıkış</button>
          </div>
        </div>
      </aside>
      <main className="main">{page}</main>
      {palette && <CommandPalette onClose={() => setPalette(false)} />}
      <AskTextHost />
      {locked && <LockScreen onUnlock={() => { last.current = Date.now(); setLocked(false); }} />}
    </div>
  );
}

function LockScreen({ onUnlock }: { onUnlock(): void }) {
  const { backend, me, signOut } = useApp();
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  return (
    <div className="lock">
      <form onSubmit={async (e) => {
        e.preventDefault();
        if (await backend.verifyPassword(pw)) onUnlock();
        else { setErr('Şifre hatalı.'); setPw(''); }
      }}>
        <div className="serif" style={{ fontSize: 26, fontWeight: 600 }}>Ekran kilitli</div>
        <div style={{ color: '#a7b0c3', marginTop: 6 }}>Av. {me.full_name} · devam etmek için şifrenizi girin</div>
        <input type="password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Şifre" />
        {err && <div style={{ color: '#f3b6a0', marginBottom: 10 }}>{err}</div>}
        <div className="flex">
          <button className="btn primary" style={{ background: '#fff', color: '#1a2440' }}>Kilidi aç</button>
          <button type="button" className="btn ghost" style={{ color: '#a7b0c3' }} onClick={signOut}>Farklı kullanıcı</button>
        </div>
      </form>
    </div>
  );
}
