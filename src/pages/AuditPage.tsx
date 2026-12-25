import { useEffect, useMemo, useState } from 'react';
import { Download, RefreshCw, ShieldAlert, ShieldCheck } from 'lucide-react';
import { ApprovalDecision, BackendAuditEntry, BlockedAttempt, Incident } from '../types';
import { PERMISSION_MATRIX } from '../data/scenarios';
import { exportAuditCSV } from '../utils/export';

interface AuditPageProps {
  incidents: Incident[];
  blockedAttempts: BlockedAttempt[];
  approvalDecisions: Record<string, ApprovalDecision[]>;
  onSimulateBlockedWrite: (action: string, target: string) => void;
  onNotifyToast: (msg: string, tone?: 'info' | 'ok' | 'wn' | 'cr') => void;
}

export function AuditPage({
  incidents,
  blockedAttempts,
  approvalDecisions,
  onSimulateBlockedWrite,
  onNotifyToast
}: AuditPageProps) {
  const [search, setSearch] = useState('');
  const [incFilter, setIncFilter] = useState('');
  const [backendEntries, setBackendEntries] = useState<BackendAuditEntry[]>([]);

  const loadBackendAudit = async () => {
    try {
      const resp = await fetch('http://127.0.0.1:8000/api/audit');
      if (!resp.ok) return;
      const data = (await resp.json()) as { entries?: BackendAuditEntry[] };
      if (Array.isArray(data.entries)) {
        setBackendEntries(data.entries);
      }
    } catch {
      // Backend optional in standalone mode
    }
  };

  useEffect(() => {
    void loadBackendAudit();
  }, []);

  const auditRows = useMemo(() => {
    const readRows = incidents.flatMap((inc) =>
      inc.steps.map((s, idx) => ({
        id: `AUD-${inc.id.slice(4)}-${idx + 1}`,
        incidentId: inc.id,
        timestamp: `${inc.detectedAt} +${s.offsetSec}s`,
        operation: `READ · ${s.title}`,
        source: s.source,
        query: s.readQuery,
        latencyMs: s.latencyMs,
        result: /unavailable/i.test(s.summary)
          ? 'Source unavailable'
          : s.outcome === 'Evidence'
            ? 'Read OK · evidence found'
            : 'Read OK · checked',
        kind: 'read' as const
      }))
    );

    const backendApprovalRows = backendEntries
      .filter((e) => e.tool === 'human_approval_gate')
      .map((e, idx) => ({
        id: `GATE-BE-${idx + 1}`,
        incidentId: e.incident_id,
        timestamp: e.ts,
        operation: `DECISION · ${String(e.args?.decision || 'LOGGED')} (${String(e.args?.reviewer || 'Reviewer')})`,
        source: 'human_approval_gate',
        query: `POST /api/approvals/${e.incident_id}/decision`,
        latencyMs: 0,
        result: 'Logged · 0 changes applied',
        kind: 'decision' as const
      }));

    const localApprovalRows = Object.values(approvalDecisions)
      .flat()
      .filter((d) => d.source !== 'backend')
      .map((d, idx) => ({
        id: `GATE-LOC-${idx + 1}`,
        incidentId: d.incident_id,
        timestamp: d.audit_ts || 'local',
        operation: `DECISION · ${d.decision} (${d.reviewer})`,
        source: 'human_approval_gate',
        query: `DECISION ${d.decision} (no execution)`,
        latencyMs: 0,
        result: 'Logged · 0 changes applied',
        kind: 'decision' as const
      }));

    const rows = [...backendApprovalRows, ...localApprovalRows, ...readRows];
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (incFilter && r.incidentId !== incFilter) return false;
      if (!q) return true;
      return `${r.id} ${r.incidentId} ${r.operation} ${r.source} ${r.query}`.toLowerCase().includes(q);
    });
  }, [incidents, backendEntries, approvalDecisions, search, incFilter]);

  return (
    <div className="page-enter">
      <div className="row" style={{ alignItems: 'flex-end', marginBottom: 6 }}>
        <div>
          <div className="eyebrow">Safety &amp; Read-Only Compliance</div>
          <h1>Read-Only Audit Log</h1>
        </div>
        <span className="sp" />
        <span className="badge badge-ok">
          <ShieldCheck size={13} /> {auditRows.length} READS · 0 WRITES EXECUTED
        </span>
      </div>
      <p className="sub">
        Every tool call issued by the agentic workflow is recorded here. Mutating operations are hard-blocked at the
        guardrail layer — test it yourself below.
      </p>

      {/* Guardrail Simulator */}
      <div className="card" style={{ borderColor: 'color-mix(in srgb, var(--ok) 35%, var(--bd))' }}>
        <div className="row" style={{ marginBottom: 8 }}>
          <h2 style={{ margin: 0 }}>
            <ShieldAlert size={16} style={{ color: 'var(--wn)' }} /> Test read-only guardrail policy
          </h2>
          <span className="sp" />
          <span className="k">Blocked write attempts logged: <b>{blockedAttempts.length}</b></span>
        </div>
        <div className="k" style={{ marginBottom: 10 }}>
          Attempt a prohibited mutating operation against production systems to verify SignalIQ intercepts and denies it
          before execution:
        </div>
        <div className="row">
          <button
            className="btn-danger"
            onClick={() => onSimulateBlockedWrite('RESTART_SERVICE', 'orders-deployment')}
          >
            Attempt Restart Pod
          </button>
          <button
            className="btn-danger"
            onClick={() => onSimulateBlockedWrite('ALTER_CONFIG', 'pg_max_connections=200')}
          >
            Attempt Modify DB Config
          </button>
          <button
            className="btn-danger"
            onClick={() => onSimulateBlockedWrite('DELETE_ROWS', 'orders_prod.sessions')}
          >
            Attempt Delete Data
          </button>
        </div>

        {blockedAttempts.length > 0 && (
          <div style={{ marginTop: 12 }}>
            {blockedAttempts.slice(0, 5).map((b) => (
              <div
                key={b.id}
                className="row"
                style={{ padding: '7px 0', borderTop: '1px solid var(--bd)', fontSize: 12 }}
              >
                <span className="badge badge-cr">BLOCKED</span>
                <span className="mono">{b.time}</span>
                <b className="mono">{b.action}</b>
                <span className="k">→ {b.target}</span>
                <span className="sp" />
                <span className="k">{b.reason}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="card">
        <div className="row" style={{ marginBottom: 12 }}>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search audit ID, operation, source, or query…"
            style={{ flex: 1, minWidth: 220 }}
          />
          <select value={incFilter} onChange={(e) => setIncFilter(e.target.value)} aria-label="Filter by incident">
            <option value="">All incidents</option>
            {incidents.map((i) => (
              <option key={i.id} value={i.id}>
                {i.id}
              </option>
            ))}
          </select>
          <button onClick={() => void loadBackendAudit()} title="Refresh backend audit_log.jsonl">
            <RefreshCw size={14} /> Refresh
          </button>
          <button
            onClick={() => {
              exportAuditCSV(incidents);
              onNotifyToast('Exported signaliq-audit-log.csv', 'ok');
            }}
          >
            <Download size={14} /> Export CSV
          </button>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Audit ID</th>
                <th>Incident</th>
                <th>Timestamp</th>
                <th>Operation</th>
                <th>Data source</th>
                <th>Latency</th>
                <th>Result</th>
                <th>Permission</th>
              </tr>
            </thead>
            <tbody>
              {auditRows.map((row, idx) => (
                <tr key={`${row.id}-${idx}`}>
                  <td className="mono">{row.id}</td>
                  <td className="mono">{row.incidentId}</td>
                  <td className="mono">{row.timestamp}</td>
                  <td>{row.operation}</td>
                  <td className="k">{row.source}</td>
                  <td className="mono k">{row.latencyMs}ms</td>
                  <td className="k">{row.result}</td>
                  <td>
                    <span className={`badge ${row.kind === 'decision' ? 'badge-ac' : 'badge-ok'}`}>
                      {row.kind === 'decision' ? 'Human gate · 0 writes' : 'Allowed · read-only'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <h2>Read-only permission matrix</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Capability</th>
                <th>Category</th>
                <th>Policy</th>
                <th>Enforcement mechanism</th>
              </tr>
            </thead>
            <tbody>
              {PERMISSION_MATRIX.map((p) => (
                <tr key={p.label}>
                  <td>{p.label}</td>
                  <td className="k">{p.category}</td>
                  <td>
                    <span className={`badge ${p.allowed ? 'badge-ok' : 'badge-cr'}`}>
                      {p.allowed ? 'Allowed' : 'Blocked'}
                    </span>
                  </td>
                  <td className="k">{p.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
