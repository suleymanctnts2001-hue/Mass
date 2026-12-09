import { useMemo, useState } from 'react';
import { useApp } from '../store';
import { caseLabel, clientBalance, latestPoa, poaStatus, shortCourt } from '../lib/derive';
import { addDays, fmt } from '../lib/dates';
import { matches, tl } from '../lib/format';
import { Empty, Field, Modal, useForm } from '../components/ui';
import type { Client, PowerOfAttorney } from '../lib/types';
import { native } from '../lib/native';

export function Clients() {
  const app = useApp();
  const { db, route, go } = app;
  const [q, setQ] = useState('');
  const [type, setType] = useState<'all' | 'sirket' | 'kisi'>('all');
  const [edit, setEdit] = useState<Client | 'new' | null>(null);
  const selId = route.id ?? db.clients[0]?.id;

  const rows = useMemo(
    () => db.clients
      .filter((c) => type === 'all' || c.type === type)
      .filter((c) => matches([c.name, c.tckn, c.vkn, c.city, c.contact_person], q))
      .sort((a, b) => a.name.localeCompare(b.name, 'tr')),
    [db.clients, q, type],
  );
  const sel = db.clients.find((c) => c.id === selId);

  return (
    <>
      <div className="page-head">
        <h1>Müvekkiller</h1>
        <div className="head-actions">
          <input className="inp" style={{ width: 360 }} placeholder="Ad, unvan, TCKN / VKN…" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="btn" style={{ padding: 0, display: 'flex' }}>
            {(['all', 'sirket', 'kisi'] as const).map((t, i) => (
              <button key={t} className="btn ghost" style={{ fontWeight: type === t ? 700 : 400, padding: '10px 12px' }} onClick={() => setType(t)}>
                {i ? '· ' : ''}{t === 'all' ? 'Tümü' : t === 'sirket' ? 'Şirket' : 'Kişi'}
              </button>
            ))}
          </div>
          <button className="btn primary" onClick={() => setEdit('new')}>+ Yeni müvekkil</button>
        </div>
      </div>

      <div className="grid-main wide" style={{ gridTemplateColumns: 'minmax(0,1fr) 460px' }}>
        <div className="card" style={{ overflow: 'hidden' }}>
          <table className="t">
            <thead><tr><th>Müvekkil</th><th>Tür</th><th>Açık dosya</th><th>Vekaletname</th><th>Avans bakiyesi</th></tr></thead>
            <tbody>
              {rows.map((c) => {
                const open = db.cases.filter((x) => x.client_id === c.id && x.status === 'acik').length;
                const bal = clientBalance(db, c.id);
                return (
                  <tr key={c.id} className={`click ${c.id === selId ? 'sel' : ''}`} onClick={() => go({ page: 'clients', id: c.id })}>
                    <td><div className="strong">{c.name}</div><div className="sub" style={{ fontSize: 14 }}>{c.type === 'sirket' && c.vkn ? `VKN ${c.vkn.replace(/(\d{3})(\d{3})(\d{4})/, '$1 $2 $3')}` : c.city}</div></td>
                    <td>{c.type === 'sirket' ? 'Şirket' : 'Kişi'}</td>
                    <td>{open}</td>
                    <td><PoaBadge p={latestPoa(db, c.id)} /></td>
                    <td className={bal < 2000 && bal > 0 ? 'txt-rust' : bal < 0 ? 'txt-rust' : ''}>{tl(bal)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!rows.length && <Empty>Kayıt bulunamadı.</Empty>}
        </div>
        {sel ? <ClientCard client={sel} onEdit={() => setEdit(sel)} /> : <div className="card pad"><Empty>Müvekkil seçin.</Empty></div>}
      </div>
      {edit && <ClientModal client={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </>
  );
}

function PoaBadge({ p }: { p?: PowerOfAttorney }) {
  const s = poaStatus(p);
  if (s.kind === 'none') return <span className="sub">Yok</span>;
  if (s.kind === 'suresiz') return <span className="txt-green">Süresiz</span>;
  if (s.kind === 'expired') return <span className="pill rust">Süresi doldu</span>;
  if (s.kind === 'soon') return <span className="pill amber">{s.days} gün kaldı</span>;
  return <span>{fmt(p!.expires_on)}'ye kadar</span>;
}

function ClientCard({ client, onEdit }: { client: Client; onEdit(): void }) {
  const app = useApp();
  const { db, go, insert, backend, toast, today } = app;
  const poa = latestPoa(db, client.id);
  const st = poaStatus(poa);
  const cases = db.cases.filter((c) => c.client_id === client.id);
  const fees = db.fee_agreements.filter((f) => f.client_id === client.id);
  const [poaEdit, setPoaEdit] = useState<PowerOfAttorney | 'new' | null>(null);

  const remind = async () => {
    if (!poa?.expires_on) return;
    await insert('calendar_events', {
      kind: 'hatirlatma', title: `Vekaletname yenileme · ${client.name}`, date: addDays(poa.expires_on, -7) < today ? today : addDays(poa.expires_on, -7),
      done: false, remind_days: 5, case_id: null, assignee_id: app.me.id,
    }, 'Yenileme hatırlatması takvime eklendi');
  };

  const openPdf = async () => {
    if (!poa?.storage_path) return toast('Bu vekaletnamenin taranmış kopyası yüklenmemiş.', true);
    try {
      const data = await backend.download(poa.storage_path);
      await native.openFile(`vekaletname_${client.name}.pdf`, new Uint8Array(data));
    } catch (e: any) { toast(e.message, true); }
  };

  return (
    <div className="card pad">
      <div className="between">
        <div className="eyebrow">Müvekkil kartı</div>
        <button className="btn sm" onClick={onEdit}>Düzenle</button>
      </div>
      <div style={{ fontSize: 24, fontWeight: 600, marginTop: 4 }}>{client.name}</div>
      {client.contact_person && <div className="sub" style={{ fontSize: 14, marginTop: 4 }}>Yetkili: {client.contact_person}{client.contact_title ? ` · ${client.contact_title}` : ''}</div>}
      <div className="kv mt">
        <div><div className="k">Telefon</div><div className="v">{client.phone || '—'}</div></div>
        <div><div className="k">E-posta</div><div className="v">{client.email || '—'}</div></div>
        {client.type === 'sirket'
          ? <><div><div className="k">Vergi dairesi</div><div className="v">{client.tax_office || '—'}</div></div><div><div className="k">VKN</div><div className="v">{client.vkn || '—'}</div></div></>
          : <><div><div className="k">TCKN</div><div className="v">{client.tckn || '—'}</div></div><div><div className="k">Şehir</div><div className="v">{client.city || '—'}</div></div></>}
        <div style={{ gridColumn: 'span 2' }}><div className="k">Ücret sözleşmesi</div><div className="v">{fees.length ? fees.map((f) => f.title).join(' + ') : '—'}</div></div>
      </div>

      <div className={`alert ${st.kind === 'expired' || st.kind === 'soon' ? 'red' : 'grey'} mt`} style={{ border: st.kind === 'soon' || st.kind === 'expired' ? '1px solid #efcbbb' : 0, padding: 18 }}>
        {poa ? (
          <>
            <div className="strong">Vekaletname · {poa.notary}, {fmt(poa.date)}{poa.journal_no ? ` · Yevmiye ${poa.journal_no}` : ''}</div>
            <div style={{ marginTop: 4 }}>
              Kapsam: {poa.scope}. {poa.expires_on ? `Süre ${fmt(poa.expires_on)}'${st.kind === 'expired' ? 'da doldu' : 'da doluyor'}${st.days !== undefined && st.kind !== 'expired' ? ` (${st.days} gün)` : ''}.` : 'Süresiz.'}
            </div>
            <div className="flex mt" style={{ flexWrap: 'wrap' }}>
              {poa.expires_on && <button className="btn rust sm" onClick={remind}>Yenileme hatırlat</button>}
              <button className="btn sm" onClick={openPdf}>Vekaletnameyi aç (PDF)</button>
              <button className="btn sm ghost" onClick={() => setPoaEdit(poa)}>Düzenle</button>
              <button className="btn sm ghost" onClick={() => setPoaEdit('new')}>+ Yeni</button>
            </div>
          </>
        ) : (
          <div className="between"><span>Vekaletname kaydı yok.</span><button className="btn sm" onClick={() => setPoaEdit('new')}>+ Vekaletname ekle</button></div>
        )}
      </div>

      <h3 className="mt" style={{ marginTop: 22 }}>Dosyaları ({cases.length})</h3>
      <div className="list">
        {cases.map((c) => (
          <div key={c.id} className="list-row click" onClick={() => go({ page: 'case', id: c.id })}>
            <span>{shortCourt(c.court)} · {c.esas_no} E.</span>
            <span className="sub" style={{ fontSize: 14 }}>{c.status === 'kapali' ? 'Kapalı' : c.current_step}</span>
          </div>
        ))}
        {!cases.length && <div className="sub">Size açık dosya yok.</div>}
      </div>
      <div className="flex mt">
        <button className="btn sm" onClick={() => go({ page: 'finance', id: client.id })}>Masraf ve tahsilat →</button>
      </div>
      {poaEdit && <PoaModal clientId={client.id} poa={poaEdit === 'new' ? null : poaEdit} onClose={() => setPoaEdit(null)} />}
    </div>
  );
}

export function ClientModal({ client, onClose, onCreated }: { client: Client | null; onClose(): void; onCreated?(c: Client): void }) {
  const app = useApp();
  const { v, bind } = useForm<any>(client ?? { type: 'sirket', name: '' });
  const save = async () => {
    if (!v.name?.trim()) return app.toast('Ad / unvan gerekli.', true);
    if (v.tckn && !validTckn(v.tckn)) return app.toast('TCKN geçersiz görünüyor.', true);
    if (v.vkn && !/^\d{10}$/.test(v.vkn)) return app.toast('VKN 10 haneli olmalı.', true);
    const row = { type: v.type, name: v.name.trim(), tckn: v.tckn || null, vkn: v.vkn || null, tax_office: v.tax_office || null, city: v.city || null, phone: v.phone || null, email: v.email || null, address: v.address || null, contact_person: v.contact_person || null, contact_title: v.contact_title || null, notes: v.notes || null };
    if (client) await app.update('clients', client.id, row, 'Müvekkil güncellendi');
    else {
      const c = await app.insert('clients', row, 'Müvekkil eklendi');
      if (c) { if (onCreated) onCreated(c); else app.go({ page: 'clients', id: c.id }); }
    }
    onClose();
  };
  return (
    <Modal title={client ? 'Müvekkili düzenle' : 'Yeni müvekkil'} onClose={onClose} wide
      footer={<>
        {client && app.me.role === 'ortak' && <button className="btn ghost danger" style={{ marginRight: 'auto' }} onClick={async () => {
          const open = app.db.cases.filter((c) => c.client_id === client.id).length;
          if (open) return app.toast(`Müvekkilin ${open} dosyası var. Önce dosyaları silin.`, true);
          if (!confirm(`"${client.name}" ile vekaletname, avans/masraf ve ücret kayıtları kalıcı olarak silinecek. Emin misiniz?`)) return;
          const ok = await app.run(async () => { await app.backend.remove('clients', client.id); return true; }, 'Müvekkil silindi');
          if (ok) { app.go({ page: 'clients' }); onClose(); }
        }}>Müvekkili sil</button>}
        <button className="btn" onClick={onClose}>Vazgeç</button><button className="btn primary" onClick={save}>Kaydet</button></>}>
      <div className="row3">
        <Field label="Tür"><select {...bind('type')}><option value="sirket">Şirket</option><option value="kisi">Kişi</option></select></Field>
        <div style={{ gridColumn: 'span 2' }}><Field label={v.type === 'sirket' ? 'Unvan' : 'Ad soyad'}><input {...bind('name')} autoFocus /></Field></div>
      </div>
      <div className="row3">
        {v.type === 'sirket' ? <><Field label="VKN"><input {...bind('vkn')} /></Field><Field label="Vergi dairesi"><input {...bind('tax_office')} /></Field></>
          : <><Field label="TCKN"><input {...bind('tckn')} /></Field><Field label="Vergi dairesi (varsa)"><input {...bind('tax_office')} /></Field></>}
        <Field label="Şehir"><input {...bind('city')} /></Field>
      </div>
      <div className="row3">
        <Field label="Telefon"><input {...bind('phone')} /></Field>
        <Field label="E-posta"><input {...bind('email')} /></Field>
        <Field label="Adres"><input {...bind('address')} /></Field>
      </div>
      {v.type === 'sirket' && <div className="row2"><Field label="Yetkili kişi"><input {...bind('contact_person')} /></Field><Field label="Yetkili unvanı"><input {...bind('contact_title')} /></Field></div>}
      <Field label="Notlar"><textarea {...bind('notes')} /></Field>
    </Modal>
  );
}

function PoaModal({ clientId, poa, onClose }: { clientId: string; poa: PowerOfAttorney | null; onClose(): void }) {
  const app = useApp();
  const { v, bind } = useForm<any>(poa ?? { notary: '', date: app.today, scope: 'Genel dava vekaletnamesi', expires_on: '' });
  const [file, setFile] = useState<File | null>(null);
  const save = async () => {
    if (!v.notary || !v.date) return app.toast('Noter ve tarih gerekli.', true);
    let storage_path = poa?.storage_path ?? null;
    if (file) {
      storage_path = `poa/${clientId}/${crypto.randomUUID()}-${file.name}`;
      try { await app.backend.upload(storage_path, await file.arrayBuffer(), file.type || 'application/pdf'); }
      catch (e: any) { return app.toast(e.message, true); }
    }
    const row = { client_id: clientId, notary: v.notary, date: v.date, journal_no: v.journal_no || null, scope: v.scope, expires_on: v.expires_on || null, storage_path };
    if (poa) await app.update('powers_of_attorney', poa.id, row, 'Vekaletname güncellendi');
    else await app.insert('powers_of_attorney', row, 'Vekaletname eklendi');
    onClose();
  };
  return (
    <Modal title={poa ? 'Vekaletname' : 'Yeni vekaletname'} onClose={onClose}
      footer={<>
        {poa && <button className="btn ghost danger" style={{ marginRight: 'auto' }} onClick={async () => {
          if (!confirm('Vekaletname kaydı silinsin mi?')) return;
          await app.remove('powers_of_attorney', poa.id, 'Vekaletname silindi');
          if (poa.storage_path) app.backend.removeFile(poa.storage_path).catch(() => {});
          onClose();
        }}>Sil</button>}
        <button className="btn" onClick={onClose}>Vazgeç</button><button className="btn primary" onClick={save}>Kaydet</button></>}>
      <div className="row2">
        <Field label="Noter"><input {...bind('notary')} placeholder="Bursa 5. Noterliği" /></Field>
        <Field label="Yevmiye no"><input {...bind('journal_no')} /></Field>
        <Field label="Tarih"><input type="date" {...bind('date')} /></Field>
        <Field label="Bitiş tarihi (boş = süresiz)"><input type="date" {...bind('expires_on')} /></Field>
      </div>
      <Field label="Kapsam"><input {...bind('scope')} /></Field>
      <Field label="Taranmış kopya (PDF)"><input type="file" accept=".pdf,image/*" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></Field>
    </Modal>
  );
}

export function validTckn(t: string): boolean {
  if (!/^[1-9]\d{10}$/.test(t)) return false;
  const d = t.split('').map(Number);
  const d10 = ((d[0] + d[2] + d[4] + d[6] + d[8]) * 7 - (d[1] + d[3] + d[5] + d[7])) % 10;
  const d11 = d.slice(0, 10).reduce((a, b) => a + b, 0) % 10;
  return ((d10 + 10) % 10) === d[9] && d11 === d[10];
}

export { caseLabel };
