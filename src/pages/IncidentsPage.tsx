import { useMemo, useState } from 'react';
import { ArrowUpDown, Star } from 'lucide-react';
import { Incident, IncidentStatus, Severity } from '../types';
import { SeverityBadge, StatusBadge } from '../components/Badges';

interface IncidentsPageProps {
  incidents: Incident[];
  pinnedKeys: string[];
  onTogglePin: (key: string) => void;
  onOpenInvestigation: (key: string) => void;
  onUpdateStatus: (key: string, status: IncidentStatus) => void;
}

type SortKey = 'id' | 'severity' | 'detectedAt' | 'status' | 'confidence';
const SEV_ORDER: Record<Severity, number> = { Critical: 4, High: 3, Medium: 2, Low: 1 };

export function IncidentsPage({
  incidents,
  pinnedKeys,
  onTogglePin,
  onOpenInvestigation,
  onUpdateStatus
}: IncidentsPageProps) {
  const [query, setQuery] = useState('');
  const [sevFilter, setSevFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [svcFilter, setSvcFilter] = useState<string>('');
  const [sortBy, setSortBy] = useState<SortKey>('detectedAt');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const services = useMemo(() => Array.from(new Set(incidents.map((i) => i.service))), [incidents]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = incidents.filter((inc) => {
      if (sevFilter && inc.severity !== sevFilter) return false;
      if (statusFilter && inc.status !== statusFilter) return false;
      if (svcFilter && inc.service !== svcFilter) return false;
      if (!q) return true;
      return `${inc.id} ${inc.title} ${inc.service} ${inc.rootCause.title} ${inc.rootCause.explanation}`
        .toLowerCase()
        .includes(q);
    });
    return [...list].sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'id') cmp = a.id.localeCompare(b.id);
      else if (sortBy === 'severity') cmp = SEV_ORDER[a.severity] - SEV_ORDER[b.severity];
      else if (sortBy === 'confidence') cmp = a.confidence - b.confidence;
      else if (sortBy === 'status') cmp = a.status.localeCompare(b.status);
      else cmp = a.detectedAt.localeCompare(b.detectedAt);
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [incidents, query, sevFilter, statusFilter, svcFilter, sortBy, sortDir]);

  const toggleSort = (k: SortKey) => {
    if (sortBy === k) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortBy(k);
      setSortDir('desc');
    }
  };

  const countBySev = (s: string) => (s ? incidents.filter((i) => i.severity === s).length : incidents.length);

  return (
    <div className="page-enter">
      <div className="eyebrow">Queue &amp; Triage</div>
      <h1>Incident Management</h1>
      <p className="sub">
        {incidents.length} tracked incident(s). Filter, sort, pin favorites to the sidebar, or click any row to inspect
        its full 4-stage read-only investigation.
      </p>

      <div className="row" style={{ marginBottom: 12 }}>
        {['', 'Critical', 'High', 'Medium', 'Low'].map((sev) => (
          <button key={sev || 'all'} className={`chip ${sevFilter === sev ? 'on' : ''}`} onClick={() => setSevFilter(sev)}>
            {sev || 'All'} <span className="k">({countBySev(sev)})</span>
          </button>
        ))}
      </div>

      <div className="card">
        <div className="row" style={{ marginBottom: 14 }}>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search ID, incident, service, or root cause…"
            style={{ flex: 1, minWidth: 220 }}
          />
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Status filter">
            <option value="">All statuses</option>
            {['Detected', 'Investigating', 'Acknowledged', 'Diagnosis completed', 'Diagnosis uncertain', 'Closed'].map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <select value={svcFilter} onChange={(e) => setSvcFilter(e.target.value)} aria-label="Service filter">
            <option value="">All services</option>
            {services.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <button
            onClick={() => {
              setQuery('');
              setSevFilter('');
              setStatusFilter('');
              setSvcFilter('');
            }}
          >
            Clear filters
          </button>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th style={{ width: 38 }} />
                <th className="sortable" onClick={() => toggleSort('id')}>
                  ID <ArrowUpDown size={11} style={{ verticalAlign: 'middle' }} />
                </th>
                <th>Incident</th>
                <th className="sortable" onClick={() => toggleSort('severity')}>
                  Severity <ArrowUpDown size={11} style={{ verticalAlign: 'middle' }} />
                </th>
                <th>Service</th>
                <th className="sortable" onClick={() => toggleSort('detectedAt')}>
                  Detected <ArrowUpDown size={11} style={{ verticalAlign: 'middle' }} />
                </th>
                <th className="sortable" onClick={() => toggleSort('status')}>
                  Status <ArrowUpDown size={11} style={{ verticalAlign: 'middle' }} />
                </th>
                <th className="sortable" onClick={() => toggleSort('confidence')}>
                  Confidence <ArrowUpDown size={11} style={{ verticalAlign: 'middle' }} />
                </th>
                <th>Quick action</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length ? (
                filtered.map((inc) => {
                  const pinned = pinnedKeys.includes(inc.key);
                  return (
                    <tr
                      key={inc.key}
                      className={`row-click ${inc.status === 'Detected' ? 'row-new' : ''}`}
                      onClick={() => onOpenInvestigation(inc.key)}
                    >
                      <td onClick={(e) => e.stopPropagation()}>
                        <button
                          className="icon-btn"
                          style={{ padding: 5, border: 'none', background: 'transparent', color: pinned ? 'var(--wn)' : 'var(--t3)' }}
                          onClick={() => onTogglePin(inc.key)}
                          title={pinned ? 'Unpin incident' : 'Pin incident to sidebar'}
                        >
                          <Star size={14} fill={pinned ? 'currentColor' : 'none'} />
                        </button>
                      </td>
                      <td className="mono">{inc.id}</td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{inc.title}</div>
                        <div className="k" style={{ fontSize: 11.5 }}>
                          {inc.metric}: {inc.observed} ({inc.deviation})
                          {inc.simulated && <> · <span className="badge badge-neu">sim</span></>}
                          {inc.customIngested && <> · <span className="badge badge-ac">ingested</span></>}
                        </div>
                      </td>
                      <td>
                        <SeverityBadge severity={inc.severity} />
                      </td>
                      <td>{inc.service}</td>
                      <td className="mono">{inc.detectedAt}</td>
                      <td>
                        <StatusBadge status={inc.status} />
                      </td>
                      <td className="mono">
                        {['Detected', 'Investigating'].includes(inc.status)
                          ? 'Pending'
                          : inc.confidence >= 60
                            ? `${inc.confidence}%`
                            : 'Uncertain'}
                      </td>
                      <td onClick={(e) => e.stopPropagation()}>
                        {inc.status !== 'Closed' ? (
                          <button
                            style={{ padding: '4px 9px', fontSize: 11.5 }}
                            onClick={() => onUpdateStatus(inc.key, 'Closed')}
                          >
                            Close
                          </button>
                        ) : (
                          <button
                            style={{ padding: '4px 9px', fontSize: 11.5 }}
                            onClick={() =>
                              onUpdateStatus(inc.key, inc.confidence < 60 ? 'Diagnosis uncertain' : 'Diagnosis completed')
                            }
                          >
                            Reopen
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={9} className="k" style={{ textAlign: 'center', padding: 30 }}>
                    No incidents match your filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
