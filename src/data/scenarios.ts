import { Incident, ServiceNode } from '../types';

export const SERVICE_NODES: Record<string, ServiceNode> = {
  frontend: { key: 'frontend', label: 'Frontend Web', tier: 'Edge', x: 75, y: 160, owner: 'web-platform', version: 'v4.8.1' },
  gateway: { key: 'gateway', label: 'API Gateway', tier: 'Ingress', x: 255, y: 160, owner: 'edge-infra', version: 'v2.19.0' },
  auth: { key: 'auth', label: 'Auth Service', tier: 'Core', x: 435, y: 58, owner: 'identity-sec', version: 'v3.14.2' },
  orders: { key: 'orders', label: 'Order Processing', tier: 'Core', x: 435, y: 160, owner: 'commerce-core', version: 'v6.3.4' },
  payments: { key: 'payments', label: 'Payment Service', tier: 'Core', x: 435, y: 262, owner: 'fin-ops', version: 'v5.1.0' },
  cache: { key: 'cache', label: 'Redis Cache', tier: 'Data', x: 615, y: 58, owner: 'data-platform', version: '7.2.4' },
  db: { key: 'db', label: 'PostgreSQL DB', tier: 'Data', x: 615, y: 160, owner: 'data-platform', version: '16.3' },
  queue: { key: 'queue', label: 'Message Queue', tier: 'Async', x: 615, y: 262, owner: 'messaging', version: 'RabbitMQ 3.13' },
  ext: { key: 'ext', label: 'External Payment API', tier: '3rd Party', x: 790, y: 262, owner: 'vendor-stripe', version: 'v2 API' }
};

export const SERVICE_EDGES: Array<[string, string]> = [
  ['frontend', 'gateway'],
  ['gateway', 'auth'],
  ['gateway', 'orders'],
  ['gateway', 'payments'],
  ['orders', 'cache'],
  ['orders', 'db'],
  ['orders', 'queue'],
  ['payments', 'ext']
];

export const BASE_INCIDENTS: Record<string, Incident> = {
  pool: {
    id: 'INC-2041',
    key: 'pool',
    title: 'Database connection pool exhaustion',
    service: 'Order Processing Service',
    severity: 'Critical',
    metric: 'p95 request latency (orders)',
    observed: '2,840 ms',
    baseline: '210 ms',
    deviation: '+1,252%',
    zScore: 14.8,
    detectedAt: '14:02:11',
    status: 'Diagnosis completed',
    confidence: 94,
    rootNode: 'db',
    highlightedNodes: ['orders', 'gateway', 'frontend'],
    whyAbnormal:
      'Latency is 13.5× the 7-day baseline and exceeds mean + 4σ for 3 consecutive samples, classifying it as a sustained anomaly rather than a transient spike.',
    detectionRule: 'Rolling z-score > 4.0σ for 3 consecutive 10s evaluation windows (Prometheus read-only rule)',
    rootCause: {
      title: 'Database connection pool exhaustion',
      explanation:
        'Request latency rose sharply because the PostgreSQL connection pool hit its maximum limit of 100 active connections. Incoming order requests queued waiting for a free connection and then timed out, cascading into elevated HTTP 503 error rates.',
      trigger: 'Scheduled batch-export job opened 63 long-lived idle-in-transaction connections at 14:00:40',
      affected: 'PostgreSQL DB, Order Processing Service, API Gateway, Frontend Web'
    },
    steps: [
      {
        title: 'Analyse historical metrics',
        source: 'Metrics store (30 days)',
        category: 'Metrics',
        summary: 'Latency began climbing at 14:00:52, 70s before the alert threshold breached.',
        outcome: 'Evidence',
        offsetSec: 0,
        latencyMs: 142,
        readQuery: 'GET /api/v1/query_range?query=histogram_quantile(0.95,rate(orders_http_duration_ms_bucket[5m]))',
        rawPreview: '{"metric":"orders_p95_ms","baseline":210,"window_peak":2840,"first_inflection":"14:00:52Z"}'
      },
      {
        title: 'Examine service health',
        source: 'Order Processing Service',
        category: 'Metrics',
        summary: 'Pods healthy (6/6 ready), CPU 41%, memory 58%. No pod restarts or resource starvation.',
        outcome: 'None',
        offsetSec: 3,
        latencyMs: 96,
        readQuery: 'GET /apis/metrics.k8s.io/v1beta1/namespaces/prod/pods?labelSelector=app=orders',
        rawPreview: '{"ready":"6/6","cpu_pct":41.2,"mem_pct":58.4,"restarts_1h":0,"oom_killed":false}'
      },
      {
        title: 'Check application logs',
        source: 'orders-app logs',
        category: 'Logs',
        summary: 'Repeated "timeout acquiring connection from pool" entries starting 14:01:08 (412 occurrences).',
        outcome: 'Evidence',
        offsetSec: 6,
        latencyMs: 284,
        readQuery: 'GET /loki/api/v1/query_range?query={app="orders"} |= "timeout acquiring connection"',
        rawPreview: '{"hits":412,"sample":"ERROR HikariPool-1 - Connection is not available, request timed out after 3000ms (total=100, active=100, waiting=37)"}'
      },
      {
        title: 'Inspect database metrics',
        source: 'PostgreSQL stats',
        category: 'Database',
        summary: 'Active connections pinned at 100/100 (58 idle in transaction). Average wait queue depth: 37.',
        outcome: 'Evidence',
        offsetSec: 9,
        latencyMs: 118,
        readQuery: 'SELECT state, count(*) FROM pg_stat_activity WHERE datname=\'orders_prod\' GROUP BY state; -- READ ONLY',
        rawPreview: '{"max_connections":100,"active":42,"idle_in_transaction":58,"waiting_requests":37}'
      },
      {
        title: 'Inspect dependency relationships',
        source: 'Service dependency map',
        category: 'Dependencies',
        summary: 'Order Processing depends on PostgreSQL, Redis, and Queue; API Gateway routes /orders traffic here.',
        outcome: 'Completed',
        offsetSec: 12,
        latencyMs: 64,
        readQuery: 'GET /topology/v1/subgraph?root=orders&depth=2&mode=readonly',
        rawPreview: '{"upstream":["gateway","frontend"],"downstream":["db","cache","queue"]}'
      },
      {
        title: 'Examine network activity',
        source: 'Network flow logs',
        category: 'Network',
        summary: 'No packet loss, DNS errors, or TCP retransmit increase between services (0.02% steady).',
        outcome: 'None',
        offsetSec: 14,
        latencyMs: 205,
        readQuery: 'GET /flows/v1/summary?src=orders&dst=postgres&window=15m',
        rawPreview: '{"retransmit_pct":0.02,"packet_loss_pct":0.0,"rtt_p50_ms":0.8}'
      },
      {
        title: 'Correlate related events',
        source: 'Event stream',
        category: 'Events',
        summary: 'Batch export cron job started at 14:00:40, 12 seconds before the first latency increase.',
        outcome: 'Evidence',
        offsetSec: 17,
        latencyMs: 111,
        readQuery: 'GET /events/v1/timeline?from=13:55:00Z&to=14:05:00Z&namespace=prod',
        rawPreview: '{"event":"job.started","name":"batch-export-daily","ts":"14:00:40Z","connections_opened":63}'
      }
    ],
    evidence: [
      {
        id: 'EV-101',
        source: 'orders-app logs',
        category: 'Logs',
        timestamp: '14:01:08',
        headline: '"timeout acquiring connection from pool" repeated 412 times',
        rationale: 'Direct application-level error signature for pool saturation.',
        detail: 'Log lines report pool size=100, active=100, and wait queue=37. Count tracks the latency spike curve closely (r=0.96).',
        weight: 28
      },
      {
        id: 'EV-102',
        source: 'PostgreSQL stats',
        category: 'Database',
        timestamp: '14:01:30',
        headline: 'pg_stat_activity: 100 of 100 connections in use',
        rationale: 'Confirms hard pool ceiling was reached at the database layer.',
        detail: 'max_connections for the app role is 100. 58 connections remained in idle-in-transaction state held by batch-export-daily.',
        weight: 30
      },
      {
        id: 'EV-103',
        source: 'Metrics store',
        category: 'Metrics',
        timestamp: '14:00:52',
        headline: 'p95 latency rose from 210 ms to 2,840 ms (+1,252%)',
        rationale: 'Temporal alignment precisely follows pool exhaustion.',
        detail: 'Latency inflection lags connection saturation by ~25 seconds as request queues filled.',
        weight: 18
      },
      {
        id: 'EV-104',
        source: 'Event stream',
        category: 'Events',
        timestamp: '14:00:40',
        headline: 'batch-export-daily job started holding 63 connections',
        rationale: 'Identifies the concrete triggering event preceding the anomaly.',
        detail: 'Job lacked a bounded read-replica pool and held transactions open for 11 minutes.',
        weight: 16
      },
      {
        id: 'EV-105',
        source: 'Network flow logs',
        category: 'Network',
        timestamp: '14:02:00',
        headline: 'No network anomalies (0.02% TCP retransmit)',
        rationale: 'Rules out network degradation between app pods and PostgreSQL.',
        detail: 'Packet loss stayed at 0.00% and RTT p50 remained 0.8 ms across all availability zones.',
        weight: 8
      }
    ],
    alternatives: [
      { cause: 'Database connection pool exhaustion', supporting: 'EV-101, EV-102, EV-103, EV-104', contradicting: 'None found', confidence: 94 },
      { cause: 'Network degradation to database', supporting: '—', contradicting: 'EV-105: network flow normal (0.02% retransmit)', confidence: 4 },
      { cause: 'Application CPU saturation', supporting: '—', contradicting: 'Pod health shows CPU 41%, memory 58%', confidence: 2 }
    ],
    causalChain: ['Batch job opens connections', 'Pool at 100/100', 'Requests queue', 'p95 latency ↑', 'HTTP 503 rate ↑'],
    nextChecks: [
      'Review the batch-export job connection limit settings (read-only config audit).',
      'Compare configured pool size with peak concurrent queries over the last 7 days.',
      'Check whether read-replica routing is enabled for analytical export jobs.'
    ],
    unavailableSource: 'PostgreSQL slow-query log for 14:00–14:03 was unavailable (log shipper lag).',
    confidenceBreakdown: {
      evidenceSupport: 72,
      timeAlignment: 18,
      contradictionBonus: 8,
      missingSourcePenalty: -4
    }
  },
  api: {
    id: 'INC-2042',
    key: 'api',
    title: 'API latency caused by downstream service',
    service: 'API Gateway',
    severity: 'High',
    metric: 'Gateway p99 latency',
    observed: '1,920 ms',
    baseline: '320 ms',
    deviation: '+500%',
    zScore: 8.6,
    detectedAt: '09:41:37',
    status: 'Diagnosis completed',
    confidence: 88,
    rootNode: 'payments',
    highlightedNodes: ['payments', 'gateway', 'frontend', 'ext'],
    whyAbnormal:
      'Gateway p99 is 6× baseline while its own CPU, memory, and non-payment route latencies remain normal, pointing to downstream dependency latency.',
    detectionRule: 'Per-route p99 deviation > 4.0σ with healthy ingress CPU (< 40%)',
    rootCause: {
      title: 'Slow response from external payment provider',
      explanation:
        'The Payment Service invokes an external provider API whose response time degraded from ~120 ms to ~1,620 ms. In-flight payment calls held gateway worker threads, pushing aggregate gateway p99 latency up even though the gateway itself is healthy.',
      trigger: 'External payment API latency spike began at 09:40:55 UTC',
      affected: 'External Payment API, Payment Service, API Gateway, Frontend Web'
    },
    steps: [
      {
        title: 'Analyse historical metrics',
        source: 'Metrics store',
        category: 'Metrics',
        summary: 'Gateway latency rose exclusively on /checkout and /payments routes.',
        outcome: 'Evidence',
        offsetSec: 0,
        latencyMs: 128,
        readQuery: 'GET /api/v1/query?query=histogram_quantile(0.99,rate(gateway_route_latency_bucket[5m])) by (route)',
        rawPreview: '{"routes":{"/payments":1920,"/checkout":1840,"/catalog":295,"/orders":310}}'
      },
      {
        title: 'Examine service health',
        source: 'API Gateway',
        category: 'Metrics',
        summary: 'CPU 22%, memory 47%, 0.3% non-504 errors. Gateway pods healthy.',
        outcome: 'None',
        offsetSec: 3,
        latencyMs: 88,
        readQuery: 'GET /apis/metrics.k8s.io/v1beta1/namespaces/prod/pods?labelSelector=app=gateway',
        rawPreview: '{"ready":"8/8","cpu_pct":22.1,"mem_pct":47.0,"error_pct":0.3}'
      },
      {
        title: 'Inspect dependency relationships',
        source: 'Dependency map',
        category: 'Dependencies',
        summary: '/payments and /checkout depend on Payment Service → External Payment API.',
        outcome: 'Completed',
        offsetSec: 6,
        latencyMs: 55,
        readQuery: 'GET /topology/v1/routes?prefix=/payments',
        rawPreview: '{"path":["gateway","payments","ext-payment-api"]}'
      },
      {
        title: 'Compare current and previous performance',
        source: 'Payment Service traces',
        category: 'Traces',
        summary: 'Outbound provider span grew from 120 ms to 1,620 ms; internal processing stayed 14 ms.',
        outcome: 'Evidence',
        offsetSec: 9,
        latencyMs: 194,
        readQuery: 'GET /jaeger/api/traces?service=payments&operation=POST_/v2/charge&limit=20',
        rawPreview: '{"internal_span_ms":14,"outbound_vendor_span_ms":1620,"baseline_vendor_ms":120}'
      },
      {
        title: 'Check application logs',
        source: 'payments-svc logs',
        category: 'Logs',
        summary: '96 outbound request timeout warnings against vendor endpoint; zero internal exceptions.',
        outcome: 'Evidence',
        offsetSec: 12,
        latencyMs: 240,
        readQuery: 'GET /loki/api/v1/query_range?query={app="payments"} |= "upstream timeout"',
        rawPreview: '{"hits":96,"sample":"WARN vendor_client: upstream timeout after 1500ms on POST /v2/charge"}'
      },
      {
        title: 'Examine network activity',
        source: 'Egress logs',
        category: 'Network',
        summary: 'Higher TLS handshake + TTFB to payment vendor IP block only; other egress unchanged.',
        outcome: 'Evidence',
        offsetSec: 15,
        latencyMs: 170,
        readQuery: 'GET /egress/v1/stats?dest=payment-vendor&window=15m',
        rawPreview: '{"tls_ms":210,"ttfb_ms":1410,"other_egress_ms":24}'
      }
    ],
    evidence: [
      {
        id: 'EV-201',
        source: 'Payment Service traces',
        category: 'Traces',
        timestamp: '09:40:55',
        headline: 'Outbound span 1,620 ms vs 120 ms baseline',
        rationale: 'Distributed trace pinpoints latency to the third-party provider call.',
        detail: 'Span covers provider POST /v2/charge. Internal payment validation remained constant at 14 ms.',
        weight: 36
      },
      {
        id: 'EV-202',
        source: 'API Gateway metrics',
        category: 'Metrics',
        timestamp: '09:41:37',
        headline: 'Only /payments and /checkout routes degraded',
        rationale: 'Blast radius aligns strictly with the payment dependency path.',
        detail: 'Catalog, auth, and order routes remained within 295–330 ms p99.',
        weight: 28
      },
      {
        id: 'EV-203',
        source: 'payments-svc logs',
        category: 'Logs',
        timestamp: '09:41:10',
        headline: '"upstream timeout after 1500ms" ×96',
        rationale: 'Confirms timeouts originate on the outbound vendor call.',
        detail: 'Zero DB, Redis, or serialization exceptions occurred in the same 10-minute window.',
        weight: 24
      }
    ],
    alternatives: [
      { cause: 'Slow external payment API', supporting: 'EV-201, EV-202, EV-203', contradicting: 'None found', confidence: 88 },
      { cause: 'Gateway worker exhaustion', supporting: '—', contradicting: 'Gateway CPU 22% and non-payment routes healthy', confidence: 8 },
      { cause: 'Payment DB slowdown', supporting: '—', contradicting: 'EV-201 shows internal processing time unchanged (14 ms)', confidence: 4 }
    ],
    causalChain: ['Provider latency ↑', 'Payment Service call slow', 'Gateway workers held', 'Gateway p99 ↑'],
    nextChecks: [
      'Check the external payment provider public status page and regional latency dashboard.',
      'Review historical provider incidents in the incident archive.',
      'Verify read-only circuit breaker timeout thresholds configured in Gateway.'
    ],
    unavailableSource: 'External vendor internal logs are outside our read-only observability boundary.',
    confidenceBreakdown: {
      evidenceSupport: 68,
      timeAlignment: 17,
      contradictionBonus: 9,
      missingSourcePenalty: -6
    }
  },
  cpu: {
    id: 'INC-2043',
    key: 'cpu',
    title: 'CPU spike from abnormal application workload',
    service: 'Authentication Service',
    severity: 'Medium',
    metric: 'CPU utilisation',
    observed: '94%',
    baseline: '35%',
    deviation: '+169%',
    zScore: 6.9,
    detectedAt: '18:17:05',
    status: 'Diagnosis completed',
    confidence: 81,
    rootNode: 'auth',
    highlightedNodes: ['auth', 'gateway'],
    whyAbnormal:
      'CPU remained above 90% for 4 consecutive minutes against a 35% time-of-day baseline, with no deployment recorded in the preceding 24 hours.',
    detectionRule: 'Node/pod CPU > 85% and > mean + 4σ without matching deploy event',
    rootCause: {
      title: 'Credential-stuffing style login traffic surge',
      explanation:
        'Login requests to the Authentication Service jumped to 11× normal volume from 14 concentrated source networks, mostly failing verification. Because bcrypt/Argon2 password hashing is intentionally CPU-intensive, aggregate CPU saturated at 94%.',
      trigger: 'Automated login request burst began at 18:15:50 UTC',
      affected: 'Authentication Service, API Gateway (/login route)'
    },
    steps: [
      {
        title: 'Analyse historical metrics',
        source: 'Metrics store',
        category: 'Metrics',
        summary: 'CPU climbed strictly in lockstep with /login request rate; memory stayed flat at 48%.',
        outcome: 'Evidence',
        offsetSec: 0,
        latencyMs: 112,
        readQuery: 'GET /api/v1/query_range?query=rate(auth_login_requests_total[1m])',
        rawPreview: '{"cpu_pct":94,"mem_pct":48,"login_rps":78.4,"baseline_rps":7.1}'
      },
      {
        title: 'Check application logs',
        source: 'auth-svc logs',
        category: 'Logs',
        summary: 'Failed-login audit entries jumped 18× over baseline (4,120/min vs 230/min).',
        outcome: 'Evidence',
        offsetSec: 3,
        latencyMs: 260,
        readQuery: 'GET /loki/api/v1/query_range?query={app="auth"} |= "LOGIN_FAILED"',
        rawPreview: '{"failed_per_min":4120,"baseline_per_min":230,"unique_usernames":3900}'
      },
      {
        title: 'Examine network activity',
        source: 'Gateway access logs',
        category: 'Network',
        summary: '14 source CIDR blocks accounted for 82% of all inbound login attempts.',
        outcome: 'Evidence',
        offsetSec: 6,
        latencyMs: 190,
        readQuery: 'GET /access-logs/v1/top-sources?route=/login&window=10m',
        rawPreview: '{"top_14_cidrs_share_pct":82,"top_single_cidr_pct":31}'
      },
      {
        title: 'Correlate related events',
        source: 'Deployment history',
        category: 'Events',
        summary: 'Zero deployments, feature-flag updates, or config changes in the last 24 hours.',
        outcome: 'None',
        offsetSec: 9,
        latencyMs: 74,
        readQuery: 'GET /ci/v1/deployments?service=auth&since=24h',
        rawPreview: '{"deployments_24h":0,"last_release":"v3.14.2 (yesterday 10:02Z)"}'
      },
      {
        title: 'Examine service health',
        source: 'Auth Service pods',
        category: 'Metrics',
        summary: 'Memory normal (48%), no restarts, GC pause times within normal bounds.',
        outcome: 'Completed',
        offsetSec: 12,
        latencyMs: 82,
        readQuery: 'GET /apis/metrics.k8s.io/v1beta1/namespaces/prod/pods?labelSelector=app=auth',
        rawPreview: '{"ready":"4/4","restarts":0,"gc_pause_ms":4.2}'
      }
    ],
    evidence: [
      {
        id: 'EV-301',
        source: 'auth-svc logs',
        category: 'Logs',
        timestamp: '18:15:50',
        headline: 'Failed logins 4,120/min vs 230/min baseline',
        rationale: 'Abnormal authentication workload directly drives hashing CPU cost.',
        detail: 'Failures distributed across 3,900 distinct usernames, classic credential-stuffing signature.',
        weight: 34
      },
      {
        id: 'EV-302',
        source: 'Gateway access logs',
        category: 'Network',
        timestamp: '18:16:10',
        headline: '14 networks send 82% of login requests',
        rationale: 'Concentrated IP distribution indicates automated bot traffic.',
        detail: 'Top single source network generated 31% of failed attempts.',
        weight: 30
      },
      {
        id: 'EV-303',
        source: 'Deployment history',
        category: 'Events',
        timestamp: '18:16:30',
        headline: 'No changes or deployments in 24 h',
        rationale: 'Rules out a recent release regression or hash cost change.',
        detail: 'Last release was v3.14.2 deployed yesterday at 10:02 UTC.',
        weight: 17
      }
    ],
    alternatives: [
      { cause: 'Abnormal login workload', supporting: 'EV-301, EV-302', contradicting: 'None found', confidence: 81 },
      { cause: 'Code regression', supporting: '—', contradicting: 'EV-303: no deployment in past 24h', confidence: 11 },
      { cause: 'Noisy neighbour on node', supporting: '—', contradicting: 'Pod CPU isolated across all 4 replicas', confidence: 8 }
    ],
    causalChain: ['Login traffic ↑', 'Hash computation ↑', 'CPU 94%', 'Login latency ↑'],
    nextChecks: [
      'Cross-reference the 14 source networks against read-only threat intelligence feeds.',
      'Audit whether current rate-limit policy matches login burst volume.',
      'Connect WAF logs in read-only mode to inspect bot fingerprint headers.'
    ],
    unavailableSource: 'WAF edge challenge logs are not connected to this platform.',
    confidenceBreakdown: {
      evidenceSupport: 64,
      timeAlignment: 15,
      contradictionBonus: 9,
      missingSourcePenalty: -7
    }
  },
  unk: {
    id: 'INC-2044',
    key: 'unk',
    title: 'Intermittent order queue backlog',
    service: 'Message Queue',
    severity: 'Medium',
    metric: 'Queue depth',
    observed: '18,400 msgs',
    baseline: '1,200 msgs',
    deviation: '+1,433%',
    zScore: 11.2,
    detectedAt: '11:26:48',
    status: 'Diagnosis uncertain',
    confidence: 41,
    rootNode: 'queue',
    highlightedNodes: ['queue', 'orders'],
    whyAbnormal:
      'Queue depth is 15.3× the rolling baseline and has failed to drain for 9 consecutive minutes despite steady producer throughput.',
    detectionRule: 'Queue depth > 5× baseline AND drain rate < 0 for 5+ minutes',
    rootCause: {
      title: 'Insufficient evidence for a definitive root cause.',
      explanation:
        'Consumer throughput fell by 60% starting at 11:21 UTC, but connected read-only sources do not reveal why. Producer publish rate is steady and consumer pods appear healthy with low CPU. Rather than guessing, the agent flags this diagnosis as uncertain.',
      trigger: 'Unknown (downstream telemetry unavailable)',
      affected: 'Message Queue, Order Processing Service'
    },
    steps: [
      {
        title: 'Analyse historical metrics',
        source: 'Metrics store',
        category: 'Metrics',
        summary: 'Consumer throughput fell 60% at 11:21 UTC while publish rate stayed flat at 410 msgs/s.',
        outcome: 'Evidence',
        offsetSec: 0,
        latencyMs: 120,
        readQuery: 'GET /api/v1/query_range?query=rate(queue_consumed_total[1m])',
        rawPreview: '{"publish_rps":410,"consume_rps_before":408,"consume_rps_now":163}'
      },
      {
        title: 'Examine service health',
        source: 'Order consumers',
        category: 'Metrics',
        summary: 'All 4 consumer pods healthy, CPU 18%, memory 41%. No OOM or crash loops.',
        outcome: 'None',
        offsetSec: 3,
        latencyMs: 90,
        readQuery: 'GET /apis/metrics.k8s.io/v1beta1/namespaces/prod/pods?labelSelector=role=consumer',
        rawPreview: '{"ready":"4/4","cpu_pct":18.4,"mem_pct":41.0,"restarts":0}'
      },
      {
        title: 'Check application logs',
        source: 'consumer logs',
        category: 'Logs',
        summary: 'No ERROR or WARN entries found. Consumer log level is currently INFO only.',
        outcome: 'None',
        offsetSec: 6,
        latencyMs: 175,
        readQuery: 'GET /loki/api/v1/query_range?query={role="consumer"} |= "ERROR"',
        rawPreview: '{"hits":0,"configured_log_level":"INFO"}'
      },
      {
        title: 'Inspect dependency relationships',
        source: 'Dependency map',
        category: 'Dependencies',
        summary: 'Consumers persist order events to PostgreSQL; retry backoff uses exponential wait.',
        outcome: 'Completed',
        offsetSec: 9,
        latencyMs: 58,
        readQuery: 'GET /topology/v1/subgraph?root=queue&depth=2',
        rawPreview: '{"upstream":["orders"],"downstream":["db"]}'
      },
      {
        title: 'Inspect database metrics',
        source: 'PostgreSQL stats',
        category: 'Database',
        summary: 'Metrics unavailable — pg_exporter disconnected from this shard since 11:18 UTC.',
        outcome: 'None',
        offsetSec: 12,
        latencyMs: 3002,
        readQuery: 'SELECT * FROM pg_stat_locks; -- READ ONLY (TIMEOUT)',
        rawPreview: '{"error":"ECONNREFUSED","detail":"pg_exporter endpoint unreachable"}'
      }
    ],
    evidence: [
      {
        id: 'EV-401',
        source: 'Metrics store',
        category: 'Metrics',
        timestamp: '11:21:00',
        headline: 'Consumer throughput dropped 60%',
        rationale: 'Confirms slowdown originates on the consumer side of the queue.',
        detail: 'Drain rate fell from 408 msgs/s to 163 msgs/s without pod restarts.',
        weight: 26
      },
      {
        id: 'EV-402',
        source: 'Producer metrics',
        category: 'Metrics',
        timestamp: '11:20:00',
        headline: 'Publish rate unchanged (410 msgs/s)',
        rationale: 'Rules out an upstream traffic spike or producer burst.',
        detail: 'Message size distribution and routing keys also remained within normal variance.',
        weight: 15
      }
    ],
    alternatives: [
      { cause: 'Slow database writes by consumers', supporting: 'EV-401 (indirect)', contradicting: 'Database metrics unavailable', confidence: 41 },
      { cause: 'Consumer lock contention', supporting: '—', contradicting: 'No supporting DEBUG logs', confidence: 27 },
      { cause: 'Downstream broker throttling', supporting: '—', contradicting: 'No broker throttle data', confidence: 12 }
    ],
    causalChain: ['Consumers slow (cause unknown)', 'Drain rate < publish rate', 'Queue depth ↑'],
    nextChecks: [
      'Restore read-only access to PostgreSQL exporter metrics for the consumer shard.',
      'Enable DEBUG-level consumer logging temporarily for the affected window.',
      'Collect lock and wait-event snapshots from pg_stat_activity.'
    ],
    unavailableSource: 'PostgreSQL exporter metrics and DEBUG consumer logs were unavailable.',
    confidenceBreakdown: {
      evidenceSupport: 36,
      timeAlignment: 18,
      contradictionBonus: 5,
      missingSourcePenalty: -18
    }
  }
};

export const HISTORICAL_MATCHES: Record<
  string,
  Array<{ id: string; title: string; similarity: number; shared: string; cause: string; pattern: string }>
> = {
  pool: [
    { id: 'INC-1021', title: 'Database connection saturation', similarity: 92, shared: 'PostgreSQL, Order Processing', cause: 'Reporting job held connections; pool maxed', pattern: 'Latency rises while connections sit at the limit' },
    { id: 'INC-0984', title: 'Increased order-processing latency', similarity: 81, shared: 'Order Processing, API Gateway', cause: 'Slow queries held connections', pattern: 'Latency first, errors later' },
    { id: 'INC-0872', title: 'Batch workload causing connection contention', similarity: 76, shared: 'PostgreSQL', cause: 'Batch job opened many connections', pattern: 'Connection count jumps right after job start' }
  ],
  api: [
    { id: 'INC-1007', title: 'Payment provider slowdown', similarity: 90, shared: 'Payment Service, API Gateway', cause: 'Provider latency degradation', pattern: 'Only payment routes slow' },
    { id: 'INC-0951', title: 'Gateway latency from slow dependency', similarity: 78, shared: 'API Gateway', cause: 'Downstream timeout', pattern: 'Gateway healthy, dependency slow' },
    { id: 'INC-0803', title: 'Provider timeout burst', similarity: 70, shared: 'Payment Service', cause: 'Provider timeouts', pattern: 'Timeout warnings, no internal errors' }
  ],
  cpu: [
    { id: 'INC-1013', title: 'Login surge from bot traffic', similarity: 87, shared: 'Authentication Service', cause: 'Credential-stuffing style traffic', pattern: 'CPU tracks failed-login rate' },
    { id: 'INC-0922', title: 'Auth CPU saturation after deploy', similarity: 64, shared: 'Authentication Service', cause: 'Regression in a release', pattern: 'CPU jump right after deploy' },
    { id: 'INC-0790', title: 'Password-hash cost misconfiguration', similarity: 55, shared: 'Authentication Service', cause: 'Hash cost set too high', pattern: 'Steady CPU rise with normal traffic' }
  ],
  unk: [
    { id: 'INC-0966', title: 'Queue backlog from slow consumers', similarity: 58, shared: 'Message Queue', cause: 'Slow database writes by consumers', pattern: 'Consumer throughput falls' },
    { id: 'INC-0911', title: 'Consumer lock contention', similarity: 49, shared: 'Message Queue, PostgreSQL', cause: 'Row-lock waits', pattern: 'Throughput dips in bursts' }
  ]
};

export const PERMISSION_MATRIX: Array<{ label: string; category: string; allowed: boolean; note: string }> = [
  { label: 'Read metrics & time-series', category: 'Observability', allowed: true, note: 'Scoped read-only Prometheus/OTel API token' },
  { label: 'Inspect application & error logs', category: 'Observability', allowed: true, note: 'Loki/ELK viewer role with PII redaction' },
  { label: 'Query distributed traces', category: 'Observability', allowed: true, note: 'Read-only trace span lookup' },
  { label: 'Analyse service dependencies', category: 'Topology', allowed: true, note: 'Static & runtime read-only graph snapshot' },
  { label: 'Query pg_stat_activity / DB health', category: 'Database', allowed: true, note: 'SELECT-only monitoring role, statement_timeout=3s' },
  { label: 'Review historical incidents & deploys', category: 'Events', allowed: true, note: 'Read-only CI/CD & incident archive' },
  { label: 'Modify configuration or env vars', category: 'Mutation', allowed: false, note: 'Hard-blocked by agent policy & missing credentials' },
  { label: 'Restart services or scale pods', category: 'Mutation', allowed: false, note: 'Requires human approval outside agent scope' },
  { label: 'Modify database / run DDL or DML', category: 'Mutation', allowed: false, note: 'No write credentials provisioned' },
  { label: 'Delete logs, metrics, or data', category: 'Mutation', allowed: false, note: 'Strictly prohibited' },
  { label: 'Deploy code or rollback releases', category: 'Mutation', allowed: false, note: 'CI/CD mutation endpoint unreachable' }
];
