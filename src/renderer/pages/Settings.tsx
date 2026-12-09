import { useEffect, useState } from 'react';
import { useApp } from '../store';
import { ROLE_LABEL } from '../lib/types';
import { fixedHolidays, unitLabel, type DeadlineType } from '../lib/deadlines';
import { fmt, dayName } from '../lib/dates';
import { Empty, Field, Modal, num, useForm } from '../components/ui';
import { native, type BackupStatus, type UpdateStatus } from '../lib/native';
import { restoreFromBackup, runBackup } from '../lib/backupService';

type Tab = 'account' | 'holidays' | 'types' | 'rates' | 'backup';

export function Settings() {
  const { me } = useApp();
  const [tab, setTab] = useState<Tab>('account');
  const tabs: [Tab, string, boolean][] = [
    ['account', 'Hesabım', true],
    ['holidays', 'Tatiller', true], ['types', 'Süre türleri', true], ['rates', 'Faiz oranları', true], ['backup', 'Yedek ve veri güvenliği', me.is_admin],
  ];
  return (
    <>
      <div className="page-head"><h1>Ayarlar</h1></div>
      <div className="card">
        <div className="tabs">{tabs.filter((t) => t[2]).map(([k, l]) => <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>
        <div style={{ padding: 24 }}>
          {tab === 'account' && <Account />}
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
        <div><div className="k">Sürüm</div><div className="v">{ver} <UpdateCheck /></div></div>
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

function UpdateCheck() {
  const app = useApp();
  const [s, setS] = useState<UpdateStatus>({ state: 'idle' });
  useEffect(() => native.onUpdateStatus(setS), []);
  const text: Record<string, string> = {
    checking: 'denetleniyor…', none: 'güncel', error: 'denetlenemedi',
  };
  return (
    <span className="sub">
      {s.state === 'downloading' ? ` · ${s.version} indiriliyor %${s.percent}` : s.state === 'ready' ? ` · ${s.version} kurulmaya hazır` : s.state === 'manual' ? ` · ${s.version} çıktı` : text[s.state] ? ` · ${text[s.state]}` : ''}
      {' '}<button className="btn sm ghost" disabled={s.state === 'checking' || s.state === 'downloading'} onClick={async () => {
        const r = await native.checkForUpdates();
        if (r.state === 'error') app.toast('Güncelleme denetlenemedi: ' + r.message, true);
      }}>Güncellemeleri denetle</button>
    </span>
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
  const [st, setSt] = useState<BackupStatus | null | undefined>(undefined);
  const [busy, setBusy] = useState('');
  const refresh = () => native.backupStatus().then(setSt);
  useEffect(() => { refresh(); }, []);

  const now = async () => {
    setBusy('Başlıyor…');
    try {
      const r = await runBackup(app.backend, setBusy);
      app.toast(`Yedek alındı ve doğrulandı (${(r.bytes / 1024).toFixed(0)} KB, ${r.newFiles} yeni belge)` + (r.failedFiles.length ? ` · ${r.failedFiles.length} belge alınamadı` : ''), r.failedFiles.length > 0);
    } catch (e: any) { app.toast('Yedek alınamadı: ' + e.message, true); }
    setBusy(''); refresh();
  };
  const download = async () => {
    const snap = await app.backend.backupSnapshot();
    await native.saveFile(`mass-hukuk-yedek-${app.today}.json`, new TextEncoder().encode(JSON.stringify(snap)));
    app.backend.logExport('Tam veri yedeği indirildi').catch(() => {});
  };
  const restore = async () => {
    const json = await native.backupPick();
    if (!json) return;
    if (!confirm('Yedekteki kayıtlardan sunucuda OLMAYANLAR geri eklenecek. Mevcut kayıtların hiçbiri değiştirilmez veya silinmez. Devam edilsin mi?')) return;
    setBusy('Geri yükleniyor…');
    try {
      const { report, files } = await restoreFromBackup(app.backend, json);
      const added = Object.values(report).reduce((s, r) => s + r.eklenen, 0);
      app.toast(`Geri yükleme tamam: ${added} kayıt, ${files} belge dosyası eklendi.`);
    } catch (e: any) { app.toast('Geri yüklenemedi: ' + e.message, true); }
    setBusy('');
  };

  if (!app.me.is_admin) return <Empty>Yedekleme ayarlarını yönetici görür.</Empty>;
  const age = st?.lastAt ? (Date.now() - new Date(st.lastAt).getTime()) / 3600000 : null;
  return (
    <div style={{ maxWidth: 720 }}>
      <h3>Veriler nasıl korunuyor?</h3>
      <ul className="mb" style={{ lineHeight: 1.7, paddingLeft: 18 }}>
        <li>Bütün veriler sunucuda (Supabase, AB) tutulur; bilgisayarlarda veri saklanmaz, bilgisayar bozulsa da veri kaybolmaz.</li>
        <li>Silinen her kayıt önce <b>Çöp kutusu</b>na düşer ve ortaklar tarafından geri yüklenebilir. Çöp kutusundan <b>kalıcı silinen</b> kayıtlar ve belge dosyaları sunucudan tamamen silinir.</li>
        <li>Her değişikliğin eski ve yeni hâli işlem kaydında saklanır; işlem kaydı elle değiştirilemez (yalnızca kalıcı silinen kayıtların verisi temizlenir).</li>
        <li>Toplu silme / sıfırlama veritabanı seviyesinde kapalıdır.</li>
        <li>Bu bilgisayar (yönetici) her gün otomatik tam yedek alır: tüm veriler + tüm belge dosyaları. Son 2 günün yedeği saklanır; daha eski yedek ancak yeni yedek diske yazılıp geri okunarak doğrulandıktan sonra silinir. Böylece elde her zaman 2 sağlam yedek bulunur.</li>
      </ul>

      {st === null ? (
        <div className="alert amber mb">Otomatik yedek masaüstü uygulamasında çalışır. Buradan elle yedek indirebilirsiniz.</div>
      ) : st && (
        <div className="card pad mb">
          <div className="kv">
            <div><div className="k">Son yedek</div><div className={`v strong ${age === null || age > 48 ? 'txt-red' : ''}`}>{st.lastAt ? new Date(st.lastAt).toLocaleString('tr-TR') : 'Henüz yok'}</div></div>
            <div><div className="k">Saklanan yedek</div><div className="v">{st.count} adet (son 2 gün)</div></div>
            <div style={{ gridColumn: '1 / -1' }}><div className="k">Yedek klasörü</div><div className="v" style={{ wordBreak: 'break-all' }}>{st.dir}</div></div>
          </div>
          <div className="flex mt" style={{ flexWrap: 'wrap' }}>
            <button className="btn primary" disabled={!!busy} onClick={now}>{busy || 'Şimdi yedek al'}</button>
            <button className="btn" onClick={() => native.backupOpenDir()}>Klasörü aç</button>
            <button className="btn" onClick={async () => { if (await native.backupChooseDir()) { refresh(); app.toast('Yedek klasörü değişti; bir sonraki yedek oraya alınacak.'); } }}>Klasörü değiştir</button>
          </div>
          <div className="sub mt">Öneri: klasörü OneDrive, iCloud Drive veya Google Drive içinde seçin; böylece yedeğin bir kopyası bilgisayar dışında da olur.</div>
        </div>
      )}

      <div className="flex mb" style={{ flexWrap: 'wrap' }}>
        <button className="btn" onClick={download}>Yedeği tek dosya indir (JSON)</button>
        <button className="btn" disabled={!!busy} onClick={restore}>Yedekten geri yükle…</button>
      </div>
      <div className="alert amber">Yedek dosyaları kişisel veri içerir (KVKK). Yalnızca büroya ait, şifreli disklerde saklayın; e-postayla göndermeyin. Yedek alma ve geri yükleme işlem kaydına yazılır. Geri yükleme yalnızca eksik kayıtları ekler; hiçbir kaydı ezmez veya silmez.</div>
    </div>
  );
}
