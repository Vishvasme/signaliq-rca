import { useState } from 'react';
import { Award, Play, Sparkles } from 'lucide-react';
import { AnomalyScenarioType, ChallengeState } from '../types';
import { BASE_INCIDENTS } from '../data/scenarios';
import { SeverityBadge } from '../components/Badges';

interface PlaygroundPageProps {
  challengeHistory: ChallengeState[];
  onLaunchScenario: (type: AnomalyScenarioType) => void;
  onStartChallenge: (guess: string) => void;
}

const SCENARIOS: Array<{
  type: AnomalyScenarioType;
  title: string;
  severity: 'Critical' | 'High' | 'Medium';
  affected: string;
  difficulty: string;
  desc: string;
}> = [
  {
    type: 'db',
    title: 'Database connection pool exhaustion',
    severity: 'Critical',
    affected: 'PostgreSQL DB / Order Processing',
    difficulty: 'Medium',
    desc: 'Simulates a runaway batch-export job saturating max_connections=100 and causing request queueing.'
  },
  {
    type: 'api',
    title: 'External payment API degradation',
    severity: 'High',
    affected: 'API Gateway / Payment Service',
    difficulty: 'Medium',
    desc: 'Simulates third-party vendor latency rising 13× while gateway CPU remains healthy.'
  },
  {
    type: 'cpu',
    title: 'CPU spike from abnormal login burst',
    severity: 'Medium',
    affected: 'Authentication Service',
    difficulty: 'Easy',
    desc: 'Simulates concentrated automated login attempts saturating bcrypt password hashing CPU.'
  },
  {
    type: 'queue',
    title: 'Message queue backlog (uncertain)',
    severity: 'Medium',
    affected: 'Message Queue / Order Processing',
    difficulty: 'Hard (insufficient evidence)',
    desc: 'Tests agent humility: DB exporter is offline, so the agent reports low confidence instead of hallucinating.'
  }
];

export function PlaygroundPage({ challengeHistory, onLaunchScenario, onStartChallenge }: PlaygroundPageProps) {
  const [guess, setGuess] = useState(BASE_INCIDENTS.pool.rootCause.title);
  const wins = challengeHistory.filter((c) => c.matched).length;

  return (
    <div className="page-enter">
      <div className="eyebrow">Fault Injection Lab</div>
      <h1>Investigation Playground</h1>
      <p className="sub">
        Trigger realistic incident scenarios to watch SignalIQ detect the anomaly and auto-play the read-only 4-stage
        investigation end to end.
      </p>

      <div className="grid g2" style={{ marginBottom: 16 }}>
        {SCENARIOS.map((s) => (
          <div
            key={s.type}
            className="card card-hover"
            style={{ cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 8 }}
            onClick={() => onLaunchScenario(s.type)}
          >
            <div className="row">
              <b>{s.title}</b>
              <span className="sp" />
              <SeverityBadge severity={s.severity} />
            </div>
            <div className="k">{s.desc}</div>
            <div className="row" style={{ marginTop: 'auto', paddingTop: 6 }}>
              <span className="k mono">
                {s.affected} · {s.difficulty}
              </span>
              <span className="sp" />
              <button className="btn-primary" style={{ padding: '5px 11px', fontSize: 12 }}>
                <Play size={12} /> Run scenario
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className="card" style={{ borderColor: 'color-mix(in srgb, var(--ac) 35%, var(--bd))' }}>
        <div className="row" style={{ marginBottom: 6 }}>
          <h2 style={{ margin: 0 }}>
            <Sparkles size={16} style={{ color: 'var(--ac)' }} /> Challenge the Agent (Blind Test)
          </h2>
          <span className="sp" />
          {challengeHistory.length > 0 && (
            <span className="badge badge-ok">
              <Award size={12} /> Score: {wins}/{challengeHistory.length}
            </span>
          )}
        </div>
        <div className="k" style={{ marginBottom: 12 }}>
          A random hidden anomaly is injected. Commit your hypothesis first, watch the read-only investigation execute,
          and compare your diagnosis against the actual cause at the end.
        </div>
        <div className="row">
          <select value={guess} onChange={(e) => setGuess(e.target.value)} style={{ minWidth: 280 }} aria-label="Your hypothesis">
            <option value={BASE_INCIDENTS.pool.rootCause.title}>{BASE_INCIDENTS.pool.rootCause.title}</option>
            <option value={BASE_INCIDENTS.api.rootCause.title}>{BASE_INCIDENTS.api.rootCause.title}</option>
            <option value={BASE_INCIDENTS.cpu.rootCause.title}>{BASE_INCIDENTS.cpu.rootCause.title}</option>
            <option value="No definitive cause">No definitive cause (insufficient evidence)</option>
          </select>
          <button className="btn-primary" onClick={() => onStartChallenge(guess)}>
            Start blind investigation
          </button>
        </div>
      </div>
    </div>
  );
}
