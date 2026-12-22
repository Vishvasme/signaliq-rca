import { Activity, ShieldCheck, UploadCloud, Zap } from 'lucide-react';
import { Incident, PageId, RangeKey } from '../types';
import { SERVICE_NODES } from '../data/scenarios';
import { computeHealthScore, computeServiceStatuses, generateSeries, RANGE_LABELS, RANGE_SAMPLES } from '../utils/engine';
import { MetricChart } from '../components/MetricChart';
import { SeverityBadge, StatusBadge } from '../components/Badges';

const METRICS: Array<[string, string, number, number, number, string]> = [
  ['CPU utilisation', '%', 38, 10, 1, 'var(--ac)'],
  ['Memory utilisation', '%', 61, 6, 2, 'var(--ac)'],
  ['Network traffic', 'Mbps', 420, 90, 3, 'var(--ac)'],
  ['Request latency p95', 'ms', 180, 60, 4, 'var(--wn)'],
  ['Error rate', '%', 0.4, 0.3, 5, 'var(--cr)'],
  ['Throughput', 'req/s', 1800, 300, 6, 'var(--ok)']
];

interface OverviewPageProps {
  incidents: Incident[];
  range: RangeKey;
  onChangeRange: (r: RangeKey) => void;
  onNavigate: (page: PageId, incidentKey?: string) => void;
}

export function OverviewPage({ incidents, range, onChangeRange, onNavigate }: OverviewPageProps) {
  const health = computeHealthScore(incidents);
  const openIncidents = incidents.filter((i) => i.status !== 'Closed');
  const criticalOpen = openIncidents.filter((i) => i.severity === 'Critical').length;
  const resolvedCount = 14 + incidents.filter((i) => i.status === 'Closed').length;
  const uncertainOpen = openIncidents.filter((i) => i.status === 'Diagnosis uncertain').length;

  const statuses = computeServiceStatuses(incidents);
  const countBy = (state: 'ok' | 'wn' | 'cr') => Object.values(statuses).filter((s) => s.state === state).length;

  const kpis = [
    { label: 'System health', value: `${health}%`, tone: health > 85 ? 'var(--ok-tx)' : health > 70 ? 'var(--wn-tx)' : 'var(--cr)' },
    { label: 'Monitored services', value: String(Object.keys(SERVICE_NODES).length) },
    { label: 'Active anomalies', value: String(openIncidents.length) },
    { label: 'Critical incidents', value: String(criticalOpen), tone: criticalOpen > 0 ? 'var(--cr)' : undefined },
    { label: 'Resolved incidents', value: String(resolvedCount) },
    { label: 'Avg detection time', value: '48 s' },
    { label: 'Avg investigation time', value: '1 m 52 s' },
    { label: 'Uncertain diagnoses', value: String(uncertainOpen) }
  ];

  return (
    <div className="page-enter">
      <div className="row" style={{ alignItems: 'flex-end', marginBottom: 6 }}>
        <div>
          <div className="eyebrow">Operations Overview · Level 1 Agentic RCA</div>
          <h1>Infrastructure health</h1>
        </div>
        <span className="sp" />
        <button className="btn-primary" onClick={() => onNavigate('ingest')}>
          <UploadCloud size={15} /> Ingest Live Signal
        </button>
        <button onClick={() => onNavigate('monitoring')}>
          <Activity size={15} /> Live Stream
        </button>
        <button onClick={() => onNavigate('playground')}>
          <Zap size={15} /> Inject Fault
        </button>
      </div>
      <p className="sub">
        Real-time health summary across 9 monitored services. The AI agent operates strictly in read-only mode to
        observe, detect, investigate, and diagnose root causes with confidence scores and verifiable evidence.
      </p>

      <div className="grid g4" style={{ marginBottom: 16 }}>
        {kpis.map((kpi) => (
          <div className="card kpi-card card-hover" key={kpi.label}>
            <div className="k">{kpi.label}</div>
            <div className="v" style={kpi.tone ? { color: kpi.tone } : undefined}>
              {kpi.value}
            </div>
          </div>
        ))}
      </div>

      <div className="card">
        <div className="row">
          <h2 style={{ margin: 0 }}>
            <ShieldCheck size={16} style={{ color: 'var(--ok)' }} /> Infrastructure service status
          </h2>
          <span className="sp" />
          <span className="badge badge-ok">{countBy('ok')} healthy</span>
          <span className="badge badge-wn">{countBy('wn')} degraded</span>
          <span className="badge badge-cr">{countBy('cr')} critical</span>
        </div>
        <div className="k" style={{ margin: '6px 0 10px' }}>
          Health score = 100 − sum of open incident weights (Critical 8, High 5, Medium 3, Low 1). Closing an incident restores the score.
        </div>
        {Object.entries(statuses)
          .filter(([, s]) => s.state !== 'ok')
          .map(([k, s]) => (
            <div
              key={k}
              className="row"
              style={{ padding: '7px 0', borderTop: '1px solid var(--bd)' }}
            >
              <span className="dot" style={{ background: `var(--${s.state === 'cr' ? 'cr' : 'wn'})` }} />
              <b>{SERVICE_NODES[k].label}</b>
              <span className="k">{s.reason}</span>
              <span className="sp" />
              <button style={{ padding: '4px 10px', fontSize: 11.5 }} onClick={() => onNavigate('architecture')}>
                Inspect map
              </button>
            </div>
          ))}
        {Object.values(statuses).every((s) => s.state === 'ok') && (
          <div className="k" style={{ paddingTop: 6 }}>
            All 9 services are operating within normal statistical baselines.
          </div>
        )}
      </div>

      <div className="card" style={{ marginBottom: 14 }}>
        <div className="row">
          <h2 style={{ margin: 0 }}>System performance telemetry</h2>
          <span className="sp" />
          {(Object.keys(RANGE_SAMPLES) as RangeKey[]).map((r) => (
            <button
              key={r}
              className={r === range ? 'btn-on' : ''}
              onClick={() => onChangeRange(r)}
              style={{ padding: '6px 11px', fontSize: 12 }}
            >
              {RANGE_LABELS[r]}
            </button>
          ))}
        </div>
      </div>

      <div className="grid g3" style={{ marginBottom: 16 }}>
        {METRICS.map(([name, unit, baseline, variance, seed, color]) => {
          const data = generateSeries(RANGE_SAMPLES[range], baseline, variance, seed + RANGE_SAMPLES[range]);
          const latest = data[data.length - 1];
          const min = Math.min(...data);
          const max = Math.max(...data);
          const avg = data.reduce((a, b) => a + b, 0) / data.length;
          return (
            <div className="card card-hover" key={name}>
              <div className="k">{name}</div>
              <div className="row" style={{ alignItems: 'baseline', gap: 6 }}>
                <span className="v">{unit === '%' && baseline < 1 ? latest.toFixed(2) : Math.round(latest)}</span>
                <span className="k">{unit}</span>
              </div>
              <MetricChart values={data} color={color} unit={unit} label={name} />
              <div className="k mono" style={{ marginTop: 6 }}>
                min {min.toFixed(1)} · avg {avg.toFixed(1)} · max {max.toFixed(1)} · base {baseline}
              </div>
            </div>
          );
        })}
      </div>

      <div className="card">
        <div className="row" style={{ marginBottom: 8 }}>
          <h2 style={{ margin: 0 }}>Recent incidents</h2>
          <span className="sp" />
          <button style={{ padding: '5px 11px', fontSize: 12 }} onClick={() => onNavigate('incidents')}>
            View all ({incidents.length})
          </button>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>Incident</th>
                <th>Severity</th>
                <th>Service</th>
                <th>Detected</th>
                <th>Status</th>
                <th>Confidence</th>
              </tr>
            </thead>
            <tbody>
              {incidents.slice(0, 6).map((inc) => (
                <tr
                  key={inc.key}
                  className={`row-click ${inc.status === 'Detected' ? 'row-new' : ''}`}
                  onClick={() => onNavigate('investigation', inc.key)}
                >
                  <td className="mono">{inc.id}</td>
                  <td>
                    {inc.title}{' '}
                    {inc.simulated && <span className="badge badge-neu">sim</span>}
                    {inc.customIngested && <span className="badge badge-ac">ingested</span>}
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
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
