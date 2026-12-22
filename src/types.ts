export type Severity = 'Critical' | 'High' | 'Medium' | 'Low';
export type IncidentStatus =
  | 'Detected'
  | 'Investigating'
  | 'Acknowledged'
  | 'Diagnosis completed'
  | 'Diagnosis uncertain'
  | 'Closed';

export type StepOutcome = 'Evidence' | 'None' | 'Completed';
export type SourceCategory = 'Metrics' | 'Logs' | 'Traces' | 'Database' | 'Network' | 'Events' | 'Dependencies';

export interface InvestigationStep {
  title: string;
  source: string;
  category: SourceCategory;
  summary: string;
  outcome: StepOutcome;
  offsetSec: number;
  latencyMs: number;
  readQuery: string;
  rawPreview: string;
}

export interface EvidenceItem {
  id: string;
  source: string;
  category: SourceCategory;
  timestamp: string;
  headline: string;
  rationale: string;
  detail: string;
  weight: number;
}

export interface Hypothesis {
  cause: string;
  supporting: string;
  contradicting: string;
  confidence: number;
}

export interface RootCauseSummary {
  title: string;
  explanation: string;
  trigger: string;
  affected: string;
}

export interface StructuredConfidenceBreakdown {
  anomaly_strength: number;
  evidence_coverage: number;
  causal_consistency: number;
  agent_certainty: number;
  weights: {
    anomaly_strength: number;
    evidence_coverage: number;
    causal_consistency: number;
    agent_certainty: number;
  };
}

export interface StructuredEvidence {
  id: string;
  type: 'metric' | 'log' | 'trace' | 'topology' | 'db_stat' | 'config';
  source: string;
  query: string;
  timestamp: string;
  summary: string;
  raw_ref?: string | null;
}

export interface StructuredCausalStep {
  step: number;
  actor: string;
  effect: string;
}

export interface StructuredToolCall {
  tool: string;
  method: 'GET';
  args: Record<string, unknown>;
  ts: string;
}

export interface StructuredDiagnosis {
  incident_id: string;
  what: string;
  where: string;
  why: string;
  confidence: number;
  confidence_breakdown: StructuredConfidenceBreakdown;
  evidence: StructuredEvidence[];
  causal_chain: StructuredCausalStep[];
  read_only: true;
  tool_calls: StructuredToolCall[];
}

export interface Incident {
  id: string;
  key: string;
  title: string;
  service: string;
  severity: Severity;
  metric: string;
  observed: string;
  baseline: string;
  deviation: string;
  zScore: number;
  detectedAt: string;
  status: IncidentStatus;
  confidence: number;
  rootNode: string;
  highlightedNodes: string[];
  whyAbnormal: string;
  detectionRule: string;
  rootCause: RootCauseSummary;
  steps: InvestigationStep[];
  evidence: EvidenceItem[];
  alternatives: Hypothesis[];
  causalChain: string[];
  nextChecks: string[];
  unavailableSource: string;
  simulated?: boolean;
  customIngested?: boolean;
  confidenceBreakdown?: {
    evidenceSupport: number;
    timeAlignment: number;
    contradictionBonus: number;
    missingSourcePenalty: number;
  };
  structuredDiagnosis?: StructuredDiagnosis;
}

export interface ServiceNode {
  key: string;
  label: string;
  tier: string;
  x: number;
  y: number;
  owner: string;
  version: string;
}

export interface NotificationItem {
  id: string;
  text: string;
  incidentKey: string;
  read: boolean;
  time: string;
  severity?: Severity;
}

export interface NoteItem {
  id: string;
  time: string;
  author: string;
  text: string;
}

export interface BlockedAttempt {
  id: string;
  time: string;
  action: string;
  target: string;
  reason: string;
}

export interface ChallengeState {
  incidentKey: string;
  guess: string;
  actualCause: string;
  matched: boolean;
  time: string;
}

export type PageId =
  | 'overview'
  | 'monitoring'
  | 'ingest'
  | 'incidents'
  | 'investigation'
  | 'architecture'
  | 'history'
  | 'playground'
  | 'reports'
  | 'audit'
  | 'settings';

export type ThemeMode = 'light' | 'dark' | '';
export type AccentPreset = 'cobalt' | 'violet' | 'emerald' | 'amber' | 'rose';
export type DensityMode = 'comfortable' | 'compact';
export type MotionMode = 'full' | 'reduced';
export type RangeKey = '15m' | '1h' | '6h' | '24h' | '7d';
export type AnomalyScenarioType = 'db' | 'api' | 'cpu' | 'queue';

export interface ToastItem {
  id: string;
  title?: string;
  message: string;
  tone: 'info' | 'cr' | 'ok' | 'wn';
  onClick?: () => void;
}
