import { useEffect, useState } from 'react';
import { Modal } from './ui';

// Masaüstü uygulamasında (Electron) window.prompt çalışmaz; bunun yerine uygulama içi yazı kutusu.
type Req = { message: string; value: string; danger?: boolean; resolve(v: string | null): void };
let show: ((r: Req) => void) | null = null;

/** Kullanıcıdan metin ister; vazgeçerse null döner */
export function askText(message: string, value = '', opts: { danger?: boolean } = {}): Promise<string | null> {
  return new Promise((resolve) => {
    if (!show) { resolve(window.prompt(message, value)); return; }
    show({ message, value, danger: opts.danger, resolve });
  });
}

export function AskTextHost() {
  const [req, setReq] = useState<Req | null>(null);
  const [val, setVal] = useState('');
  useEffect(() => { show = (r) => { setVal(r.value); setReq(r); }; return () => { show = null; }; }, []);
  if (!req) return null;
  const done = (v: string | null) => { req.resolve(v); setReq(null); };
  return (
    <Modal title="Onay" onClose={() => done(null)} footer={<>
      <button className="btn" onClick={() => done(null)}>Vazgeç</button>
      <button className={`btn ${req.danger ? 'danger' : 'primary'}`} onClick={() => done(val)}>Tamam</button>
    </>}>
      <p style={{ whiteSpace: 'pre-line', marginTop: 0 }}>{req.message}</p>
      <input className="inp" autoFocus value={val} onChange={(e) => setVal(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && done(val)} />
    </Modal>
  );
}
