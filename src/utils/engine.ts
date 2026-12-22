import { AnomalyScenarioType, Incident, RangeKey, Severity } from '../types';
import { BASE_INCIDENTS, SERVICE_EDGES, SERVICE_NODES } from '../data/scenarios';

export const RANGE_SAMPLES: Record<RangeKey, number> = {
  '15m': 30,
  '1h': 40,
  '6h': 48,
  '24h': 60,
  '7d': 70
};

export const RANGE_LABELS: Record<RangeKey, string> = {
  '15m': '15 min',
  '1h': '1 hour',
  '6h': '6 hours',
  '24h': '24 hours',
  '7d': '7 days'
};

export function seededRand(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function generateSeries(length: number, baseline: number, variance: number, seed: number): number[] {
  return Array.from({ length }, (_, i) => {
    const r = seededRand(seed + i * 7)();
    return Number((baseline + (r - 0.5) * variance + Math.sin(i / 5) * variance * 0.3).toFixed(2));
  });
}

export function computeStats(values: number[]) {
  if (!values.length) return { mean: 0, std: 0, min: 0, max: 0 };
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length;
  const std = Math.sqrt(variance);
  return {
    mean,
    std,
    min: Math.min(...values),
    max: Math.max(...values)
  };
}

export function computeHealthScore(incidents: Incident[]): number {
  const weights: Record<Severity, number> = { Critical: 8, High: 5, Medium: 3, Low: 1 };
  const penalty = incidents
    .filter((i) => i.status !== 'Closed')
    .reduce((sum, i) => sum + (weights[i.severity] || 0), 0);
  return Math.max(0, 100 - penalty);
}

export function computeServiceStatuses(incidents: Incident[]): Record<string, { state: 'ok' | 'wn' | 'cr'; reason: string }> {
  const result: Record<string, { state: 'ok' | 'wn' | 'cr'; reason: string }> = {};
  Object.keys(SERVICE_NODES).forEach((k) => {
    result[k] = { state: 'ok', reason: 'Operating within normal baseline' };
  });
  incidents
    .filter((i) => i.status !== 'Closed')
    .forEach((i) => {
      i.highlightedNodes.forEach((k) => {
        if (result[k] && result[k].state === 'ok') {
          result[k] = { state: 'wn', reason: `Impacted by ${i.id}: ${i.title}` };
        }
      });
      if (result[i.rootNode]) {
        result[i.rootNode] = { state: 'cr', reason: `Suspected origin — ${i.id}: ${i.rootCause.title}` };
      }
    });
  return result;
}

export function computeBlastRadius(incident: Incident) {
  const adj = (k: string) =>
    SERVICE_EDGES.filter((e) => e[0] === k || e[1] === k).map((e) => (e[0] === k ? e[1] : e[0]));
  const direct: string[] = [];
  const indirect: string[] = [];
  const unaffected: string[] = [];
  const neighbors = adj(incident.rootNode);

  Object.keys(SERVICE_NODES).forEach((k) => {
    if (k === incident.rootNode) return;
    if (incident.highlightedNodes.includes(k)) {
      if (neighbors.includes(k)) direct.push(k);
      else indirect.push(k);
    } else {
      unaffected.push(k);
    }
  });
  return { origin: [incident.rootNode], direct, indirect, unaffected };
}

export function formatTimeNow(): string {
  return new Date().toLocaleTimeString([], { hour12: false });
}

export function createSimulatedIncident(type: AnomalyScenarioType, seq: number, detectionRule: string): Incident {
  const map: Record<AnomalyScenarioType, { baseKey: string; title: string }> = {
    db: { baseKey: 'pool', title: 'Database latency spike' },
    api: { baseKey: 'api', title: 'API degradation' },
    cpu: { baseKey: 'cpu', title: 'CPU spike' },
    queue: { baseKey: 'unk', title: 'Queue backlog' }
  };
  const chosen = map[type];
  const base = BASE_INCIDENTS[chosen.baseKey];
  const id = `INC-${2050 + seq}`;
  return {
    ...base,
    id,
    key: id,
    title: chosen.title,
    detectedAt: formatTimeNow(),
    status: 'Detected',
    detectionRule,
    simulated: true
  };
}

export interface CustomSignalInput {
  service: string;
  metricName: string;
  unit: string;
  valuesText: string;
  logsText: string;
  thresholdSigma: number;
}

export interface CustomSignalResult {
  values: number[];
  baselineMean: number;
  baselineStd: number;
  threshold: number;
  peakValue: number;
  peakIndex: number;
  peakZScore: number;
  anomalousIndices: number[];
  detected: boolean;
  incident?: Incident;
}

export function analyzeCustomSignal(input: CustomSignalInput, seq: number): CustomSignalResult {
  const rawTokens = input.valuesText
    .replace(/[\[\]]/g, ' ')
    .split(/[\s,;]+/)
    .map((t) => Number(t.trim()))
    .filter((n) => Number.isFinite(n));

  if (rawTokens.length < 6) {
    throw new Error('Please enter at least 6 numeric metric samples (comma, space, or newline separated).');
  }

  const baseCount = Math.max(4, Math.floor(rawTokens.length * 0.65));
  const baselineSlice = rawTokens.slice(0, baseCount);
  const { mean, std } = computeStats(baselineSlice);
  const safeStd = std > 0 ? std : Math.max(0.01, Math.abs(mean) * 0.05);
  const threshold = mean + input.thresholdSigma * safeStd;

  const anomalousIndices: number[] = [];
  let peakValue = rawTokens[0];
  let peakIndex = 0;

  rawTokens.forEach((v, idx) => {
    if (v > peakValue) {
      peakValue = v;
      peakIndex = idx;
    }
    if (v > threshold) anomalousIndices.push(idx);
  });

  const peakZScore = Number(((peakValue - mean) / safeStd).toFixed(1));
  const detected = anomalousIndices.length >= 1;

  if (!detected) {
    return {
      values: rawTokens,
      baselineMean: Number(mean.toFixed(2)),
      baselineStd: Number(safeStd.toFixed(2)),
      threshold: Number(threshold.toFixed(2)),
      peakValue,
      peakIndex,
      peakZScore,
      anomalousIndices,
      detected: false
    };
  }

  const logsLower = input.logsText.toLowerCase();
  const hasPool = /pool|connection|pg_stat|postgres|timeout acquiring|deadlock|max_conn/.test(logsLower);
  const hasDownstream = /upstream|vendor|stripe|payment|502|504|gateway|downstream|external|charge/.test(logsLower);
  const hasCpu = /cpu|login|bcrypt|hash|bot|stuffing|401|failed login|rate limit/.test(logsLower);
  const hasQueue = /queue|consumer|backlog|kafka|rabbit|drain|lag/.test(logsLower);

  let category: AnomalyScenarioType = 'db';
  let causeTitle = 'Resource contention / anomalous metric saturation';
  let causeExp =
    'The ingested telemetry crossed the configured statistical threshold. Automated keyword & correlation analysis mapped the signal to the closest operational failure mode.';
  let rootNode = 'orders';
  let hl = ['gateway', 'frontend'];
  let confidence = 68;
  let severity: Severity = peakZScore > 8 ? 'Critical' : peakZScore > 5 ? 'High' : 'Medium';

  if (hasPool) {
    causeTitle = 'Database connection pool saturation (signal match)';
    causeExp =
      'Ingested metric spike correlates with connection-pool exhaustion signatures found in the supplied log snippet. Requests likely queued waiting for available database connections.';
    rootNode = 'db';
    hl = ['orders', 'gateway', 'frontend'];
    confidence = Math.min(93, 72 + Math.min(20, anomalousIndices.length * 4));
  } else if (hasDownstream) {
    causeTitle = 'Downstream / external API latency degradation';
    causeExp =
      'The metric spike aligns with upstream timeout or gateway error signatures in the supplied logs, suggesting a slow third-party or downstream dependency.';
    rootNode = 'payments';
    hl = ['gateway', 'frontend', 'ext'];
    confidence = Math.min(90, 68 + Math.min(20, anomalousIndices.length * 4));
  } else if (hasCpu) {
    causeTitle = 'Compute saturation from abnormal request workload';
    causeExp =
      'Elevated telemetry correlates with authentication / CPU-heavy request patterns detected in the log stream.';
    rootNode = 'auth';
    hl = ['gateway'];
    confidence = Math.min(86, 65 + Math.min(18, anomalousIndices.length * 4));
  } else if (hasQueue) {
    causeTitle = 'Insufficient evidence — consumer queue backlog';
    causeExp =
      'Queue-related terms were matched, but no direct downstream error trace was provided. Additional read-only DB or consumer DEBUG logs are required.';
    rootNode = 'queue';
    hl = ['orders'];
    confidence = 46;
  }

  const pctDev = mean > 0 ? Math.round(((peakValue - mean) / mean) * 100) : 0;
  const id = `INC-${2100 + seq}`;
  const now = formatTimeNow();
  const logLines = input.logsText
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const incident: Incident = {
    id,
    key: id,
    title: `${input.metricName} anomaly (${input.service})`,
    service: input.service,
    severity,
    metric: input.metricName,
    observed: `${peakValue.toLocaleString()} ${input.unit}`.trim(),
    baseline: `${mean.toFixed(1)} ${input.unit}`.trim(),
    deviation: `${pctDev >= 0 ? '+' : ''}${pctDev.toLocaleString()}%`,
    zScore: peakZScore,
    detectedAt: now,
    status: confidence < 60 ? 'Diagnosis uncertain' : 'Diagnosis completed',
    confidence,
    rootNode,
    highlightedNodes: hl,
    whyAbnormal: `Peak sample #${peakIndex + 1} (${peakValue} ${input.unit}) exceeded mean + ${input.thresholdSigma}σ (${threshold.toFixed(1)} ${input.unit}) with a peak z-score of ${peakZScore}σ across ${anomalousIndices.length} abnormal sample(s).`,
    detectionRule: `Live Ingest z-score > ${input.thresholdSigma.toFixed(1)}σ (baseline computed from first ${baseCount}/${rawTokens.length} samples)`,
    rootCause: {
      title: causeTitle,
      explanation: causeExp,
      trigger: logLines[0] ? `Log trigger: "${logLines[0].slice(0, 96)}"` : `Sustained threshold breach starting at sample #${anomalousIndices[0] + 1}`,
      affected: `${SERVICE_NODES[rootNode]?.label || input.service}, ${hl.map((k) => SERVICE_NODES[k]?.label || k).join(', ')}`
    },
    steps: [
      {
        title: 'Ingest & validate live metric series',
        source: 'Custom Data Platform Payload',
        category: 'Metrics',
        summary: `Parsed ${rawTokens.length} numeric samples for "${input.metricName}". Baseline mean=${mean.toFixed(1)}, σ=${safeStd.toFixed(2)}.`,
        outcome: 'Evidence',
        offsetSec: 0,
        latencyMs: 14,
        readQuery: `READ payload://ingest/${id}/metrics?metric=${encodeURIComponent(input.metricName)}`,
        rawPreview: JSON.stringify({ samples: rawTokens.length, baseline: Number(mean.toFixed(2)), std: Number(safeStd.toFixed(2)), threshold: Number(threshold.toFixed(2)) })
      },
      {
        title: 'Run statistical anomaly detector',
        source: 'SignalIQ Z-Score Engine',
        category: 'Metrics',
        summary: `Detected ${anomalousIndices.length} sample(s) above ${threshold.toFixed(1)} ${input.unit}. Peak z-score = ${peakZScore}σ.`,
        outcome: 'Evidence',
        offsetSec: 2,
        latencyMs: 9,
        readQuery: `EVAL zscore(value, baseline_mean, baseline_std) > ${input.thresholdSigma}`,
        rawPreview: JSON.stringify({ anomalous_indices: anomalousIndices.slice(0, 12), peak: peakValue, z_score: peakZScore })
      },
      {
        title: 'Inspect supplied application logs',
        source: 'Ingested Log Stream',
        category: 'Logs',
        summary: logLines.length
          ? `Scanned ${logLines.length} log line(s). Matched pattern: ${hasPool ? 'DB pool' : hasDownstream ? 'Downstream API' : hasCpu ? 'CPU/Auth surge' : hasQueue ? 'Queue lag' : 'Generic anomaly'}.`
          : 'No log lines were supplied with this signal. Diagnosis relies on metric statistics only.',
        outcome: logLines.length ? 'Evidence' : 'None',
        offsetSec: 5,
        latencyMs: 18,
        readQuery: `READ payload://ingest/${id}/logs?mode=readonly`,
        rawPreview: JSON.stringify({ line_count: logLines.length, sample: logLines[0] || '(none)' })
      },
      {
        title: 'Map service blast radius',
        source: 'Service dependency map',
        category: 'Dependencies',
        summary: `Attributed root suspect node to ${SERVICE_NODES[rootNode]?.label || input.service} with ${hl.length} upstream/downstream impacted services.`,
        outcome: 'Completed',
        offsetSec: 8,
        latencyMs: 11,
        readQuery: `GET /topology/v1/subgraph?root=${rootNode}&mode=readonly`,
        rawPreview: JSON.stringify({ rootNode, impacted: hl })
      }
    ],
    evidence: [
      {
        id: `EV-${seq}01`,
        source: 'Ingested metric series',
        category: 'Metrics',
        timestamp: now,
        headline: `Peak ${peakValue} ${input.unit} vs baseline ${mean.toFixed(1)} ${input.unit} (${peakZScore}σ)`,
        rationale: 'Statistically significant deviation verified across the ingested window.',
        detail: `${anomalousIndices.length} of ${rawTokens.length} samples exceeded the ${input.thresholdSigma}σ threshold (${threshold.toFixed(1)} ${input.unit}).`,
        weight: 42
      },
      ...(logLines.length
        ? logLines.slice(0, 3).map((line, i) => ({
            id: `EV-${seq}0${i + 2}`,
            source: 'Supplied log stream',
            category: 'Logs' as const,
            timestamp: now,
            headline: line.slice(0, 88),
            rationale: 'Correlated log entry from the same ingestion window.',
            detail: line,
            weight: 18
          }))
        : [])
    ],
    alternatives: [
      { cause: causeTitle, supporting: `EV-${seq}01${logLines.length ? `, EV-${seq}02` : ''}`, contradicting: 'None found', confidence },
      { cause: 'Transient sampling noise', supporting: '—', contradicting: `Peak z-score is ${peakZScore}σ`, confidence: Math.max(4, Math.round((100 - confidence) * 0.6)) },
      { cause: 'Unmonitored downstream fault', supporting: logLines.length ? '—' : 'No logs supplied', contradicting: '—', confidence: Math.max(4, 100 - confidence - Math.round((100 - confidence) * 0.6)) }
    ],
    causalChain: ['Anomalous trigger', `${SERVICE_NODES[rootNode]?.label || input.service} impact`, `${input.metricName} ↑ (${peakZScore}σ)`],
    nextChecks: [
      'Attach additional read-only database or trace spans for higher diagnostic confidence.',
      'Compare this ingested signature against historical incidents in History & Compare.'
    ],
    unavailableSource: logLines.length
      ? 'Live distributed trace spans and pg_stat_activity were not included in this payload.'
      : 'Application logs and trace spans were not supplied with this payload.',
    customIngested: true,
    confidenceBreakdown: {
      evidenceSupport: Math.round(confidence * 0.7),
      timeAlignment: 18,
      contradictionBonus: 6,
      missingSourcePenalty: logLines.length ? -4 : -14
    }
  };

  // Avoid unused warning
  void category;

  return {
    values: rawTokens,
    baselineMean: Number(mean.toFixed(2)),
    baselineStd: Number(safeStd.toFixed(2)),
    threshold: Number(threshold.toFixed(2)),
    peakValue,
    peakIndex,
    peakZScore,
    anomalousIndices,
    detected: true,
    incident
  };
}
