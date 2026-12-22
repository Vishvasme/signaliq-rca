import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { Incident } from '../types';
import { HISTORICAL_MATCHES } from '../data/scenarios';
import { SeverityBadge } from '../components/Badges';

interface HistoryPageProps {
  incidents: Incident[];
  currentIncident: Incident;
  onSelectIncident: (key: string) => void;
}

function bucketFor(inc: Incident): string {
  return { db: 'pool', payments: 'api', auth: 'cpu', queue: 'unk' }[inc.rootNode] || 'pool';
}

export function HistoryPage({ incidents, currentIncident: inc, onSelectIncident }: HistoryPageProps) {
  const [compareA, setCompareA] = useState(incidents[0]?.key || 'pool');
  const [compareB, setCompareB] = useState(incidents[1]?.key || 'api');
  const [openId, setOpenId] = useState<string | null>(null);

  const incA = incidents.find((i) => i.key === compareA) || incidents[0];
  const incB = incidents.find((i) => i.key === compareB) || incidents[1] || incidents[0];
  const matches = HISTORICAL_MATCHES[bucketFor(inc)] || [];

  return (
    <div className="page-enter">
      <div className="eyebrow">Institutional Memory</div>
      <h1>History &amp; Compare</h1>
      <p className="sub">
        Surface similar past incidents using root-cause and dependency pattern matching, or compare any two incidents
        side-by-side (including newly injected and custom-ingested anomalies).
      </p>

      <div className="row" style={{ marginBottom: 14 }}>
        <span className="k">Active incident:</span>
        {incidents.map((item) => (
          <button
            key={item.key}
            className={item.key === inc.key ? 'btn-on' : ''}
            onClick={() => onSelectIncident(item.key)}
            style={{ padding: '6px 11px', fontSize: 12 }}
          >
            {item.id}
          </button>
        ))}
      </div>

      <div className="card">
        <h2>
          Similar historical incidents for {inc.id} · {inc.title}
        </h2>
        {matches.map((m) => {
          const isOpen = openId === m.id;
          return (
            <div key={m.id} className={`accordion ${isOpen ? 'open' : ''}`}>
              <button className="accordion-head" onClick={() => setOpenId(isOpen ? null : m.id)}>
                {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                <span className="mono k">{m.id}</span>
                <b>{m.title}</b>
                <span className="sp" />
                <span className={`badge ${m.similarity >= 75 ? 'badge-ok' : 'badge-wn'}`}>{m.similarity}% similar</span>
              </button>
              {isOpen && (
                <div className="accordion-body">
                  <div>
                    <b style={{ color: 'var(--tx)' }}>Shared services:</b> {m.shared}
                  </div>
                  <div>
                    <b style={{ color: 'var(--tx)' }}>Previous root cause:</b> {m.cause}
                  </div>
                  <div>
                    <b style={{ color: 'var(--tx)' }}>Matching signal pattern:</b> {m.pattern}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="card">
        <h2>Side-by-side incident comparison</h2>
        <div className="row" style={{ marginBottom: 14 }}>
          <select value={compareA} onChange={(e) => setCompareA(e.target.value)} aria-label="Incident A">
            {incidents.map((i) => (
              <option key={i.key} value={i.key}>
                {i.id} — {i.title}
              </option>
            ))}
          </select>
          <span className="k">vs</span>
          <select value={compareB} onChange={(e) => setCompareB(e.target.value)} aria-label="Incident B">
            {incidents.map((i) => (
              <option key={i.key} value={i.key}>
                {i.id} — {i.title}
              </option>
            ))}
          </select>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Attribute</th>
                <th>A · {incA.id}</th>
                <th>B · {incB.id}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="k">Observed signal</td>
                <td className="mono">
                  {incA.metric}: {incA.observed} ({incA.deviation})
                </td>
                <td className="mono">
                  {incB.metric}: {incB.observed} ({incB.deviation})
                </td>
              </tr>
              <tr>
                <td className="k">Affected service</td>
                <td>{incA.service}</td>
                <td>{incB.service}</td>
              </tr>
              <tr>
                <td className="k">Severity</td>
                <td>
                  <SeverityBadge severity={incA.severity} />
                </td>
                <td>
                  <SeverityBadge severity={incB.severity} />
                </td>
              </tr>
              <tr>
                <td className="k">Root cause</td>
                <td>{incA.confidence < 60 ? 'Insufficient evidence' : incA.rootCause.title}</td>
                <td>{incB.confidence < 60 ? 'Insufficient evidence' : incB.rootCause.title}</td>
              </tr>
              <tr>
                <td className="k">Confidence score</td>
                <td className="mono">{incA.confidence}%</td>
                <td className="mono">{incB.confidence}%</td>
              </tr>
              <tr>
                <td className="k">Evidence items</td>
                <td className="mono">{incA.evidence.length}</td>
                <td className="mono">{incB.evidence.length}</td>
              </tr>
              <tr>
                <td className="k">Services in impact path</td>
                <td className="mono">{incA.highlightedNodes.length + 1}</td>
                <td className="mono">{incB.highlightedNodes.length + 1}</td>
              </tr>
              <tr>
                <td className="k">Investigation duration</td>
                <td className="mono">{(incA.steps[incA.steps.length - 1]?.offsetSec || 0) + 8} s</td>
                <td className="mono">{(incB.steps[incB.steps.length - 1]?.offsetSec || 0) + 8} s</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
