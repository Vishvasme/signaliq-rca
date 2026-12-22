import { useState } from 'react';
import { ArrowRight, CheckCircle2, Plug, RefreshCw, Sparkles, UploadCloud, Zap } from 'lucide-react';
import { Incident, StructuredDiagnosis } from '../types';
import { SERVICE_NODES } from '../data/scenarios';
import { analyzeCustomSignal, CustomSignalResult } from '../utils/engine';
import { MetricChart } from '../components/MetricChart';
import { SeverityBadge } from '../components/Badges';

interface BackendHealth {
  status: string;
  mode: string;
  prometheus_url: string;
  prometheus_connected: boolean;
  fault_mode: string;
  samples_buffered: number;
}

interface SignalIngestPageProps {
  defaultSigma: number;
  nextSeq: number;
  onCreateIncident: (inc: Incident) => void;
  onOpenInvestigation: (key: string) => void;
}

const PRESETS = [
  {
    name: 'PostgreSQL Pool Spike',
    service: 'Order Processing Service',
    metricName: 'p95_order_latency_ms',
    unit: 'ms',
    values: '198, 212, 205, 195, 220, 209, 215, 202, 208, 218, 206, 224, 590, 1280, 2140, 2890, 2760, 2410',
    logs:
      '14:00:40Z INFO batch-export-daily started holding 63 db connections\n14:01:08Z ERROR HikariPool-1 timeout acquiring connection from pool (active=100/100, waiting=37)\n14:01:30Z WARN pg_stat_activity reached max_connections limit'
  },
  {
    name: 'External Payment Timeout',
    service: 'API Gateway',
    metricName: 'gateway_checkout_p99_ms',
    unit: 'ms',
    values: '310, 325, 318, 305, 322, 314, 330, 315, 319, 324, 680, 1490, 1920, 1860, 1790',
    logs:
      '09:40:55Z WARN vendor_client upstream timeout after 1500ms on POST /v2/charge\n09:41:10Z ERROR payment gateway returned 504 on /checkout\n09:41:22Z INFO external payment API TTFB elevated'
  },
  {
    name: 'Auth Bot Login Burst',
    service: 'Authentication Service',
    metricName: 'auth_cpu_utilization',
    unit: '%',
    values: '33, 36, 35, 34, 37, 35, 38, 34, 36, 35, 58, 79, 94, 92, 95',
    logs:
      '18:15:50Z WARN LOGIN_FAILED rate surged to 4120/min from 14 CIDR blocks\n18:16:10Z WARN bcrypt password hash CPU saturation detected\n18:16:30Z INFO no deployment changes in last 24h'
  },
  {
    name: 'Healthy Signal (No Anomaly)',
    service: 'Frontend Web',
    metricName: 'edge_ttfb_ms',
    unit: 'ms',
    values: '42, 44, 41, 43, 45, 42, 44, 43, 41, 46, 44, 43, 45, 42, 44',
    logs: '12:00:01Z INFO all edge pops reporting normal latency'
  }
];

export function SignalIngestPage({ defaultSigma, nextSeq, onCreateIncident, onOpenInvestigation }: SignalIngestPageProps) {
  const [service, setService] = useState(PRESETS[0].service);
  const [metricName, setMetricName] = useState(PRESETS[0].metricName);
  const [unit, setUnit] = useState(PRESETS[0].unit);
  const [valuesText, setValuesText] = useState(PRESETS[0].values);
  const [logsText, setLogsText] = useState(PRESETS[0].logs);
  const [sigma, setSigma] = useState(defaultSigma);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CustomSignalResult | null>(null);

  // Live FastAPI + optional Prometheus connector state
  const [backendUrl, setBackendUrl] = useState('http://127.0.0.1:8000');
  const [backendHealth, setBackendHealth] = useState<BackendHealth | null>(null);
  const [backendLoading, setBackendLoading] = useState(false);
  const [backendMsg, setBackendMsg] = useState<{ tone: 'ok' | 'wn' | 'cr'; text: string } | null>(null);
  const [backendIncidentKey, setBackendIncidentKey] = useState<string | null>(null);

  const checkBackend = async () => {
    setBackendLoading(true);
    setBackendMsg(null);
    try {
      const resp = await fetch(`${backendUrl.replace(/\/$/, '')}/api/health`);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = (await resp.json()) as BackendHealth;
      setBackendHealth(data);
      setBackendMsg({
        tone: 'ok',
        text: data.prometheus_connected
          ? `Connected! Reading live metrics from Prometheus (${data.prometheus_url}).`
          : `Connected to FastAPI backend (fallback mode — Prometheus not detected at ${data.prometheus_url}).`
      });
    } catch {
      setBackendHealth(null);
      setBackendMsg({
        tone: 'cr',
        text: 'Backend not reachable. Start backend/start-backend.bat (http://127.0.0.1:8000), or use the standalone analyzer below.'
      });
    } finally {
      setBackendLoading(false);
    }
  };

  const triggerBackendFault = async (mode: string, label: string) => {
    setBackendLoading(true);
    setBackendMsg(null);
    try {
      const resp = await fetch(`${backendUrl.replace(/\/$/, '')}/demo/inject/${mode}`, { method: 'POST' });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      await checkBackend();
      setBackendMsg({
        tone: 'wn',
        text:
          mode === 'healthy'
            ? 'Demo target app reset to healthy baseline.'
            : `Injected "${label}" on demo target app. Click "Run Read-Only Agent" to diagnose it!`
      });
    } catch {
      setBackendMsg({ tone: 'cr', text: 'Could not reach backend demo target endpoint.' });
      setBackendLoading(false);
    }
  };

  const runBackendAgent = async () => {
    setBackendLoading(true);
    setBackendMsg(null);
    setBackendIncidentKey(null);
    try {
      const resp = await fetch(`${backendUrl.replace(/\/$/, '')}/api/agent/investigate?sigma=${sigma}`);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const payload = (await resp.json()) as {
        detected: boolean;
        source: string;
        message: string;
        diagnosis?: StructuredDiagnosis | null;
        incident: Incident | null;
      };
      if (!payload.detected || !payload.incident) {
        setBackendMsg({ tone: 'ok', text: payload.message || 'System healthy — no anomaly detected.' });
        return;
      }
      const uniqueInc: Incident = {
        ...payload.incident,
        structuredDiagnosis: payload.diagnosis ?? payload.incident.structuredDiagnosis,
        key: `${payload.incident.id}-${Date.now()}`
      };
      onCreateIncident(uniqueInc);
      setBackendIncidentKey(uniqueInc.key);
      setBackendMsg({
        tone: 'ok',
        text: `[${payload.source}] ${payload.message}`
      });
    } catch {
      setBackendMsg({ tone: 'cr', text: 'Failed to run backend read-only agent. Make sure FastAPI is running.' });
    } finally {
      setBackendLoading(false);
    }
  };

  const applyPreset = (p: (typeof PRESETS)[number]) => {
    setService(p.service);
    setMetricName(p.metricName);
    setUnit(p.unit);
    setValuesText(p.values);
    setLogsText(p.logs);
    setError(null);
    setResult(null);
  };

  const handleAnalyze = () => {
    setError(null);
    try {
      const res = analyzeCustomSignal(
        { service, metricName, unit, valuesText, logsText, thresholdSigma: sigma },
        nextSeq
      );
      setResult(res);
      if (res.incident) {
        onCreateIncident(res.incident);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to parse signal payload.');
    }
  };

  const anomalyRanges: Array<[number, number]> = result?.anomalousIndices.length
    ? [[result.anomalousIndices[0], result.anomalousIndices[result.anomalousIndices.length - 1]]]
    : [];

  return (
    <div className="page-enter">
      <div className="eyebrow">Live Data Platform Intake · Read-Only Analyzer</div>
      <h1>Custom Signal Analyzer</h1>
      <p className="sub">
        Connect directly to the beginner-friendly <b>FastAPI + Prometheus read-only backend</b>, or paste any metric
        time-series and log snippet below to run client-side <b>z-score anomaly detection</b> and spawn a full 4-stage
        investigation.
      </p>

      {/* Live Backend Connector */}
      <div className="card" style={{ borderColor: 'color-mix(in srgb, var(--ac) 34%, var(--bd))' }}>
        <div className="row" style={{ marginBottom: 8 }}>
          <h2 style={{ margin: 0 }}>
            <Plug size={16} style={{ color: 'var(--ac)' }} /> Connect Live Read-Only Backend (FastAPI + Optional Prometheus)
          </h2>
          <span className="sp" />
          {backendHealth ? (
            <span className={`badge ${backendHealth.prometheus_connected ? 'badge-ok' : 'badge-wn'}`}>
              {backendHealth.prometheus_connected ? 'Prometheus Live' : 'Backend Connected (Fallback)'}
            </span>
          ) : (
            <span className="badge badge-neu">Disconnected</span>
          )}
        </div>
        <div className="k" style={{ marginBottom: 10 }}>
          Start <code>backend/start-backend.bat</code> (no Docker required) to stream live telemetry &amp; logs. The AI
          agent strictly executes read-only <code>GET</code> queries.
        </div>

        <div className="row" style={{ marginBottom: 10 }}>
          <input
            value={backendUrl}
            onChange={(e) => setBackendUrl(e.target.value)}
            aria-label="Live backend URL"
            placeholder="http://127.0.0.1:8000"
            className="mono"
            style={{ minWidth: 240, flex: 1 }}
          />
          <button onClick={checkBackend} disabled={backendLoading}>
            <RefreshCw size={14} /> Check Connection
          </button>
          <button className="btn-primary" onClick={runBackendAgent} disabled={backendLoading}>
            <Sparkles size={14} /> Run Read-Only Agent (GET)
          </button>
        </div>

        <div className="row" style={{ paddingTop: 10, borderTop: '1px solid var(--bd)' }}>
          <span className="k">
            <Zap size={13} style={{ verticalAlign: 'middle' }} /> Demo target fault injection:
          </span>
          <span className="badge badge-neu" title="Local demo harness only — never called by the read-only agent">
            Demo control plane (not used by agent)
          </span>
          <button style={{ padding: '5px 10px', fontSize: 12 }} onClick={() => triggerBackendFault('db-pool', 'DB Pool Exhaustion')} disabled={backendLoading}>
            DB Pool
          </button>
          <button style={{ padding: '5px 10px', fontSize: 12 }} onClick={() => triggerBackendFault('downstream-api', 'External API Timeout')} disabled={backendLoading}>
            API Timeout
          </button>
          <button style={{ padding: '5px 10px', fontSize: 12 }} onClick={() => triggerBackendFault('cpu-spike', 'Auth CPU Spike')} disabled={backendLoading}>
            CPU Spike
          </button>
          <button style={{ padding: '5px 10px', fontSize: 12 }} onClick={() => triggerBackendFault('queue-backlog', 'Queue Backlog (Uncertain)')} disabled={backendLoading}>
            Queue Backlog
          </button>
          <button style={{ padding: '5px 10px', fontSize: 12 }} onClick={() => triggerBackendFault('healthy', 'Healthy')} disabled={backendLoading}>
            Reset Healthy
          </button>
          {backendIncidentKey && (
            <>
              <span className="sp" />
              <button className="btn-primary" style={{ padding: '5px 11px', fontSize: 12 }} onClick={() => onOpenInvestigation(backendIncidentKey)}>
                Open Investigation <ArrowRight size={13} />
              </button>
            </>
          )}
        </div>

        {backendMsg && (
          <div
            className={backendMsg.tone === 'ok' ? 'alert-ok' : 'alert-warn'}
            style={{
              marginTop: 10,
              ...(backendMsg.tone === 'cr'
                ? { color: 'var(--cr)', borderLeftColor: 'var(--cr)', background: 'var(--cr-soft)' }
                : {})
            }}
          >
            {backendMsg.text}
          </div>
        )}
      </div>

      <div className="row" style={{ marginBottom: 14 }}>
        <span className="k">Load sample payload:</span>
        {PRESETS.map((p) => (
          <button key={p.name} className="chip" onClick={() => applyPreset(p)}>
            {p.name}
          </button>
        ))}
      </div>

      <div className="grid g2" style={{ alignItems: 'start' }}>
        <div className="card">
          <h2>
            <UploadCloud size={16} style={{ color: 'var(--ac)' }} /> Signal payload (read-only input)
          </h2>
          <div className="grid g2" style={{ marginBottom: 12 }}>
            <div>
              <label className="k" htmlFor="ing-svc">
                Affected service
              </label>
              <select
                id="ing-svc"
                value={service}
                onChange={(e) => setService(e.target.value)}
                style={{ width: '100%', marginTop: 4 }}
              >
                {Object.values(SERVICE_NODES).map((n) => (
                  <option key={n.key} value={n.label}>
                    {n.label}
                  </option>
                ))}
                <option value="Order Processing Service">Order Processing Service</option>
                <option value="Authentication Service">Authentication Service</option>
              </select>
            </div>
            <div>
              <label className="k" htmlFor="ing-sigma">
                Detection threshold (σ)
              </label>
              <select
                id="ing-sigma"
                value={sigma}
                onChange={(e) => setSigma(Number(e.target.value))}
                style={{ width: '100%', marginTop: 4 }}
              >
                <option value={2.5}>2.5σ (High sensitivity)</option>
                <option value={3}>3.0σ (Balanced)</option>
                <option value={4}>4.0σ (Standard)</option>
                <option value={5}>5.0σ (Strict)</option>
              </select>
            </div>
            <div>
              <label className="k" htmlFor="ing-metric">
                Metric name
              </label>
              <input
                id="ing-metric"
                value={metricName}
                onChange={(e) => setMetricName(e.target.value)}
                style={{ width: '100%', marginTop: 4 }}
              />
            </div>
            <div>
              <label className="k" htmlFor="ing-unit">
                Unit
              </label>
              <input
                id="ing-unit"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                style={{ width: '100%', marginTop: 4 }}
              />
            </div>
          </div>

          <div style={{ marginBottom: 12 }}>
            <label className="k" htmlFor="ing-values">
              Metric time-series samples (comma, space, JSON array, or newline separated — min 6 numbers)
            </label>
            <textarea
              id="ing-values"
              rows={4}
              value={valuesText}
              onChange={(e) => setValuesText(e.target.value)}
              style={{ width: '100%', marginTop: 4 }}
            />
          </div>

          <div style={{ marginBottom: 14 }}>
            <label className="k" htmlFor="ing-logs">
              Optional read-only log lines (used for root-cause correlation)
            </label>
            <textarea
              id="ing-logs"
              rows={4}
              value={logsText}
              onChange={(e) => setLogsText(e.target.value)}
              style={{ width: '100%', marginTop: 4 }}
              placeholder="Paste error logs, trace messages, or events..."
            />
          </div>

          {error && (
            <div className="alert-warn" style={{ marginBottom: 12, color: 'var(--cr)', borderLeftColor: 'var(--cr)', background: 'var(--cr-soft)' }}>
              {error}
            </div>
          )}

          <button className="btn-primary" onClick={handleAnalyze}>
            <Sparkles size={15} /> Run Read-Only Detection &amp; Diagnosis
          </button>
        </div>

        <div className="card">
          <h2>Detection &amp; diagnosis preview</h2>
          {!result ? (
            <div className="k" style={{ padding: '28px 10px', textAlign: 'center' }}>
              Click <b>Run Read-Only Detection &amp; Diagnosis</b> to evaluate the signal against its baseline, chart
              threshold breaches, and automatically spawn an incident investigation.
            </div>
          ) : (
            <>
              <div className={result.detected ? 'alert-warn' : 'alert-ok'} style={{ marginBottom: 14 }}>
                {result.detected ? (
                  <>
                    <b>Anomaly detected!</b> Peak sample #{result.peakIndex + 1} reached{' '}
                    <span className="mono">
                      {result.peakValue} {unit}
                    </span>{' '}
                    (z-score <span className="mono">{result.peakZScore}σ</span> &gt; {sigma}σ). Incident{' '}
                    <span className="mono">{result.incident?.id}</span> has been added to your workspace.
                  </>
                ) : (
                  <div className="row">
                    <CheckCircle2 size={16} />
                    <span>
                      <b>No anomaly detected.</b> Peak z-score ({result.peakZScore}σ) remained below the {sigma}σ
                      threshold ({result.threshold} {unit}).
                    </span>
                  </div>
                )}
              </div>

              <div className="grid g4" style={{ marginBottom: 12 }}>
                <div>
                  <div className="k">Baseline μ</div>
                  <b className="mono">
                    {result.baselineMean} {unit}
                  </b>
                </div>
                <div>
                  <div className="k">Std Dev σ</div>
                  <b className="mono">{result.baselineStd}</b>
                </div>
                <div>
                  <div className="k">Threshold</div>
                  <b className="mono" style={{ color: 'var(--cr)' }}>
                    {result.threshold} {unit}
                  </b>
                </div>
                <div>
                  <div className="k">Breaches</div>
                  <b className="mono">
                    {result.anomalousIndices.length}/{result.values.length}
                  </b>
                </div>
              </div>

              <MetricChart
                values={result.values}
                threshold={result.threshold}
                anomalyRanges={anomalyRanges}
                color={result.detected ? 'var(--wn)' : 'var(--ok)'}
                unit={unit}
                height={130}
                label="Ingested metric series"
              />

              {result.incident && (
                <div style={{ marginTop: 16, paddingTop: 14, borderTop: '1px solid var(--bd)' }}>
                  <div className="row" style={{ marginBottom: 8 }}>
                    <SeverityBadge severity={result.incident.severity} />
                    <b>{result.incident.rootCause.title}</b>
                    <span className="sp" />
                    <span className="badge badge-ac">Confidence {result.incident.confidence}%</span>
                  </div>
                  <p className="k" style={{ margin: '0 0 12px', lineHeight: 1.6 }}>
                    {result.incident.rootCause.explanation}
                  </p>
                  <button className="btn-primary" onClick={() => onOpenInvestigation(result.incident!.key)}>
                    Open Full 4-Stage Investigation <ArrowRight size={15} />
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
