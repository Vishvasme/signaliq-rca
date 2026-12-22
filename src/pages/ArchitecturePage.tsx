import { useState } from 'react';
import { Incident, PageId } from '../types';
import { SERVICE_EDGES, SERVICE_NODES } from '../data/scenarios';
import { computeBlastRadius, seededRand } from '../utils/engine';

interface ArchitecturePageProps {
  incidents: Incident[];
  currentIncident: Incident;
  onSelectIncident: (key: string) => void;
  onNavigate: (page: PageId, incidentKey?: string) => void;
}

export function ArchitecturePage({ incidents, currentIncident: inc, onSelectIncident, onNavigate }: ArchitecturePageProps) {
  const [selectedNodeKey, setSelectedNodeKey] = useState<string>(inc.rootNode);
  const blast = computeBlastRadius(inc);

  const selectedNode = SERVICE_NODES[selectedNodeKey] || SERVICE_NODES.db;
  const nodeSeverity =
    selectedNode.key === inc.rootNode ? 2 : inc.highlightedNodes.includes(selectedNode.key) ? 1 : 0;
  const rng = seededRand(selectedNode.key.length * 131 + nodeSeverity * 17);
  const estLatency = Math.round((42 + rng() * 55) * [1, 5.5, 16][nodeSeverity]);
  const estError = (0.12 + rng() * 0.28 + [0, 2.8, 8.4][nodeSeverity]).toFixed(2);
  const estRps = Math.round(180 + rng() * 640);
  const dependsOn = SERVICE_EDGES.filter((e) => e[0] === selectedNode.key).map((e) => SERVICE_NODES[e[1]].label);
  const usedBy = SERVICE_EDGES.filter((e) => e[1] === selectedNode.key).map((e) => SERVICE_NODES[e[0]].label);

  return (
    <div className="page-enter">
      <div className="eyebrow">Dependency Topology &amp; Blast Radius</div>
      <h1>Service Architecture</h1>
      <p className="sub">
        Select an incident to trace fault propagation across the live service graph. Click any node to inspect its
        telemetry, ownership, and upstream/downstream dependencies.
      </p>

      <div className="row" style={{ marginBottom: 14 }}>
        {incidents.map((item) => (
          <button
            key={item.key}
            className={item.key === inc.key ? 'btn-on' : ''}
            onClick={() => {
              onSelectIncident(item.key);
              setSelectedNodeKey(item.rootNode);
            }}
            style={{ padding: '6px 11px', fontSize: 12 }}
          >
            {item.id}
          </button>
        ))}
      </div>

      <div className="card table-wrap">
        <svg viewBox="0 0 885 330" style={{ minWidth: 680, width: '100%' }} role="img" aria-label="Service architecture map">
          {SERVICE_EDGES.map(([from, to]) => {
            const a = SERVICE_NODES[from];
            const b = SERVICE_NODES[to];
            const hot =
              (inc.highlightedNodes.includes(from) && (inc.highlightedNodes.includes(to) || to === inc.rootNode)) ||
              (to === inc.rootNode && inc.highlightedNodes.includes(from)) ||
              (from === inc.rootNode && inc.highlightedNodes.includes(to));
            return (
              <line
                key={`${from}-${to}`}
                x1={a.x + 70}
                y1={a.y}
                x2={b.x - 70}
                y2={b.y}
                stroke={hot ? 'var(--cr)' : 'var(--bd2)'}
                strokeWidth={hot ? 2.6 : 1.5}
                strokeDasharray={hot ? '6 4' : undefined}
              >
                {hot && <animate attributeName="stroke-dashoffset" values="20;0" dur="1s" repeatCount="indefinite" />}
              </line>
            );
          })}

          {Object.values(SERVICE_NODES).map((node) => {
            const isRoot = node.key === inc.rootNode;
            const isImpacted = inc.highlightedNodes.includes(node.key);
            const col = isRoot ? 'cr' : isImpacted ? 'wn' : 'ok';
            const isSelected = node.key === selectedNode.key;
            return (
              <g
                key={node.key}
                className="svg-node"
                tabIndex={0}
                onClick={() => setSelectedNodeKey(node.key)}
                onKeyDown={(e) => e.key === 'Enter' && setSelectedNodeKey(node.key)}
              >
                <rect
                  x={node.x - 70}
                  y={node.y - 29}
                  width={140}
                  height={58}
                  rx={10}
                  fill={isSelected ? `var(--${col}-soft)` : 'var(--sf)'}
                  stroke={`var(--${col})`}
                  strokeWidth={isSelected ? 2.8 : 1.8}
                />
                <text x={node.x} y={node.y - 5} textAnchor="middle" fill="var(--tx)" fontSize={12} fontWeight={700}>
                  {node.label}
                </text>
                <text x={node.x} y={node.y + 14} textAnchor="middle" fill={`var(--${col})`} fontSize={10.5} fontWeight={600}>
                  {isRoot ? 'Root suspect' : isImpacted ? 'Impacted' : 'Healthy'}
                </text>
              </g>
            );
          })}
        </svg>
        <div className="k" style={{ marginTop: 8 }}>
          <span style={{ color: 'var(--cr)' }}>■</span> Suspected origin ·{' '}
          <span style={{ color: 'var(--wn)' }}>■</span> Impacted ·{' '}
          <span style={{ color: 'var(--ok)' }}>■</span> Healthy · Animated dashed line = active fault propagation path
        </div>
      </div>

      <div className="card">
        <div className="row" style={{ marginBottom: 12 }}>
          <h2 style={{ margin: 0 }}>
            {selectedNode.label}{' '}
            <span className={`badge ${['badge-ok', 'badge-wn', 'badge-cr'][nodeSeverity]}`}>
              {['Healthy', 'Impacted', 'Root suspect'][nodeSeverity]}
            </span>
          </h2>
          <span className="badge badge-neu">{selectedNode.tier}</span>
          <span className="mono k">owner: {selectedNode.owner}</span>
          <span className="mono k">{selectedNode.version}</span>
          <span className="sp" />
          <button style={{ padding: '5px 10px', fontSize: 12 }} onClick={() => onNavigate('investigation', inc.key)}>
            Investigate {inc.id}
          </button>
        </div>
        <div className="grid g4">
          <div>
            <div className="k">Estimated latency p95</div>
            <b className="mono">{estLatency} ms</b>
          </div>
          <div>
            <div className="k">Error rate</div>
            <b className="mono">{estError}%</b>
          </div>
          <div>
            <div className="k">Throughput</div>
            <b className="mono">{estRps} req/s</b>
          </div>
          <div>
            <div className="k">Depends on</div>
            <span>{dependsOn.join(', ') || 'None (leaf node)'}</span>
          </div>
        </div>
        <div className="k" style={{ marginTop: 10 }}>
          <b style={{ color: 'var(--tx)' }}>Used by:</b> {usedBy.join(', ') || 'End users (edge entrypoint)'}
        </div>
      </div>

      <div className="card">
        <h2>Blast radius · {inc.id}</h2>
        <div className="grid g4">
          {[
            ['Suspected origin', blast.origin, 'var(--cr)'],
            ['Directly affected', blast.direct, 'var(--wn-tx)'],
            ['Indirectly affected', blast.indirect, 'var(--ac)'],
            ['Unaffected', blast.unaffected, 'var(--ok-tx)']
          ].map(([title, list, color]) => (
            <div key={title as string}>
              <b style={{ color: color as string }}>{title as string}</b>
              {(list as string[]).length ? (
                (list as string[]).map((k) => (
                  <div key={k} className="k" style={{ marginTop: 4 }}>
                    {SERVICE_NODES[k]?.label || k}
                  </div>
                ))
              ) : (
                <div className="k" style={{ marginTop: 4 }}>
                  None
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
