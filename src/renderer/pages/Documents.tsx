import { useRef, useState } from 'react';
import { useApp } from '../store';
import { caseLabel } from '../lib/derive';
import { extractText, parseUyapText, suggestCase } from '../lib/uyap';
import { builtinTemplate, fillTemplate, PLACEHOLDERS, templateData } from '../lib/templates';
import { native } from '../lib/native';
import { fmt } from '../lib/dates';
import { initials } from '../lib/format';
import { Empty, Field, Modal, UploadIcon } from '../components/ui';
import type { InboxDoc, Template } from '../lib/types';

function size(n: number) {
  return n >= 1e6 ? `${(n / 1e6).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(n / 1000))} KB`;
}
function safeName(n: string) {
  return n.normalize('NFKD').replace(/[^\w.\-]+/g, '_');
}

type App = ReturnType<typeof useApp>;

/** Bir dosyaya belge yükler; aynı adda belge varsa yeni sürüm olarak ekler. */
export async function uploadToCase(app: App, caseId: string, name: string, data: ArrayBuffer, note?: string) {
  const path = `cases/${caseId}/${crypto.randomUUID()}-${safeName(name)}`;
  await app.backend.upload(path, data, mime(name));
  const existing = app.db.documents.find((d) => d.case_id === caseId && d.name === name);
  if (existing) {
    const version = existing.current_version + 1;
    await app.backend.insert('document_versions', { document_id: existing.id, case_id: caseId, version, storage_path: path, size: data.byteLength, note: note ?? null });
    await app.backend.update('documents', existing.id, { current_version: version });
    return { version };
  }
  const doc = await app.backend.insert('documents', { case_id: caseId, name, current_version: 1 });
  await app.backend.insert('document_versions', { document_id: doc.id, case_id: caseId, version: 1, storage_path: path, size: data.byteLength, note: note ?? null });
  return { version: 1 };
}

function mime(name: string) {
  const e = name.toLowerCase().split('.').pop();
  return e === 'pdf' ? 'application/pdf' : e === 'docx' ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' : 'application/octet-stream';
}

export function Documents() {
  const app = useApp();
  const { db } = app;
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pick, setPick] = useState<InboxDoc | null>(null);
  const [tplModal, setTplModal] = useState<Template | 'new' | null>(null);
  const [useTpl, setUseTpl] = useState<Template | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const ingest = async (files: FileList | File[]) => {
    setBusy(true);
    let n = 0;
    for (const f of Array.from(files)) {
      try {
        const data = await f.arrayBuffer();
        const text = await extractText(f.name, data).catch(() => '');
        const parsed = parseUyapText(text);
        const sug = suggestCase(parsed, db.cases);
        const path = `inbox/${crypto.randomUUID()}-${safeName(f.name)}`;
        await app.backend.upload(path, data, mime(f.name));
        await app.backend.insert('inbox_documents', { file_name: f.name, storage_path: path, size: f.size, parsed_court: parsed.court, parsed_esas: parsed.esas, suggested_case_id: sug.caseId });
        n++;
      } catch (e: any) {
        app.toast(`${f.name}: ${e.message}`, true);
      }
    }
    await app.reload();
    setBusy(false);
    if (n) app.toast(`${n} belge okundu, eşleştirme bekliyor`);
  };

  const approve = (d: InboxDoc, caseId: string) => app.run(async () => {
    const data = await app.backend.download(d.storage_path);
    const { version } = await uploadToCase(app, caseId, d.file_name, data, 'UYAP evrakı');
    await app.backend.insert('case_events', { case_id: caseId, date: app.today, kind: 'belge', title: `Belge eklendi · ${d.file_name}`, detail: `UYAP evrakı eşleştirildi${version > 1 ? ` · sürüm ${version}` : ''}` });
    await app.backend.remove('inbox_documents', d.id);
    await app.backend.removeFile(d.storage_path).catch(() => {});
  }, 'Belge dosyaya eklendi');

  return (
    <>
      <div className="page-head"><h1>Belgeler</h1></div>

      <div className={`drop ${over ? 'over' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); if (e.dataTransfer.files.length) ingest(e.dataTransfer.files); }}>
        <UploadIcon />
        <div style={{ flex: 1 }}>
          <div className="t">{busy ? 'Okunuyor…' : "UYAP'tan indirdiğiniz evrakı buraya bırakın"}</div>
          <div className="sub" style={{ fontSize: 15, marginTop: 4 }}>PDF ve UDF. Esas numarası ve mahkeme belgeden okunur, doğru dosya önerilir.</div>
        </div>
        <button className="btn blue" onClick={() => input.current?.click()} disabled={busy}>Dosya seç</button>
        <input ref={input} type="file" multiple accept=".pdf,.udf" hidden onChange={(e) => e.target.files && ingest(e.target.files)} />
      </div>

      <div className="grid-main wide" style={{ gridTemplateColumns: 'minmax(0,1fr) 420px' }}>
        <div className="card" style={{ overflow: 'hidden' }}>
          <div className="card-head"><h2>Eşleşme bekleyen evrak ({db.inbox_documents.length})</h2></div>
          <table className="t">
            <thead><tr><th>Belge</th><th>Okunan bilgi</th><th>Önerilen dosya</th><th>İşlem</th></tr></thead>
            <tbody>
              {db.inbox_documents.map((d) => {
                const c = d.suggested_case_id ? app.cases.get(d.suggested_case_id) : undefined;
                return (
                  <tr key={d.id}>
                    <td>{d.file_name}<div className="sub" style={{ fontSize: 14 }}>{size(d.size)}</div></td>
                    <td>{d.parsed_esas ? <>{d.parsed_court ?? 'Mahkeme okunamadı'}<br />{d.parsed_esas} E.</> : 'Esas no okunamadı'}</td>
                    <td>{c ? <><span className="txt-green">{app.clients.get(c.client_id)?.name}</span> · {d.parsed_court && c.court.toLocaleLowerCase('tr') === d.parsed_court.toLocaleLowerCase('tr') ? 'tam eşleşme' : caseLabel(c)}</> : <span className="txt-rust">Elle seçin</span>}</td>
                    <td className="nowrap">
                      {c ? <><button className="btn primary sm" onClick={() => approve(d, c.id)}>Onayla</button> <button className="btn sm" onClick={() => setPick(d)}>Değiştir</button></>
                        : <button className="btn sm" onClick={() => setPick(d)}>Dosya seç…</button>}
                      {' '}<button className="btn sm ghost danger" title="Sil" onClick={() => confirm('Evrak silinsin mi?') && app.run(async () => { await app.backend.remove('inbox_documents', d.id); await app.backend.removeFile(d.storage_path).catch(() => {}); }, 'Silindi')}>×</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!db.inbox_documents.length && <Empty>Bekleyen evrak yok.</Empty>}
        </div>

        <div className="card pad">
          <h2>Dilekçe şablonları</h2>
          <div className="sub mt-s mb" style={{ fontSize: 15, lineHeight: 1.5 }}>Müvekkil, karşı taraf, mahkeme ve esas no seçilen dosyadan otomatik dolar; Word olarak açılır.</div>
          <div className="list">
            {[...db.templates].sort((a, b) => a.name.localeCompare(b.name, 'tr')).map((t) => (
              <div key={t.id} className="list-row click" onClick={() => setUseTpl(t)}>
                <span>{t.name}</span>
                <span className="sub" style={{ fontSize: 14 }}>v{t.version} · {initials(app.users.get(t.updated_by ?? '')?.full_name ?? '')}
                  <button className="btn sm ghost" style={{ marginLeft: 6 }} onClick={(e) => { e.stopPropagation(); setTplModal(t); }}>⋯</button>
                </span>
              </div>
            ))}
            <button className="btn block" onClick={() => setTplModal('new')}>+ Şablon ekle</button>
          </div>
        </div>
      </div>

      {pick && (
        <Modal title={`Dosya seç · ${pick.file_name}`} onClose={() => setPick(null)}>
          <CasePicker onPick={async (cid) => { setPick(null); await approve(pick, cid); }} />
        </Modal>
      )}
      {tplModal && <TemplateModal tpl={tplModal === 'new' ? null : tplModal} onClose={() => setTplModal(null)} />}
      {useTpl && <PetitionModal template={useTpl} onClose={() => setUseTpl(null)} />}
    </>
  );
}

function CasePicker({ onPick }: { onPick(id: string): void }) {
  const app = useApp();
  const [q, setQ] = useState('');
  const rows = app.db.cases.filter((c) => app.canEdit(c.id)).filter((c) => !q || `${c.court} ${c.esas_no} ${app.clients.get(c.client_id)?.name}`.toLocaleLowerCase('tr').includes(q.toLocaleLowerCase('tr')));
  return (
    <>
      <input className="inp mb" autoFocus placeholder="Esas no, mahkeme, müvekkil…" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="list" style={{ maxHeight: 360, overflow: 'auto', marginBottom: 16 }}>
        {rows.map((c) => (
          <div key={c.id} className="list-row click" onClick={() => onPick(c.id)}>
            <span>{caseLabel(c)}</span><span className="sub">{app.clients.get(c.client_id)?.name}</span>
          </div>
        ))}
      </div>
    </>
  );
}

async function loadTemplate(app: App, t: Template): Promise<Uint8Array | ArrayBuffer> {
  if (t.storage_path.startsWith('builtin:')) {
    const b = builtinTemplate(t.storage_path.slice(8));
    if (!b) throw new Error('Şablon bulunamadı');
    return b;
  }
  return app.backend.download(t.storage_path);
}

export function PetitionModal({ caseId, template, onClose }: { caseId?: string; template?: Template; onClose(): void }) {
  const app = useApp();
  const [tplId, setTplId] = useState(template?.id ?? app.db.templates[0]?.id ?? '');
  const [cid, setCid] = useState(caseId ?? '');
  const [save, setSave] = useState(true);
  const t = app.db.templates.find((x) => x.id === tplId);
  const c = cid ? app.cases.get(cid) : undefined;

  const go = async () => {
    if (!t || !c) return app.toast('Şablon ve dosya seçin.', true);
    const ok = await app.run(async () => {
      const raw = await loadTemplate(app, t);
      const data = templateData(c, app.clients.get(c.client_id)!, app.users.get(c.responsible_id));
      const out = fillTemplate(raw, data);
      const name = `${t.name} - ${c.esas_no.replace('/', '-')} - ${app.today}.docx`;
      if (save && app.canEdit(c.id)) await uploadToCase(app, c.id, `${t.name}.docx`, out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength) as ArrayBuffer, 'Şablondan oluşturuldu');
      await native.openFile(name, out);
      return true;
    }, 'Dilekçe Word olarak açıldı');
    if (ok) onClose();
  };

  return (
    <Modal title="Dilekçe oluştur" onClose={onClose} footer={<><button className="btn" onClick={onClose}>Vazgeç</button><button className="btn primary" onClick={go}>Word olarak aç</button></>}>
      <Field label="Şablon"><select value={tplId} onChange={(e) => setTplId(e.target.value)}>{app.db.templates.map((x) => <option key={x.id} value={x.id}>{x.name} (v{x.version})</option>)}</select></Field>
      {!caseId && <Field label="Dosya"><select value={cid} onChange={(e) => setCid(e.target.value)}><option value="">Seçin…</option>{app.db.cases.map((x) => <option key={x.id} value={x.id}>{caseLabel(x)} · {app.clients.get(x.client_id)?.name}</option>)}</select></Field>}
      {c && (
        <div className="notice mb">
          {app.clients.get(c.client_id)?.name} · {c.opposing_party}<br />{c.court} · {c.esas_no} E. · Av. {app.users.get(c.responsible_id)?.full_name}
        </div>
      )}
      {c && app.canEdit(c.id) && <label className="chk"><input type="checkbox" checked={save} onChange={(e) => setSave(e.target.checked)} /> Dosyanın belgelerine de kaydet (sürüm olarak)</label>}
    </Modal>
  );
}

function TemplateModal({ tpl, onClose }: { tpl: Template | null; onClose(): void }) {
  const app = useApp();
  const [name, setName] = useState(tpl?.name ?? '');
  const [file, setFile] = useState<File | null>(null);
  const save = async () => {
    if (!name) return app.toast('Ad girin.', true);
    if (!tpl && !file) return app.toast('.docx dosyası seçin.', true);
    const ok = await app.run(async () => {
      let path = tpl?.storage_path;
      if (file) {
        path = `templates/${crypto.randomUUID()}-${safeName(file.name)}`;
        await app.backend.upload(path, await file.arrayBuffer(), mime(file.name));
      }
      if (tpl) await app.backend.update('templates', tpl.id, { name, storage_path: path!, version: file ? tpl.version + 1 : tpl.version, updated_by: app.me.id, updated_at: new Date().toISOString() });
      else await app.backend.insert('templates', { name, storage_path: path!, version: 1, updated_by: app.me.id });
      return true;
    }, 'Şablon kaydedildi');
    if (ok) onClose();
  };
  const download = async () => {
    if (!tpl) return;
    try { await native.saveFile(`${tpl.name}.docx`, new Uint8Array(await loadTemplate(app, tpl) as ArrayBuffer)); } catch (e: any) { app.toast(e.message, true); }
  };
  return (
    <Modal title={tpl ? 'Şablon' : 'Yeni şablon'} onClose={onClose} footer={<>
      {tpl && <button className="btn ghost danger" style={{ marginRight: 'auto' }} onClick={() => confirm('Şablon silinsin mi?') && app.remove('templates', tpl.id, 'Silindi').then(onClose)}>Sil</button>}
      {tpl && <button className="btn" onClick={download}>Word dosyasını indir</button>}
      <button className="btn primary" onClick={save}>Kaydet</button></>}>
      <Field label="Ad"><input value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <Field label={tpl ? 'Yeni sürüm yükle (.docx)' : 'Word dosyası (.docx)'}><input type="file" accept=".docx" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></Field>
      <div className="notice">
        Word belgesinde şu alanları süslü parantezle yazın; dosyadan otomatik dolar:<br />
        {PLACEHOLDERS.map(([k, l]) => <span key={k} style={{ display: 'inline-block', marginRight: 10 }}><code>{'{' + k + '}'}</code> {l}</span>)}
      </div>
    </Modal>
  );
}

export function DocumentList({ caseId }: { caseId: string }) {
  const app = useApp();
  const docs = app.db.documents.filter((d) => d.case_id === caseId).sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''));
  const [open, setOpen] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const edit = app.canEdit(caseId);

  const upload = (files: FileList) => app.run(async () => {
    for (const f of Array.from(files)) {
      const { version } = await uploadToCase(app, caseId, f.name, await f.arrayBuffer());
      await app.backend.insert('case_events', { case_id: caseId, date: app.today, kind: 'belge', title: `Belge eklendi · ${f.name}`, detail: version > 1 ? `sürüm ${version}` : null });
    }
  }, 'Yüklendi');

  const openVersion = async (path: string, name: string) => {
    try {
      const data = await app.backend.download(path);
      await native.openFile(name, new Uint8Array(data));
      app.backend.logExport(`Belge açıldı: ${name}`, caseId).catch(() => {});
    } catch (e: any) { app.toast(e.message, true); }
  };

  return (
    <div>
      {edit && (
        <div className={`drop ${over ? 'over' : ''}`} style={{ padding: '14px 20px', marginBottom: 16 }}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); upload(e.dataTransfer.files); }}>
          <div style={{ flex: 1 }}>Belgeyi buraya bırakın. Aynı adla yüklenen belge <b>yeni sürüm</b> olur.</div>
          <button className="btn sm blue" onClick={() => input.current?.click()}>Dosya seç</button>
          <input ref={input} type="file" multiple hidden onChange={(e) => e.target.files && upload(e.target.files)} />
        </div>
      )}
      <div className="list">
        {docs.map((d) => {
          const versions = app.db.document_versions.filter((v) => v.document_id === d.id).sort((a, b) => b.version - a.version);
          const cur = versions[0];
          return (
            <div key={d.id} className="list-row" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
              <div className="between">
                <span><b>{d.name}</b> <span className="sub">· v{d.current_version}{cur ? ` · ${fmt(cur.uploaded_at?.slice(0, 10))} · ${size(cur.size)}` : ''}</span></span>
                <span className="flex">
                  {versions.length > 1 && <button className="btn sm ghost" onClick={() => setOpen(open === d.id ? null : d.id)}>Sürümler ({versions.length})</button>}
                  {cur && <button className="btn sm" onClick={() => openVersion(cur.storage_path, d.name)}>Aç</button>}
                  {edit && <button className="btn sm ghost danger" title="Belgeyi sil" onClick={() => {
                    if (!confirm(`"${d.name}" ve tüm sürümleri (${versions.length}) silinsin mi?`)) return;
                    app.run(async () => {
                      await app.backend.remove('documents', d.id);
                      for (const v of versions) await app.backend.removeFile(v.storage_path).catch(() => {});
                      await app.backend.insert('case_events', { case_id: caseId, date: app.today, kind: 'belge', title: `Belge silindi · ${d.name}` });
                    }, 'Belge silindi');
                  }}>Sil</button>}
                </span>
              </div>
              {open === d.id && (
                <div className="mt-s">
                  {versions.map((v) => (
                    <div key={v.id} className="between sub" style={{ padding: '4px 0' }}>
                      <span>v{v.version} · {fmt(v.uploaded_at?.slice(0, 10))} · {app.users.get(v.uploaded_by ?? '')?.full_name ?? ''}{v.note ? ` · ${v.note}` : ''}</span>
                      <button className="link" onClick={() => openVersion(v.storage_path, `v${v.version}_${d.name}`)}>aç</button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
        {!docs.length && <Empty>Belge yok.</Empty>}
      </div>
    </div>
  );
}
