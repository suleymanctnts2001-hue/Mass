import { useMemo, useState } from 'react';
import { useApp, type Route } from '../store';
import { matches } from '../lib/format';
import { caseLabel } from '../lib/derive';

interface Item { group: string; label: string; sub?: string; route: Route }

export function CommandPalette({ onClose }: { onClose(): void }) {
  const { db, go, clients } = useApp();
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);

  const items = useMemo<Item[]>(() => {
    if (!q.trim()) return [];
    const out: Item[] = [];
    for (const c of db.clients) if (matches([c.name, c.tckn, c.vkn, c.city, c.contact_person], q)) out.push({ group: 'Müvekkiller', label: c.name, sub: c.vkn ? `VKN ${c.vkn}` : c.city ?? '', route: { page: 'clients', id: c.id } });
    for (const c of db.cases) {
      const cl = clients.get(c.client_id);
      if (matches([c.esas_no, c.court, c.opposing_party, c.case_type, cl?.name, c.esas_no + ' E'], q))
        out.push({ group: 'Dosyalar', label: caseLabel(c), sub: `${cl?.name ?? ''} · ${c.case_type}`, route: { page: 'case', id: c.id } });
    }
    for (const d of db.documents) if (matches([d.name], q)) out.push({ group: 'Belgeler', label: d.name, sub: caseLabel(db.cases.find((c) => c.id === d.case_id)!), route: { page: 'case', id: d.case_id, tab: 'docs' } });
    return out.slice(0, 40);
  }, [q, db, clients]);

  const pick = (i: Item) => { go(i.route); onClose(); };

  let lastGroup = '';
  return (
    <div className="palette" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="box">
        <input
          autoFocus
          placeholder="Müvekkil, esas no, mahkeme, karşı taraf, belge ara…"
          value={q}
          onChange={(e) => { setQ(e.target.value); setSel(0); }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') onClose();
            if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(s + 1, items.length - 1)); }
            if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
            if (e.key === 'Enter' && items[sel]) pick(items[sel]);
          }}
        />
        <div className="res">
          {q && !items.length && <div className="empty">Sonuç yok</div>}
          {items.map((it, i) => {
            const head = it.group !== lastGroup ? <div className="grp">{it.group}</div> : null;
            lastGroup = it.group;
            return (
              <div key={i}>
                {head}
                <div className={`item ${i === sel ? 'sel' : ''}`} onMouseEnter={() => setSel(i)} onClick={() => pick(it)}>
                  <span>{it.label}</span>
                  <span className="sub">{it.sub}</span>
                </div>
              </div>
            );
          })}
          {!q && <div className="empty">Kısayol: Ctrl+K / ⌘K</div>}
        </div>
      </div>
    </div>
  );
}
