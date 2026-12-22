import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  FileText,
  GitBranch,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Star,
  Trash2
} from 'lucide-react';
import { ChallengeState, Incident, IncidentStatus, NoteItem, PageId, SourceCategory } from '../types';
import { SeverityBadge, StatusBadge } from '../components/Badges';
import { formatEvidenceText } from '../utils/export';

interface InvestigationPageProps {
  incidents: Incident[];
  currentIncident: Incident;
  pinnedKeys: string[];
  notes: NoteItem[];
  challenge?: ChallengeState;
  autoPlay?: boolean;
  onConsumeAutoPlay: () => void;
  onSelectIncident: (key: string) => void;
  onTogglePin: (key: string) => void;
  onUpdateStatus: (key: string, status: IncidentStatus) => void;
  onAddNote: (key: string, text: string) => void;
  onDeleteNote: (key: string, noteId: string) => void;
  onNavigate: (page: PageId, incidentKey?: string) => void;
  onNotifyToast: (msg: string, tone?: 'info' | 'ok' | 'wn' | 'cr') => void;
}

const STAGE_LABELS = ['Observe & Detect', 'Investigate', 'Diagnose Root Cause', 'Evidence & Verify'];

function relatedEvidenceIds(inc: Incident, label: string): string[] {
  const words = label.toLowerCase().match(/[a-z]{5,}/g) || [];
  if (!words.length) return [];
  return inc.evidence
    .filter((ev) => words.some((w) => `${ev.headline} ${ev.rationale} ${ev.detail}`.toLowerCase().includes(w)))
    .map((ev) => ev.id);
}

export function InvestigationPage({
  incidents,
  currentIncident: inc,
  pinnedKeys,
  notes,
  challenge,
  autoPlay,
  onConsumeAutoPlay,
  onSelectIncident,
  onTogglePin,
  onUpdateStatus,
  onAddNote,
  onDeleteNote,
  onNavigate,
  onNotifyToast
}: InvestigationPageProps) {
  const totalSteps = inc.steps.length;
  const maxFrame = totalSteps + 2;

  const [frame, setFrame] = useState<number>(inc.status === 'Detected' || autoPlay ? 0 : maxFrame);
  const [playing, setPlaying] = useState(false);
  const [stepInProgress, setStepInProgress] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [expandedStep, setExpandedStep] = useState<number | null>(null);
  const [selectedChainIdx, setSelectedChainIdx] = useState<number | null>(null);
  const [evidenceSearch, setEvidenceSearch] = useState('');
  const [evidenceCat, setEvidenceCat] = useState<SourceCategory | 'All'>('All');
  const [openEvidenceIds, setOpenEvidenceIds] = useState<Record<string, boolean>>({});
  const [noteText, setNoteText] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const timerRef = useRef<number | null>(null);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => {
    clearTimer();
    setExpandedStep(null);
    setSelectedChainIdx(null);
    setEvidenceSearch('');
    setEvidenceCat('All');
    setOpenEvidenceIds({});
    setStepInProgress(false);

    if (autoPlay) {
      setFrame(0);
      setPlaying(true);
      onConsumeAutoPlay();
    } else {
      setFrame(inc.status === 'Detected' ? 0 : maxFrame);
      setPlaying(false);
    }
    return clearTimer;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inc.key, maxFrame]);

  useEffect(() => {
    if (!playing) {
      clearTimer();
      return;
    }
    if (frame >= maxFrame) {
      setPlaying(false);
      setStepInProgress(false);
      if (inc.status === 'Investigating') {
        onUpdateStatus(inc.key, inc.confidence < 60 ? 'Diagnosis uncertain' : 'Diagnosis completed');
      }
      return;
    }

    timerRef.current = window.setTimeout(() => {
      const next = frame + 1;
      if (next === 1 && inc.status === 'Detected') {
        onUpdateStatus(inc.key, 'Investigating');
      }
      setFrame(next);
      if (next <= totalSteps) {
        setStepInProgress(true);
        timerRef.current = window.setTimeout(() => {
          setStepInProgress(false);
        }, Math.round(520 / speed));
      }
    }, Math.round((frame === 0 ? 420 : frame >= totalSteps ? 1050 : 950) / speed));

    return clearTimer;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, frame, speed, maxFrame, totalSteps, inc.key]);

  const handleTogglePlay = () => {
    if (playing) {
      setPlaying(false);
      setStepInProgress(false);
      return;
    }
    if (frame >= maxFrame) setFrame(0);
    setPlaying(true);
  };

  const handleStep = (delta: number) => {
    clearTimer();
    setPlaying(false);
    setStepInProgress(false);
    const next = Math.max(0, Math.min(maxFrame, frame + delta));
    setFrame(next);
    if (delta > 0 && next === 1 && inc.status === 'Detected') onUpdateStatus(inc.key, 'Investigating');
    if (next >= maxFrame && inc.status === 'Investigating') {
      onUpdateStatus(inc.key, inc.confidence < 60 ? 'Diagnosis uncertain' : 'Diagnosis completed');
    }
  };

  const handleRestart = () => {
    clearTimer();
    setStepInProgress(false);
    setFrame(0);
    setPlaying(true);
  };

  const stage = frame === 0 ? 1 : frame <= totalSteps ? 2 : frame === totalSteps + 1 ? 3 : 4;
  const visibleSteps = inc.steps.slice(0, Math.max(0, Math.min(frame, totalSteps)));
  const isUncertain = inc.confidence < 60;
  const confidenceScore = inc.structuredDiagnosis
    ? inc.structuredDiagnosis.confidence
    : Number((inc.confidence / 100).toFixed(2));
  const confBadgeClass = confidenceScore < 0.5 ? 'badge-wn' : confidenceScore < 0.75 ? 'badge-ac' : 'badge-ok';
  const confBarColor = confidenceScore < 0.5 ? 'var(--wn)' : confidenceScore < 0.75 ? 'var(--ac)' : 'var(--ok)';
  const pinned = pinnedKeys.includes(inc.key);

  const evidenceCategories = useMemo(
    () => Array.from(new Set(inc.evidence.map((e) => e.category))),
    [inc.evidence]
  );

  const filteredEvidence = useMemo(() => {
    const q = evidenceSearch.trim().toLowerCase();
    return inc.evidence.filter((e) => {
      if (evidenceCat !== 'All' && e.category !== evidenceCat) return false;
      if (!q) return true;
      return `${e.id} ${e.source} ${e.headline} ${e.rationale} ${e.detail}`.toLowerCase().includes(q);
    });
  }, [inc.evidence, evidenceCat, evidenceSearch]);

  const copyText = (text: string, label: string, idKey: string) => {
    navigator.clipboard.writeText(text).then(
      () => {
        setCopiedId(idKey);
        onNotifyToast(`${label} copied to clipboard`, 'ok');
        setTimeout(() => setCopiedId(null), 1400);
      },
      () => onNotifyToast('Clipboard access blocked by browser', 'wn')
    );
  };

  const submitNote = () => {
    const trimmed = noteText.trim();
    if (!trimmed) {
      onNotifyToast('Write a note first', 'wn');
      return;
    }
    onAddNote(inc.key, trimmed);
    setNoteText('');
  };

  return (
    <div className="page-enter">
      <div className="row" style={{ alignItems: 'flex-end', marginBottom: 6 }}>
        <div>
          <div className="eyebrow">4-Stage Read-Only Agentic Workflow</div>
          <h1>AI Investigation</h1>
        </div>
        <span className="sp" />
        <span className="badge badge-ok">READ-ONLY GUARANTEED · 0 WRITES</span>
      </div>
      <p className="sub">
        Step through how SignalIQ observes an abnormal signal, executes read-only tool queries across metrics, logs,
        traces, and dependencies, ranks root cause hypotheses, and verifies supporting evidence.
      </p>

      {/* Incident selector bar */}
      <div className="card">
        <div className="row" style={{ marginBottom: 12 }}>
          <div className="row" style={{ flex: 1 }}>
            {incidents.map((item) => (
              <button
                key={item.key}
                className={item.key === inc.key ? 'btn-on' : ''}
                onClick={() => onSelectIncident(item.key)}
                style={{ padding: '6px 11px', fontSize: 12 }}
              >
                {item.id} ·{' '}
                {item.key === 'pool'
                  ? 'DB pool'
                  : item.key === 'api'
                    ? 'Downstream API'
                    : item.key === 'cpu'
                      ? 'CPU spike'
                      : item.key === 'unk'
                        ? 'Uncertain case'
                        : item.title.slice(0, 18)}
              </button>
            ))}
          </div>
        </div>

        {/* Replay controls */}
        <div className="row" style={{ paddingTop: 10, borderTop: '1px solid var(--bd)' }}>
          <select
            value={speed}
            onChange={(e) => setSpeed(Number(e.target.value))}
            aria-label="Playback speed"
            style={{ padding: '6px 10px', fontSize: 12 }}
          >
            {[0.5, 1, 2, 4].map((x) => (
              <option key={x} value={x}>
                {x}× speed
              </option>
            ))}
          </select>
          <button className="btn-primary" onClick={handleTogglePlay}>
            {playing ? <Pause size={14} /> : <Play size={14} />}
            {playing ? 'Pause' : frame >= maxFrame ? 'Replay' : frame === 0 ? 'Start investigation' : 'Resume'}
          </button>
          <button onClick={() => handleStep(-1)} disabled={frame === 0}>
            <SkipBack size={14} /> Back
          </button>
          <button onClick={() => handleStep(1)} disabled={frame >= maxFrame}>
            Next <SkipForward size={14} />
          </button>
          <button onClick={handleRestart}>
            <RotateCcw size={14} /> Restart
          </button>
          <span className="mono k">
            {frame === 0 ? 'Stage 1/4' : frame <= totalSteps ? `Step ${frame}/${totalSteps}` : frame === totalSteps + 1 ? 'Stage 3/4' : 'Complete'}
          </span>
          <span className="sp" />
          <StatusBadge status={inc.status} />
          <button className={pinned ? 'btn-on' : ''} onClick={() => onTogglePin(inc.key)} style={{ padding: '6px 10px', fontSize: 12 }}>
            <Star size={13} fill={pinned ? 'currentColor' : 'none'} /> {pinned ? 'Pinned' : 'Pin'}
          </button>
          <button onClick={() => onUpdateStatus(inc.key, 'Acknowledged')} style={{ padding: '6px 10px', fontSize: 12 }}>
            Acknowledge
          </button>
          {inc.status !== 'Closed' ? (
            <button onClick={() => onUpdateStatus(inc.key, 'Closed')} style={{ padding: '6px 10px', fontSize: 12 }}>
              Close
            </button>
          ) : (
            <button
              onClick={() => onUpdateStatus(inc.key, isUncertain ? 'Diagnosis uncertain' : 'Diagnosis completed')}
              style={{ padding: '6px 10px', fontSize: 12 }}
            >
              Reopen
            </button>
          )}
        </div>
      </div>

      {/* Stage Strip */}
      <div className="stage-strip">
        {STAGE_LABELS.map((label, idx) => (
          <div className={`stage-pill ${stage > idx ? 'active' : ''}`} key={label}>
            <span className="stage-num">{idx + 1}</span>
            <span>{label}</span>
          </div>
        ))}
      </div>

      {/* Stage 1: Observe & Detect */}
      <div className="card">
        <h2>
          Stage 1 · Observe &amp; detect <span className="badge badge-neu">{inc.id}</span>
          <span className="sp" />
          <SeverityBadge severity={inc.severity} />
        </h2>
        <div className="grid g4" style={{ marginBottom: 12 }}>
          <div>
            <div className="k">Metric</div>
            <b>{inc.metric}</b>
          </div>
          <div>
            <div className="k">Observed value</div>
            <b className="mono" style={{ color: 'var(--cr)' }}>
              {inc.observed}
            </b>
          </div>
          <div>
            <div className="k">Baseline</div>
            <b className="mono">{inc.baseline}</b>
          </div>
          <div>
            <div className="k">Deviation / z-score</div>
            <b className="mono" style={{ color: 'var(--cr)' }}>
              {inc.deviation} ({inc.zScore}σ)
            </b>
          </div>
          <div>
            <div className="k">Affected service</div>
            <b>{inc.service}</b>
          </div>
          <div>
            <div className="k">Detected at</div>
            <b className="mono">{inc.detectedAt}</b>
          </div>
          <div>
            <div className="k">Source</div>
            <b>{inc.customIngested ? 'Custom Live Ingest' : 'Metrics Store'}</b>
          </div>
          <div>
            <div className="k">Origin badge</div>
            <span className={`badge ${inc.customIngested ? 'badge-ac' : 'badge-wn'}`}>
              {inc.customIngested ? 'Live Ingested' : inc.simulated ? 'Simulated Trigger' : 'Scenario Demo'}
            </span>
          </div>
        </div>
        <div className="k" style={{ lineHeight: 1.65, paddingTop: 10, borderTop: '1px solid var(--bd)' }}>
          <b style={{ color: 'var(--tx)' }}>Why flagged as abnormal:</b> {inc.whyAbnormal}
          <br />
          <b style={{ color: 'var(--tx)' }}>Detection rule:</b> <span className="mono">{inc.detectionRule}</span>
        </div>
      </div>

      {/* Stage 2: Investigation Timeline */}
      {stage >= 2 && (
        <div className="card">
          <h2>
            Stage 2 · Agentic investigation timeline
            <span className="badge badge-ok">read-only tool calls</span>
            <span className="sp" />
            <span className="k mono">
              {visibleSteps.length}/{totalSteps} steps executed
            </span>
          </h2>
          <div className="k" style={{ marginBottom: 12 }}>
            Click any step to inspect the exact read-only query and raw JSON payload returned to the agent.
          </div>
          <div className="timeline">
            {visibleSteps.map((step, idx) => {
              const running = stepInProgress && idx === visibleSteps.length - 1 && stage === 2;
              const isOpen = expandedStep === idx;
              return (
                <div
                  key={`${step.title}-${idx}`}
                  className={`tl-item ${running ? 'Progress' : step.outcome}`}
                  style={{ cursor: 'pointer' }}
                  onClick={() => setExpandedStep(isOpen ? null : idx)}
                >
                  <div className="row">
                    {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    <b>{step.title}</b>
                    <span className="k">· {step.source}</span>
                    <span className="badge badge-neu">{step.category}</span>
                    <span className="sp" />
                    <span className="mono k">
                      +{step.offsetSec}s · {step.latencyMs}ms
                    </span>
                    <span
                      className={`badge ${
                        running
                          ? 'badge-ac'
                          : step.outcome === 'Evidence' || step.outcome === 'Completed'
                            ? 'badge-ok'
                            : 'badge-neu'
                      }`}
                    >
                      {running
                        ? 'Querying…'
                        : step.outcome === 'Evidence'
                          ? 'Evidence found'
                          : step.outcome === 'Completed'
                            ? 'Completed'
                            : 'No relevant evidence'}
                    </span>
                  </div>
                  <div className="k" style={{ marginTop: 5, marginLeft: 24 }}>
                    {running ? 'Executing read-only query against telemetry store…' : step.summary}
                  </div>
                  {isOpen && !running && (
                    <div style={{ marginLeft: 24 }} onClick={(e) => e.stopPropagation()}>
                      <div className="query-box">
                        <div style={{ color: 'var(--ok-tx)', fontWeight: 700, marginBottom: 4 }}>
                          # READ-ONLY QUERY
                        </div>
                        {step.readQuery}
                      </div>
                      <div className="query-box">
                        <div style={{ color: 'var(--ac)', fontWeight: 700, marginBottom: 4 }}>
                          # RESPONSE PREVIEW
                        </div>
                        {step.rawPreview}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Stage 3: Root Cause Diagnosis */}
      {stage >= 3 && (
        <>
          <div className="card" style={{ borderColor: `var(--${isUncertain ? 'wn' : 'ac'})` }}>
            <h2>
              Stage 3 · Root cause diagnosis
              <span className="sp" />
              <span className={`badge ${confBadgeClass}`}>
                Confidence {confidenceScore.toFixed(2)}
              </span>
            </h2>

            {isUncertain ? (
              <div className="alert-warn" style={{ marginBottom: 14 }}>
                <div className="row" style={{ marginBottom: 4 }}>
                  <AlertTriangle size={16} />
                  <b>Insufficient evidence for a definitive root cause.</b>
                </div>
                The agent refuses to fabricate a guess when critical data sources are offline. Next read-only checks
                needed: {inc.nextChecks.join(' ')}
              </div>
            ) : (
              <div style={{ marginBottom: 14 }}>
                <div style={{ fontSize: 18, fontWeight: 800, marginBottom: 6, letterSpacing: '-0.02em' }}>
                  {inc.rootCause.title}
                </div>
                <p style={{ margin: 0, color: 'var(--t2)', lineHeight: 1.65 }}>{inc.rootCause.explanation}</p>
              </div>
            )}

            <div className="grid g2" style={{ paddingTop: 12, borderTop: '1px solid var(--bd)' }}>
              <div>
                <div className="k">What went wrong</div>
                <b>{isUncertain ? 'Queue backlog (underlying slowdown unconfirmed)' : `${inc.metric} deviated ${inc.deviation}`}</b>
              </div>
              <div>
                <div className="k">Where</div>
                <b>{inc.service}</b>
              </div>
              <div>
                <div className="k">Trigger</div>
                <span>{inc.rootCause.trigger}</span>
              </div>
              <div>
                <div className="k">Affected components</div>
                <span>{inc.rootCause.affected}</span>
              </div>
            </div>

            <div className="row" style={{ marginTop: 16 }}>
              <span className="k" style={{ fontWeight: 700 }}>
                Diagnosis confidence
              </span>
              <b className="mono">{confidenceScore.toFixed(2)} ({inc.confidence}%)</b>
              <div className="progress-bar">
                <span
                  style={{
                    width: `${frame > totalSteps ? Math.round(confidenceScore * 100) : 0}%`,
                    background: confBarColor
                  }}
                />
              </div>
            </div>
          </div>

          {/* Evidence correlation causal chain */}
          <div className="card">
            <h2>Evidence correlation causal chain</h2>
            <div className="table-wrap">
              <svg
                viewBox={`0 0 ${inc.causalChain.length * 195} 78`}
                style={{ minWidth: Math.min(inc.causalChain.length * 195, 620), width: '100%' }}
                role="img"
                aria-label={`Causal chain: ${inc.causalChain.join(' to ')}`}
              >
                <defs>
                  <marker id="chain-arrow" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
                    <path d="M0 0L6 3L0 6z" fill="var(--t2)" />
                  </marker>
                </defs>
                {inc.causalChain.map((label, idx) => {
                  const col = idx === 0 ? 'cr' : idx === inc.causalChain.length - 1 ? 'ac' : 'wn';
                  const matched = relatedEvidenceIds(inc, label);
                  const x = idx * 195;
                  const active = selectedChainIdx === idx;
                  return (
                    <g key={label + idx}>
                      {idx > 0 && (
                        <path d={`M${x - 32} 38h26`} stroke="var(--t2)" strokeWidth={1.6} markerEnd="url(#chain-arrow)" />
                      )}
                      <g
                        className="svg-node"
                        tabIndex={0}
                        onClick={() => setSelectedChainIdx(idx)}
                        onKeyDown={(e) => e.key === 'Enter' && setSelectedChainIdx(idx)}
                      >
                        <rect
                          x={x + 4}
                          y={10}
                          width={154}
                          height={56}
                          rx={9}
                          fill={active ? `var(--${col}-soft)` : 'var(--sf2)'}
                          stroke={`var(--${col})`}
                          strokeWidth={active ? 2.6 : 1.8}
                        />
                        <text x={x + 81} y={42} textAnchor="middle" fill="var(--tx)" fontSize={11.5} fontWeight={600}>
                          {label.length > 22 ? `${label.slice(0, 21)}…` : label}
                        </text>
                        {matched.length > 0 && <circle cx={x + 148} cy={19} r={5} fill="var(--ok)" />}
                      </g>
                    </g>
                  );
                })}
              </svg>
            </div>
            <div className="k" style={{ marginTop: 6 }}>
              <span style={{ color: 'var(--cr)' }}>■</span> Root cause trigger ·{' '}
              <span style={{ color: 'var(--wn)' }}>■</span> Contributing factor ·{' '}
              <span style={{ color: 'var(--ac)' }}>■</span> Observed symptom ·{' '}
              <span style={{ color: 'var(--ok)' }}>●</span> Evidence linked. Click any node.
            </div>
            {selectedChainIdx !== null && (
              <div className="query-box" style={{ marginTop: 10 }}>
                <b>{inc.causalChain[selectedChainIdx]}</b> ·{' '}
                {selectedChainIdx === 0
                  ? 'suspected root cause'
                  : selectedChainIdx === inc.causalChain.length - 1
                    ? 'observed symptom'
                    : 'contributing factor'}
                {'\n'}
                Related evidence:{' '}
                {relatedEvidenceIds(inc, inc.causalChain[selectedChainIdx]).join(', ') ||
                  'none auto-matched — inspect Evidence Vault below'}
              </div>
            )}
            {inc.structuredDiagnosis?.causal_chain && inc.structuredDiagnosis.causal_chain.length > 0 && (
              <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--bd)' }}>
                <div className="k" style={{ fontWeight: 700, marginBottom: 8 }}>
                  Structured causal timeline (cause → effect)
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {inc.structuredDiagnosis.causal_chain.map((c) => (
                    <div key={c.step} className="row" style={{ fontSize: 12.5 }}>
                      <span className="badge badge-neu mono">Step {c.step}</span>
                      <b>{c.actor}</b>
                      <span className="k">→</span>
                      <span style={{ color: 'var(--t2)' }}>{c.effect}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="grid g2" style={{ marginBottom: 16 }}>
            <div className="card">
              <h2>Confidence score breakdown</h2>
              {inc.structuredDiagnosis?.confidence_breakdown ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {[
                    ['Anomaly strength', inc.structuredDiagnosis.confidence_breakdown.anomaly_strength, inc.structuredDiagnosis.confidence_breakdown.weights.anomaly_strength],
                    ['Evidence coverage', inc.structuredDiagnosis.confidence_breakdown.evidence_coverage, inc.structuredDiagnosis.confidence_breakdown.weights.evidence_coverage],
                    ['Causal consistency', inc.structuredDiagnosis.confidence_breakdown.causal_consistency, inc.structuredDiagnosis.confidence_breakdown.weights.causal_consistency],
                    ['Agent certainty', inc.structuredDiagnosis.confidence_breakdown.agent_certainty, inc.structuredDiagnosis.confidence_breakdown.weights.agent_certainty]
                  ].map(([lbl, val, wt]) => {
                    const scoreVal = Number(val);
                    const weightVal = Number(wt);
                    const barCol = scoreVal < 0.5 ? 'var(--wn)' : scoreVal < 0.75 ? 'var(--ac)' : 'var(--ok)';
                    return (
                      <div key={String(lbl)} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <div className="row" style={{ fontSize: 12.5 }}>
                          <span className="k">{lbl} <span className="mono">(w={weightVal.toFixed(2)})</span></span>
                          <span className="sp" />
                          <b className="mono">{scoreVal.toFixed(2)}</b>
                        </div>
                        <div className="progress-bar" style={{ height: 6 }}>
                          <span style={{ width: `${Math.round(scoreVal * 100)}%`, background: barCol }} />
                        </div>
                      </div>
                    );
                  })}
                  <div className="row" style={{ paddingTop: 6, borderTop: '1px solid var(--bd)' }}>
                    <b>Weighted confidence</b>
                    <span className="sp" />
                    <b className="mono" style={{ fontSize: 16 }}>
                      {confidenceScore.toFixed(2)}
                    </b>
                  </div>
                </div>
              ) : inc.confidenceBreakdown ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {[
                    ['Supporting evidence weight', `+${inc.confidenceBreakdown.evidenceSupport}`, 'var(--ok-tx)'],
                    ['Temporal alignment bonus', `+${inc.confidenceBreakdown.timeAlignment}`, 'var(--ok-tx)'],
                    ['Rival hypothesis contradiction', `+${inc.confidenceBreakdown.contradictionBonus}`, 'var(--ac)'],
                    ['Missing / unavailable sources', `${inc.confidenceBreakdown.missingSourcePenalty}`, 'var(--wn-tx)']
                  ].map(([lbl, val, col]) => (
                    <div className="row" key={lbl} style={{ borderBottom: '1px solid var(--bd)', paddingBottom: 6 }}>
                      <span className="k">{lbl}</span>
                      <span className="sp" />
                      <b className="mono" style={{ color: col }}>
                        {val}
                      </b>
                    </div>
                  ))}
                  <div className="row" style={{ paddingTop: 2 }}>
                    <b>Total confidence score</b>
                    <span className="sp" />
                    <b className="mono" style={{ fontSize: 16 }}>
                      {inc.confidence}/100
                    </b>
                  </div>
                </div>
              ) : (
                <div className="k">Confidence derived from evidence alignment and missing source penalties.</div>
              )}
            </div>

            <div className="card">
              <h2>Investigation telemetry</h2>
              <div className="grid g2">
                <div>
                  <div className="k">Time to detect</div>
                  <div className="v" style={{ fontSize: 22 }}>
                    48 s
                  </div>
                </div>
                <div>
                  <div className="k">Time to diagnose</div>
                  <div className="v" style={{ fontSize: 22 }}>
                    {(inc.steps[inc.steps.length - 1]?.offsetSec || 0) + 8} s
                  </div>
                </div>
                <div>
                  <div className="k">Read-only sources queried</div>
                  <div className="v" style={{ fontSize: 22 }}>
                    {inc.steps.length}
                  </div>
                </div>
                <div>
                  <div className="k">Evidence items verified</div>
                  <div className="v" style={{ fontSize: 22 }}>
                    {inc.evidence.length}
                  </div>
                </div>
              </div>
              <div className="k" style={{ marginTop: 10 }}>
                Write operations attempted: <b style={{ color: 'var(--ok-tx)' }}>0</b>
              </div>
            </div>
          </div>

          <div className="card">
            <h2>Ranked root cause alternatives</h2>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Hypothesis</th>
                    <th>Supporting evidence</th>
                    <th>Contradicting evidence</th>
                    <th>Confidence</th>
                  </tr>
                </thead>
                <tbody>
                  {inc.alternatives.map((alt) => (
                    <tr key={alt.cause}>
                      <td style={{ fontWeight: alt.confidence >= 40 ? 600 : 400 }}>{alt.cause}</td>
                      <td className="mono">{alt.supporting}</td>
                      <td className="k">{alt.contradicting}</td>
                      <td className="mono">
                        <b>{alt.confidence}%</b>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Stage 4: Evidence Vault, Challenge & Notes */}
      {stage >= 4 && (
        <>
          <div className="card">
            <h2>
              Stage 4 · Evidence vault
              <span className="badge badge-neu">
                {filteredEvidence.length} of {inc.evidence.length}
              </span>
              <span className="sp" />
              <button onClick={() => copyText(formatEvidenceText(inc), 'Evidence list', 'all-ev')} style={{ padding: '5px 10px', fontSize: 12 }}>
                {copiedId === 'all-ev' ? <Check size={13} /> : <Copy size={13} />} Copy all evidence
              </button>
            </h2>

            <div className="row" style={{ marginBottom: 12 }}>
              <input
                value={evidenceSearch}
                onChange={(e) => setEvidenceSearch(e.target.value)}
                placeholder="Search evidence ID, source, log snippet…"
                style={{ flex: 1, minWidth: 210 }}
              />
              <button className={`chip ${evidenceCat === 'All' ? 'on' : ''}`} onClick={() => setEvidenceCat('All')}>
                All
              </button>
              {evidenceCategories.map((cat) => (
                <button key={cat} className={`chip ${evidenceCat === cat ? 'on' : ''}`} onClick={() => setEvidenceCat(cat)}>
                  {cat}
                </button>
              ))}
            </div>

            {filteredEvidence.map((ev) => {
              const isOpen = !!openEvidenceIds[ev.id];
              return (
                <div className={`accordion ${isOpen ? 'open' : ''}`} key={ev.id}>
                  <button
                    className="accordion-head"
                    onClick={() => setOpenEvidenceIds((prev) => ({ ...prev, [ev.id]: !prev[ev.id] }))}
                  >
                    {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    <span className="mono k">{ev.id}</span>
                    <b>{ev.source}</b>
                    <span className="badge badge-neu">{ev.category}</span>
                    <span className="mono k">{ev.timestamp}</span>
                    <span className="sp" />
                    <span className="k" style={{ textAlign: 'right', maxWidth: 360, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {ev.headline}
                    </span>
                  </button>
                  {isOpen && (
                    <div className="accordion-body">
                      <p style={{ margin: '0 0 6px' }}>
                        <b style={{ color: 'var(--tx)' }}>Why it supports diagnosis:</b> {ev.rationale}
                      </p>
                      <div className="query-box">{ev.detail}</div>
                      <div className="row" style={{ marginTop: 8 }}>
                        <span className="k">Evidence weight: +{ev.weight} pts</span>
                        <span className="sp" />
                        <button
                          style={{ padding: '4px 9px', fontSize: 11.5 }}
                          onClick={() => copyText(`${ev.id} | ${ev.source} | ${ev.timestamp}\n${ev.headline}\n${ev.detail}`, ev.id, ev.id)}
                        >
                          {copiedId === ev.id ? <Check size={12} /> : <Copy size={12} />} Copy snippet
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

            <div className="k" style={{ marginTop: 10 }}>
              <b>Unavailable telemetry:</b> {inc.unavailableSource}
            </div>

            {inc.structuredDiagnosis?.evidence && inc.structuredDiagnosis.evidence.length > 0 && (
              <div style={{ marginTop: 16, paddingTop: 14, borderTop: '1px solid var(--bd)' }}>
                <div className="k" style={{ fontWeight: 700, marginBottom: 8 }}>
                  Structured diagnosis evidence ({inc.structuredDiagnosis.evidence.length})
                </div>
                {inc.structuredDiagnosis.evidence.map((sev) => {
                  const isOpen = !!openEvidenceIds[`struct-${sev.id}`];
                  return (
                    <div className={`accordion ${isOpen ? 'open' : ''}`} key={sev.id}>
                      <button
                        className="accordion-head"
                        onClick={() =>
                          setOpenEvidenceIds((prev) => ({ ...prev, [`struct-${sev.id}`]: !prev[`struct-${sev.id}`] }))
                        }
                      >
                        {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                        <span className="mono k">{sev.id}</span>
                        <span className="badge badge-ac">{sev.type}</span>
                        <b>{sev.source}</b>
                        <span className="mono k">{sev.timestamp}</span>
                        <span className="sp" />
                        <span className="k" style={{ textAlign: 'right', maxWidth: 340, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {sev.summary}
                        </span>
                      </button>
                      {isOpen && (
                        <div className="accordion-body">
                          <div className="k" style={{ marginBottom: 6 }}>
                            <b>Read-only query:</b> <span className="mono">{sev.query}</span>
                          </div>
                          {sev.raw_ref && <div className="query-box">{sev.raw_ref}</div>}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {challenge && challenge.incidentKey === inc.key && (
            <div className="card" style={{ borderColor: challenge.matched ? 'var(--ok)' : 'var(--ac)' }}>
              <h2>
                Blind Challenge result{' '}
                <span className={`badge ${challenge.matched ? 'badge-ok' : 'badge-wn'}`}>
                  {challenge.matched ? 'Your hypothesis matched!' : 'Hypothesis differed'}
                </span>
              </h2>
              <div className="grid g2">
                <div>
                  <div className="k">Actual scenario root cause</div>
                  <b>{challenge.actualCause}</b>
                </div>
                <div>
                  <div className="k">Your guess</div>
                  <b>{challenge.guess}</b>
                </div>
              </div>
            </div>
          )}

          {/* Investigation Notes */}
          <div className="card">
            <h2>Analyst investigation notes ({notes.length})</h2>
            {notes.length ? (
              <div style={{ marginBottom: 12 }}>
                {notes.map((n) => (
                  <div key={n.id} className="row" style={{ padding: '8px 0', borderBottom: '1px solid var(--bd)' }}>
                    <span className="mono k">{n.time}</span>
                    <b>{n.author}</b>
                    <span style={{ flex: 1 }}>{n.text}</span>
                    <button
                      className="icon-btn"
                      style={{ padding: 5, border: 'none', background: 'transparent', color: 'var(--t3)' }}
                      onClick={() => onDeleteNote(inc.key, n.id)}
                      title="Delete note"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="k" style={{ marginBottom: 10 }}>
                No notes yet. Add context or follow-up findings below (persisted locally).
              </div>
            )}
            <div className="row">
              <input
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && submitNote()}
                placeholder="Add a note, e.g. confirmed batch-export ran on primary DB…"
                style={{ flex: 1, minWidth: 220 }}
              />
              <button onClick={submitNote}>Add note</button>
            </div>
          </div>

          <div className="row">
            <button className="btn-primary" onClick={() => onNavigate('reports', inc.key)}>
              <FileText size={15} /> Open Diagnosis Report
            </button>
            <button onClick={() => onNavigate('architecture', inc.key)}>
              <GitBranch size={15} /> View Service Architecture Map
            </button>
          </div>
        </>
      )}
    </div>
  );
}
