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

export interface RemediationRisk {
  severity: 'low' | 'medium' | 'high';
  description: string;
  mitigation: string;
}

export interface RemediationImpact {
  expected_recovery: string;
  affected_services: string[];
  estimated_downtime: string;
  blast_radius: string;
}

export interface RollbackPlan {
  trigger_conditions: string[];
  steps: string[];
  estimated_rollback_time: string;
}

export interface ApprovalGate {
  required: boolean;
  stopped_at_gate: boolean;
  reason: string;
}

export interface RemediationPackage {
  status: 'AWAITING_HUMAN_APPROVAL';
  actions_applied: false;
  approval_gate: ApprovalGate;
  confidence_note?: string;
  evidence_refs?: string[];
  recommended_actions: string[];
  risks: RemediationRisk[];
  impact: RemediationImpact;
  validation_steps: string[];
  rollback_plan: RollbackPlan;
}

export interface ApprovalDecision {
  incident_id: string;
  decision: 'APPROVE' | 'REJECT';
  reviewer: string;
  comment?: string;
  actions_applied: false;
  execution_blocked: true;
  message: string;
  audit_ts?: string;
  result_hash_sha256?: string;
  source?: 'backend' | 'local';
}

export interface BackendAuditEntry {
  ts: string;
  incident_id: string;
  tool: string;
  method: string;
  args: Record<string, unknown>;
  result_hash_sha256: string;
  ok: boolean;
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
  remediation_package?: RemediationPackage;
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
