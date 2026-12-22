import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, Trash2, Zap } from 'lucide-react';
import { AnomalyScenarioType, Incident } from '../types';
import { computeStats, formatTimeNow, generateSeries } from '../utils/engine';
import { MetricChart } from '../components/MetricChart';

interface MonitoringPageProps {
  incidents: Incident[];
  currentIncident: Incident;
  defaultSigma: number;
  onDetected: (type: AnomalyScenarioType, rule: string) => Incident;
  onClearGenerated: () => void;
  onOpenIncident: (key: string) => void;
}

const AFFECTED_METRICS: Record<AnomalyScenarioType, string[]> = {
  db: ['lat', 'err', 'dbc'],
  cpu: ['cpu', 'lat'],
  api: ['lat', 'err', 'net', 'thr'],
  queue: ['qd', 'lat']
};

interface StreamState {
  lat: number[];
  err: number[];
  cpu: number[];
  mem: number[];
  net: number[];
  thr: number[];
  dbc: number[];
  qd: number[];
  flags: number[];
}

function initialStream(): StreamState {
  return {
    lat: generateSeries(60, 200, 40, 11),
    err: generateSeries(60, 0.4, 0.2, 12),
    cpu: generateSeries(60, 38, 8, 13),
    mem: generateSeries(60, 61, 3, 14),
    net: generateSeries(60, 420, 60, 15),
    thr: generateSeries(60, 1800, 200, 16),
    dbc: generateSeries(60, 34, 6, 17),
    qd: generateSeries(60, 1200, 150, 18),
    flags: Array(60).fill(0)
  };
}

const SCENARIO_LABELS: Record<AnomalyScenarioType, string> = {
  db: 'Database latency spike',
  cpu: 'CPU spike',
  api: 'API degradation',
  queue: 'Queue backlog'
};

export function MonitoringPage({
  currentIncident,
  defaultSigma,
  onDetected,
  onClearGenerated,
  onOpenIncident
}: MonitoringPageProps) {
  const [scenario, setScenario] = useState<AnomalyScenarioType>('db');
  const [paused, setPaused] = useState(false);
  const [tickMs, setTickMs] = useState(1000);
  const [sigma, setSigma] = useState(defaultSigma);
  const [stream, setStream] = useState<StreamState>(initialStream);
  const [feed, setFeed] = useState<Array<{ id: string; time: string; text: string; alert?: boolean; incKey?: string }>>([]);
  const [lastTick, setLastTick] = useState(formatTimeNow());

  const spikeRef = useRef(0);
  const detectedRef = useRef(false);
  const scenarioRef = useRef<AnomalyScenarioType>(scenario);
  const sigmaRef = useRef(sigma);
  const streamRef = useRef<StreamState>(stream);
  scenarioRef.current = scenario;
  sigmaRef.current = sigma;
  streamRef.current = stream;

  useEffect(() => {
    if (paused) return;
    const timer = window.setInterval(() => {
      const q = Math.random();
      const activeScenario = scenarioRef.current;
      const activeSigma = sigmaRef.current;
      const spk = spikeRef.current;
      const m = spk > 0 ? 15 - spk : 0;
      const prev = streamRef.current;

      let lat = 200 + (q - 0.5) * 40;
      let err = Math.max(0.05, 0.4 + (q - 0.5) * 0.2);
      let cpu = 38 + (q - 0.5) * 8;
      const flag = spk > 0 ? 1 : 0;

      if (spk > 0) {
        if (activeScenario === 'cpu') {
          cpu = Math.min(99, cpu + m * 4.5);
          lat += m * 12;
        } else if (activeScenario === 'queue') {
          lat += m * 48;
          err += m * 0.05;
        } else {
          lat += m * (activeScenario === 'db' ? 145 : 112);
          err += Math.max(0, m - 4) * 0.32;
        }
        spikeRef.current = spk - 1;
      }

      const slow = spk > 0 && (activeScenario === 'db' || activeScenario === 'api');
      const next: StreamState = {
        lat: [...prev.lat.slice(1), Number(lat.toFixed(1))],
        err: [...prev.err.slice(1), Number(err.toFixed(2))],
        cpu: [...prev.cpu.slice(1), Number(cpu.toFixed(1))],
        mem: [...prev.mem.slice(1), Number((61 + (q - 0.5) * 3 + (activeScenario === 'cpu' ? m * 0.3 : 0)).toFixed(1))],
        net: [...prev.net.slice(1), Number((420 + (q - 0.5) * 60 - (activeScenario === 'api' ? m * 8 : 0)).toFixed(1))],
        thr: [...prev.thr.slice(1), Number((1800 + (q - 0.5) * 200 - (slow ? m * 45 : 0)).toFixed(0))],
        dbc: [...prev.dbc.slice(1), Number(Math.min(100, 34 + (q - 0.5) * 6 + (activeScenario === 'db' ? m * 5 : 0)).toFixed(0))],
        qd: [...prev.qd.slice(1), Number((1200 + (q - 0.5) * 150 + (activeScenario === 'queue' ? m * 1400 : 0)).toFixed(0))],
        flags: [...prev.flags.slice(1), flag]
      };

      streamRef.current = next;
      setStream(next);

      const { mean, std } = computeStats(next.lat.slice(0, 40));
      const threshold = mean + activeSigma * (std || 1);
      const now = formatTimeNow();
      setLastTick(now);

      if (!detectedRef.current && next.lat.slice(-3).every((v) => v > threshold)) {
        detectedRef.current = true;
        const inc = onDetected(
          activeScenario,
          `Sustained deviation: 3 consecutive samples above mean + ${activeSigma}σ (baseline ${mean.toFixed(0)} ms, observed ${lat.toFixed(0)} ms)`
        );
        setFeed((f) => [
          {
            id: `${Date.now()}-a`,
            time: now,
            text: `ANOMALY ${inc.id} created · rule: mean + ${activeSigma}σ (${SCENARIO_LABELS[activeScenario]})`,
            alert: true,
            incKey: inc.key
          },
          ...f
        ].slice(0, 20));
      } else {
        setFeed((f) => [
          { id: `${Date.now()}-s`, time: now, text: `sample lat=${lat.toFixed(0)}ms err=${err.toFixed(2)}% cpu=${cpu.toFixed(0)}%` },
          ...f
        ].slice(0, 20));
      }

      if (detectedRef.current && spikeRef.current === 0) {
        detectedRef.current = false;
      }
    }, tickMs);
    return () => window.clearInterval(timer);
  }, [paused, tickMs, onDetected]);

  const startScenario = () => {
    detectedRef.current = false;
    spikeRef.current = 14;
    setFeed((f) => [
      { id: `${Date.now()}-start`, time: formatTimeNow(), text: `[injected] ${SCENARIO_LABELS[scenario]} scenario started` },
      ...f
    ].slice(0, 20));
  };

  const resetSim = () => {
    spikeRef.current = 0;
    detectedRef.current = false;
    setStream(initialStream());
    setFeed([]);
  };

  const anomalyRanges: Array<[number, number]> = [];
  let start = -1;
  stream.flags.forEach((f, idx) => {
    if (f && start < 0) start = idx;
    if ((!f || idx === stream.flags.length - 1) && start >= 0) {
      anomalyRanges.push([start, idx]);
      start = -1;
    }
  });

  const latStats = computeStats(stream.lat.slice(0, 40));
  const latThreshold = latStats.mean + sigma * (latStats.std || 1);
  const abnormalNow = stream.flags[stream.flags.length - 1] === 1;

  const cards: Array<{ label: string; unit: string; key: keyof Omit<StreamState, 'flags'>; color: string; decimals?: number }> = [
    { label: 'Request latency', unit: 'ms', key: 'lat', color: 'var(--wn)' },
    { label: 'Error rate', unit: '%', key: 'err', color: 'var(--cr)', decimals: 2 },
    { label: 'CPU utilisation', unit: '%', key: 'cpu', color: 'var(--ac)' },
    { label: 'Memory utilisation', unit: '%', key: 'mem', color: 'var(--ac)' },
    { label: 'Network traffic', unit: 'Mbps', key: 'net', color: 'var(--ac)' },
    { label: 'Throughput', unit: 'req/s', key: 'thr', color: 'var(--ok)' },
    { label: 'DB connections', unit: 'of 100', key: 'dbc', color: 'var(--wn)' },
    { label: 'Queue depth', unit: 'msgs', key: 'qd', color: 'var(--wn)' }
  ];

  const dataSources = [
    ['Metrics store', 'Simulated', 'Live stream (browser)', 'metrics'],
    ['Application logs', 'Simulated', 'Snapshot per incident', 'logs'],
    ['Event stream', 'Simulated', 'Live sample feed', 'event'],
    ['Database statistics', 'Simulated', 'pg_stat_activity snapshot', 'postgres'],
    ['External payment provider', 'Unavailable', 'No read connection', 'provider']
  ];

  return (
    <div className="page-enter">
      <div className="row" style={{ alignItems: 'flex-end', marginBottom: 6 }}>
        <div>
          <div className="eyebrow">Telemetry Stream &amp; Detector</div>
          <h1>Live Monitoring</h1>
        </div>
        <span className="sp" />
        <span className="badge badge-wn">SIMULATED STREAM</span>
        <span className="mono k">{paused ? 'Paused' : `Streaming · ${lastTick}`}</span>
      </div>
      <p className="sub">
        Real-time metrics generated in your browser. Anomaly detection evaluates a rolling <b>mean + {sigma}σ</b> rule
        over the first 40 baseline samples (dashed red line on Request Latency). Three consecutive breaches trigger an
        automatic incident and agentic investigation.
      </p>

      <div className="card">
        <div className="row">
          <select value={scenario} onChange={(e) => setScenario(e.target.value as AnomalyScenarioType)} aria-label="Anomaly scenario">
            {(Object.keys(SCENARIO_LABELS) as AnomalyScenarioType[]).map((k) => (
              <option key={k} value={k}>
                {SCENARIO_LABELS[k]}
              </option>
            ))}
          </select>
          <button className="btn-primary" onClick={startScenario}>
            <Zap size={14} /> Trigger Anomaly
          </button>
          <button onClick={() => setPaused((p) => !p)}>
            {paused ? <Play size={14} /> : <Pause size={14} />}
            {paused ? 'Resume' : 'Pause'}
          </button>
          <select value={sigma} onChange={(e) => setSigma(Number(e.target.value))} aria-label="Detection sensitivity">
            <option value={2.5}>2.5σ (High sensitivity)</option>
            <option value={3}>3.0σ (Balanced)</option>
            <option value={4}>4.0σ (Standard)</option>
            <option value={5}>5.0σ (Strict)</option>
          </select>
          <select value={tickMs} onChange={(e) => setTickMs(Number(e.target.value))} aria-label="Tick speed">
            <option value={500}>0.5s tick</option>
            <option value={1000}>1.0s tick</option>
            <option value={2000}>2.0s tick</option>
          </select>
          <button onClick={resetSim}>
            <RotateCcw size={14} /> Reset stream
          </button>
          <button onClick={onClearGenerated}>
            <Trash2 size={14} /> Clear generated
          </button>
        </div>
      </div>

      <div className="grid g3">
        {cards.map((c) => {
          const vals = stream[c.key];
          const latest = vals[vals.length - 1];
          const isAffected = AFFECTED_METRICS[scenario].includes(c.key);
          return (
            <div className="card" key={c.key}>
              <div className="row">
                <span className="k">{c.label}</span>
                <span className="sp" />
                {c.key === 'lat' && (
                  <span className="mono k" style={{ color: 'var(--cr)' }}>
                    thr {latThreshold.toFixed(0)} ms
                  </span>
                )}
              </div>
              <div className="row" style={{ alignItems: 'baseline', gap: 6 }}>
                <span className="v">{c.decimals ? latest.toFixed(c.decimals) : Math.round(latest)}</span>
                <span className="k">{c.unit}</span>
              </div>
              <MetricChart
                values={vals}
                color={c.color}
                unit={c.unit}
                label={c.label}
                anomalyRanges={isAffected ? anomalyRanges : []}
                threshold={c.key === 'lat' ? latThreshold : null}
              />
            </div>
          );
        })}
      </div>

      <div className="k" style={{ margin: '12px 0 16px' }}>
        <span style={{ color: 'var(--ac)' }}>▬</span> Normal signal ·{' '}
        <span style={{ color: 'var(--cr)' }}>▮</span> Abnormal region (shaded) ·{' '}
        <span style={{ color: 'var(--cr)' }}>┄</span> Mean + {sigma}σ threshold
      </div>

      <div className="grid g2">
        <div className="card">
          <h2>Service health snapshot</h2>
          {[
            ['API Gateway', abnormalNow ? 'warn' : 'ok'],
            ['Order Processing', abnormalNow ? 'crit' : 'ok'],
            ['PostgreSQL DB', abnormalNow && scenario === 'db' ? 'crit' : 'ok'],
            ['Auth Service', abnormalNow && scenario === 'cpu' ? 'crit' : 'ok'],
            ['Message Queue', abnormalNow && scenario === 'queue' ? 'crit' : 'ok']
          ].map(([name, state]) => (
            <div className="row" key={name} style={{ padding: '8px 0', borderBottom: '1px solid var(--bd)' }}>
              <span className="dot" style={{ background: `var(--${state === 'ok' ? 'ok' : state === 'warn' ? 'wn' : 'cr'})` }} />
              <span>{name}</span>
              <span className="sp" />
              <span className={`badge ${state === 'ok' ? 'badge-ok' : state === 'warn' ? 'badge-wn' : 'badge-cr'}`}>
                {state === 'ok' ? 'Healthy' : state === 'warn' ? 'Degraded' : 'Anomalous'}
              </span>
            </div>
          ))}
        </div>

        <div className="card">
          <h2>Event stream &amp; detector log</h2>
          <div className="feed mono">
            {feed.length ? (
              feed.map((f) => (
                <div className="feed-item" key={f.id}>
                  <span style={{ color: 'var(--t3)' }}>{f.time}</span>{' '}
                  {f.alert ? (
                    <button
                      onClick={() => f.incKey && onOpenIncident(f.incKey)}
                      style={{
                        border: 'none',
                        padding: 0,
                        background: 'transparent',
                        color: 'var(--cr)',
                        fontWeight: 700,
                        textDecoration: 'underline'
                      }}
                    >
                      {f.text}
                    </button>
                  ) : (
                    <span>{f.text}</span>
                  )}
                </div>
              ))
            ) : (
              <div className="k">Waiting for telemetry samples…</div>
            )}
          </div>
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <h2>Data source health (read-only connections)</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Source</th>
                <th>Status</th>
                <th>Freshness</th>
                <th>Inspected in {currentIncident.id}</th>
              </tr>
            </thead>
            <tbody>
              {dataSources.map(([name, status, freshness, key]) => (
                <tr key={name}>
                  <td>{name}</td>
                  <td>
                    <span className={`badge ${status === 'Unavailable' ? 'badge-neu' : 'badge-wn'}`}>{status}</span>
                  </td>
                  <td className="k">{freshness}</td>
                  <td>
                    {status === 'Unavailable'
                      ? 'No (unavailable)'
                      : currentIncident.steps.some((s) => s.source.toLowerCase().includes(key))
                        ? 'Yes'
                        : 'No'}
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
