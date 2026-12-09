import { useState } from 'react';
import type { Backend } from '../lib/backend';
import type { Profile } from '../lib/types';

export function Login({ backend, onLogin }: { backend: Backend; onLogin(p: Profile): void }) {
  const [username, setUsername] = useState(localStorage.getItem('mass-last-user') ?? '');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(localStorage.getItem('mass-remember') === '1');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  return (
    <div className="login">
      <div className="left">
        <div className="brand">MASS<br />Hukuk</div>
        <div>
          <div className="serif" style={{ fontSize: 34, fontWeight: 600, lineHeight: 1.25 }}>Büro yönetimi,<br />süreler ve dosyalar tek yerde.</div>
          <div style={{ color: '#a7b0c3', marginTop: 14, maxWidth: 420, lineHeight: 1.6 }}>
            Veriler şifreli bağlantıyla Avrupa'daki sunucuda tutulur. Her dosyaya yalnızca yetki verilen kişiler erişebilir; tüm açılış ve değişiklikler işlem kaydına yazılır.
          </div>
        </div>
        <div style={{ color: '#7f89a1', fontSize: 13 }}>{backend.mode === 'demo' ? 'Demo modu · kurgusal verilerle' : 'Bağlı: büro sunucusu'}</div>
      </div>
      <div className="right">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setErr('');
            const r = await backend.signIn(username, password, remember);
            setBusy(false);
            if (r.ok) { localStorage.setItem('mass-last-user', username.trim().toLowerCase()); onLogin(r.profile); }
            else { setErr(r.error); setPassword(''); }
          }}
        >
          <h1 style={{ marginBottom: 6 }}>Giriş</h1>
          <div className="subtitle" style={{ marginBottom: 24 }}>Kullanıcı adınız ve şifrenizle girin.</div>
          {err && <div className="err" role="alert">{err}</div>}
          <label className="f">Kullanıcı adı<input autoFocus={!username} value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" /></label>
          <label className="f">Şifre<input autoFocus={!!username} type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" /></label>
          <label className="chk"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> Beni hatırla</label>
          <button className="btn primary block" disabled={busy || !username || !password}>{busy ? 'Giriş yapılıyor…' : 'Giriş yap'}</button>
          <div className="fineprint">Arka arkaya 5 hatalı denemede hesap 15 dakika kilitlenir. Şifrenizi unuttuysanız büro yöneticisine başvurun.</div>
          {backend.mode === 'demo' && (
            <div className="notice mt">Demo kullanıcıları: <b>ahmet</b> (ortak, yönetici), <b>selin</b>, <b>elif</b>, <b>mert</b>, <b>ayse</b> (kâtip) · şifre <b>demo1234</b></div>
          )}
        </form>
      </div>
    </div>
  );
}
