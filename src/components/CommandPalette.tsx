import { useEffect, useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { AccentPreset, Incident, PageId } from '../types';
import { SERVICE_NODES } from '../data/scenarios';

export interface PaletteItem {
  group: string;
  label: string;
  sub?: string;
  action: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  incidents: Incident[];
  navItems: Array<{ id: PageId; label: string }>;
  onNavigate: (page: PageId, incidentKey?: string) => void;
  onToggleTheme: () => void;
  onSetAccent: (accent: AccentPreset) => void;
}

const ACCENTS: AccentPreset[] = ['cobalt', 'violet', 'emerald', 'amber', 'rose'];

export function CommandPalette({
  open,
  onClose,
  incidents,
  navItems,
  onNavigate,
  onToggleTheme,
  onSetAccent
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelected(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const items = useMemo<PaletteItem[]>(() => {
    const list: PaletteItem[] = [
      ...navItems.map((n) => ({
        group: 'Page',
        label: n.label,
        action: () => onNavigate(n.id)
      })),
      {
        group: 'Action',
        label: 'Toggle Light / Dark theme',
        action: onToggleTheme
      },
      ...ACCENTS.map((acc) => ({
        group: 'Theme',
        label: `Accent palette: ${acc}`,
        action: () => onSetAccent(acc)
      })),
      ...incidents.map((inc) => ({
        group: 'Incident',
        label: `${inc.id} · ${inc.title}`,
        sub: inc.service,
        action: () => onNavigate('investigation', inc.key)
      })),
      ...incidents.flatMap((inc) =>
        inc.evidence.map((ev) => ({
          group: 'Evidence',
          label: `${ev.id} · ${ev.headline}`,
          sub: inc.id,
          action: () => onNavigate('investigation', inc.key)
        }))
      ),
      ...Object.values(SERVICE_NODES).map((node) => ({
        group: 'Service',
        label: node.label,
        sub: node.tier,
        action: () => onNavigate('architecture')
      }))
    ];
    const q = query.trim().toLowerCase();
    if (!q) return list.slice(0, 12);
    return list
      .filter((x) => `${x.group} ${x.label} ${x.sub || ''}`.toLowerCase().includes(q))
      .slice(0, 12);
  }, [query, incidents, navItems, onNavigate, onToggleTheme, onSetAccent]);

  useEffect(() => {
    setSelected(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelected((s) => Math.min(items.length - 1, s + 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelected((s) => Math.max(0, s - 1));
      } else if (e.key === 'Enter' && items[selected]) {
        e.preventDefault();
        items[selected].action();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, items, selected, onClose]);

  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div style={{ position: 'relative', marginBottom: 10 }}>
          <Search
            size={15}
            style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--t3)' }}
          />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search pages, incidents, evidence IDs, services, or commands…"
            aria-label="Command palette search"
            style={{ width: '100%', paddingLeft: 36, paddingTop: 11, paddingBottom: 11, fontSize: 14 }}
          />
        </div>
        {items.length ? (
          items.map((item, idx) => (
            <div
              key={`${item.group}-${item.label}-${idx}`}
              className={`cp-item ${idx === selected ? 'sel' : ''}`}
              onMouseEnter={() => setSelected(idx)}
              onClick={() => {
                item.action();
                onClose();
              }}
            >
              <span className="badge badge-neu" style={{ minWidth: 74, justifyContent: 'center' }}>
                {item.group}
              </span>
              <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {item.label}
              </span>
              {item.sub && <span className="k mono">{item.sub}</span>}
            </div>
          ))
        ) : (
          <div className="k" style={{ padding: 14, textAlign: 'center' }}>
            No matching results for "{query}"
          </div>
        )}
      </div>
    </div>
  );
}
