import { useState } from 'react';
import { Check, Copy, Download, FileText, Printer } from 'lucide-react';
import { Incident } from '../types';
import { SeverityBadge, StatusBadge } from '../components/Badges';
import {
  exportIncidentJSON,
  exportIncidentMarkdown,
  exportIncidentPDF,
  formatEvidenceText,
  formatReportMarkdown
} from '../utils/export';

interface ReportsPageProps {
  incidents: Incident[];
  currentIncident: Incident;
  onSelectIncident: (key: string) => void;
  onNotifyToast: (msg: string, tone?: 'info' | 'ok' | 'wn' | 'cr') => void;
}

export function ReportsPage({ incidents, currentIncident: inc, onSelectIncident, onNotifyToast }: ReportsPageProps) {
  const [copied, setCopied] = useState<'summary' | 'evidence' | null>(null);

  const copy = (text: string, which: 'summary' | 'evidence') => {
    navigator.clipboard.writeText(text).then(
      () => {
        setCopied(which);
        onNotifyToast(`${which === 'summary' ? 'Report summary' : 'Evidence list'} copied`, 'ok');
        setTimeout(() => setCopied(null), 1500);
      },
      () => onNotifyToast('Clipboard blocked by browser', 'wn')
    );
  };

  return (
    <div className="page-enter">
      <div className="no-print">
        <div className="eyebrow">Shareable Post-Incident Documentation</div>
        <h1>Diagnosis Report</h1>
        <p className="sub">
          Exportable, audit-ready root cause diagnosis report containing observed signals, read-only methodology,
          timeline, verified evidence, and recommended follow-up checks.
        </p>

        <div className="card">
          <div className="row" style={{ marginBottom: 12 }}>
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
          <div className="row" style={{ paddingTop: 10, borderTop: '1px solid var(--bd)' }}>
            <button
              className="btn-primary"
              onClick={() => {
                try {
                  exportIncidentPDF(inc);
                  onNotifyToast(`Exported ${inc.id}-diagnosis-report.pdf`, 'ok');
                } catch (err) {
                  onNotifyToast(`PDF export failed: ${err instanceof Error ? err.message : 'unknown'}`, 'cr');
                }
              }}
            >
              <Download size={14} /> Export PDF
            </button>
            <button
              onClick={() => {
                exportIncidentJSON(inc);
                onNotifyToast(`Exported ${inc.id}-diagnosis-report.json`, 'ok');
              }}
            >
              Export JSON
            </button>
            <button
              onClick={() => {
                exportIncidentMarkdown(inc);
                onNotifyToast(`Exported ${inc.id}-diagnosis-report.md`, 'ok');
              }}
            >
              Export Markdown
            </button>
            <button onClick={() => window.print()}>
              <Printer size={14} /> Print
            </button>
            <span className="sp" />
            <button onClick={() => copy(formatReportMarkdown(inc), 'summary')}>
              {copied === 'summary' ? <Check size={14} /> : <Copy size={14} />} Copy summary
            </button>
            <button onClick={() => copy(formatEvidenceText(inc), 'evidence')}>
              {copied === 'evidence' ? <Check size={14} /> : <FileText size={14} />} Copy evidence
            </button>
          </div>
        </div>
      </div>

      <article className="card" style={{ maxWidth: 920 }}>
        <div className="row" style={{ marginBottom: 8 }}>
          <h2 style={{ margin: 0, fontSize: 20 }}>
            {inc.id} · {inc.title}
          </h2>
          <span className="sp" />
          <StatusBadge status={inc.status} />
          <SeverityBadge severity={inc.severity} />
        </div>
        <div className="k mono" style={{ marginBottom: 18 }}>
          Service: {inc.service} · Detected: {inc.detectedAt} · Confidence: {inc.confidence}% · Write operations: 0
        </div>

        <h2>1. Initial abnormal signal</h2>
        <p style={{ marginTop: 0 }}>
          {inc.metric}: <b>{inc.observed}</b> vs baseline <span className="mono">{inc.baseline}</span> (
          <b style={{ color: 'var(--cr)' }}>{inc.deviation}</b>, z-score {inc.zScore}σ) at {inc.detectedAt}.{' '}
          {inc.whyAbnormal}
        </p>

        <h2>2. Read-only methodology</h2>
        <p style={{ marginTop: 0 }}>
          Automated read-only inspection across metrics, logs, distributed traces, dependency graphs, and event history.{' '}
          {inc.steps.length} data source queries executed; <b>0 mutating/write operations</b> permitted or attempted.
        </p>

        <h2>3. Investigation timeline</h2>
        <div className="timeline" style={{ marginBottom: 18 }}>
          {inc.steps.map((s, idx) => (
            <div key={s.title + idx} className={`tl-item ${s.outcome}`} style={{ marginBottom: 10 }}>
              <div className="row">
                <b className="mono">+{s.offsetSec}s</b>
                <b>{s.title}</b>
                <span className="k">({s.source})</span>
                <span className="sp" />
                <span className="mono k">{s.latencyMs}ms</span>
              </div>
              <div className="k" style={{ marginTop: 4 }}>
                {s.summary}
              </div>
            </div>
          ))}
        </div>

        <h2>4. Root cause diagnosis</h2>
        <p style={{ marginTop: 0 }}>
          <b>{inc.confidence < 60 ? 'Insufficient evidence for a definitive root cause.' : inc.rootCause.title}</b> (
          {inc.confidence}% confidence)
          <br />
          {inc.rootCause.explanation}
        </p>
        <p className="k">
          <b style={{ color: 'var(--tx)' }}>Trigger:</b> {inc.rootCause.trigger}
          <br />
          <b style={{ color: 'var(--tx)' }}>Affected components:</b> {inc.rootCause.affected}
        </p>

        <h2>5. Supporting evidence</h2>
        <ul>
          {inc.evidence.map((e) => (
            <li key={e.id} style={{ marginBottom: 6 }}>
              <span className="mono">
                <b>{e.id}</b>
              </span>{' '}
              ({e.source} @ {e.timestamp}): {e.headline} — <span className="k">{e.rationale}</span>
            </li>
          ))}
        </ul>

        <h2>6. Read-only audit summary</h2>
        <p style={{ marginTop: 0 }}>
          {inc.steps.length} read operations logged · 0 write operations attempted. Full verifiable trail available in
          the Audit Log.
        </p>

        <h2>7. Remaining uncertainties</h2>
        <p style={{ marginTop: 0 }}>{inc.unavailableSource}</p>

        <h2>8. Suggested next read-only checks</h2>
        <ul>
          {inc.nextChecks.map((c) => (
            <li key={c} style={{ marginBottom: 4 }}>
              {c}
            </li>
          ))}
        </ul>
      </article>
    </div>
  );
}
