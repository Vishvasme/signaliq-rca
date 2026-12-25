import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bell,
  FileText,
  FlaskConical,
  GitBranch,
  History,
  LayoutDashboard,
  Menu,
  PanelLeft,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  SunMoon,
  UploadCloud,
  X
} from 'lucide-react';
import {
  AccentPreset,
  AnomalyScenarioType,
  ApprovalDecision,
  BlockedAttempt,
  ChallengeState,
  DensityMode,
  Incident,
  IncidentStatus,
  MotionMode,
  NoteItem,
  NotificationItem,
  PageId,
  RangeKey,
  ThemeMode,
  ToastItem
} from './types';
import { BASE_INCIDENTS } from './data/scenarios';
import { computeHealthScore, createSimulatedIncident, formatTimeNow } from './utils/engine';
import { CommandPalette } from './components/CommandPalette';
import { OverviewPage } from './pages/OverviewPage';
import { MonitoringPage } from './pages/MonitoringPage';
import { SignalIngestPage } from './pages/SignalIngestPage';
import { IncidentsPage } from './pages/IncidentsPage';
import { InvestigationPage } from './pages/InvestigationPage';
import { ArchitecturePage } from './pages/ArchitecturePage';
import { HistoryPage } from './pages/HistoryPage';
import { PlaygroundPage } from './pages/PlaygroundPage';
import { ReportsPage } from './pages/ReportsPage';
import { AuditPage } from './pages/AuditPage';
import { SettingsPage } from './pages/SettingsPage';

const STORAGE_KEY = 'signaliq.v2.state';

interface PersistedState {
  liveIncidents: Incident[];
  baseStatuses: Record<string, IncidentStatus>;
  notifications: NotificationItem[];
  notes: Record<string, NoteItem[]>;
  pinnedKeys: string[];
  blockedAttempts: BlockedAttempt[];
  approvalDecisions: Record<string, ApprovalDecision[]>;
  challengeHistory: ChallengeState[];
  seq: number;
  range: RangeKey;
  theme: ThemeMode;
  accent: AccentPreset;
  density: DensityMode;
  motion: MotionMode;
  defaultSigma: number;
  notifyCritical: boolean;
  notifyAllAnomalies: boolean;
  navMin: boolean;
}

function loadState(): Partial<PersistedState> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Partial<PersistedState>) : {};
  } catch {
    return {};
  }
}

const NAV_ITEMS: Array<{ id: PageId; label: string; group: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Overview', group: 'Core', icon: LayoutDashboard },
  { id: 'monitoring', label: 'Live Monitoring', group: 'Core', icon: Activity },
  { id: 'ingest', label: 'Signal Analyzer', group: 'Core', icon: UploadCloud },
  { id: 'incidents', label: 'Incidents', group: 'Core', icon: AlertTriangle },
  { id: 'investigation', label: 'AI Investigation', group: 'Analysis', icon: Sparkles },
  { id: 'architecture', label: 'Service Architecture', group: 'Analysis', icon: GitBranch },
  { id: 'history', label: 'History & Compare', group: 'Analysis', icon: History },
  { id: 'playground', label: 'Playground', group: 'Tools', icon: FlaskConical },
  { id: 'reports', label: 'Reports', group: 'Tools', icon: FileText },
  { id: 'audit', label: 'Audit Log', group: 'System', icon: ShieldCheck },
  { id: 'settings', label: 'Settings', group: 'System', icon: Settings }
];

function buildInitialIncidents(saved: Partial<PersistedState>): Incident[] {
  const baseList = Object.values(BASE_INCIDENTS).map((b) => ({
    ...b,
    status: saved.baseStatuses?.[b.key] || b.status
  }));
  const live = (saved.liveIncidents || []).map((i) => ({
    ...i,
    status: i.status === 'Investigating' ? 'Detected' : i.status
  }));
  return [...live, ...baseList];
}

function parseHash(): { page: PageId; incKey?: string } {
  const raw = window.location.hash.slice(1) || 'overview';
  const [p, k] = raw.split('/');
  const valid = NAV_ITEMS.some((n) => n.id === p) ? (p as PageId) : 'overview';
  return { page: valid, incKey: k };
}

export function App() {
  const initialSaved = useMemo(() => loadState(), []);

  const [incidents, setIncidents] = useState<Incident[]>(() => buildInitialIncidents(initialSaved));
  const [seq, setSeq] = useState<number>(initialSaved.seq || 0);
  const [page, setPage] = useState<PageId>(() => parseHash().page);
  const [currentKey, setCurrentKey] = useState<string>(() => parseHash().incKey || 'pool');
  const [autoPlayNext, setAutoPlayNext] = useState(false);

  const [notifications, setNotifications] = useState<NotificationItem[]>(initialSaved.notifications || []);
  const [notes, setNotes] = useState<Record<string, NoteItem[]>>(initialSaved.notes || {});
  const [pinnedKeys, setPinnedKeys] = useState<string[]>(initialSaved.pinnedKeys || []);
  const [blockedAttempts, setBlockedAttempts] = useState<BlockedAttempt[]>(initialSaved.blockedAttempts || []);
  const [approvalDecisions, setApprovalDecisions] = useState<Record<string, ApprovalDecision[]>>(
    initialSaved.approvalDecisions || {}
  );
  const [challengeHistory, setChallengeHistory] = useState<ChallengeState[]>(initialSaved.challengeHistory || []);
  const [activeChallenge, setActiveChallenge] = useState<ChallengeState | undefined>(undefined);

  const [range, setRange] = useState<RangeKey>(initialSaved.range || '1h');
  const [theme, setTheme] = useState<ThemeMode>(initialSaved.theme || '');
  const [accent, setAccent] = useState<AccentPreset>(initialSaved.accent || 'cobalt');
  const [density, setDensity] = useState<DensityMode>(initialSaved.density || 'comfortable');
  const [motion, setMotion] = useState<MotionMode>(initialSaved.motion || 'full');
  const [defaultSigma, setDefaultSigma] = useState<number>(initialSaved.defaultSigma || 4);
  const [notifyCritical, setNotifyCritical] = useState<boolean>(initialSaved.notifyCritical ?? true);
  const [notifyAllAnomalies, setNotifyAllAnomalies] = useState<boolean>(initialSaved.notifyAllAnomalies ?? false);
  const [navMin, setNavMin] = useState<boolean>(initialSaved.navMin ?? false);

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const seqRef = useRef(seq);
  seqRef.current = seq;
  const notifRef = useRef<HTMLDivElement>(null);
  const bellRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!notifOpen) return;
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (notifRef.current?.contains(target) || bellRef.current?.contains(target)) return;
      setNotifOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [notifOpen]);

  // Apply theme, accent, density, motion attributes
  useEffect(() => {
    const root = document.documentElement;
    if (theme) root.dataset.theme = theme;
    else delete root.dataset.theme;
    if (accent && accent !== 'cobalt') root.dataset.accent = accent;
    else delete root.dataset.accent;
    if (density === 'compact') root.dataset.density = 'compact';
    else delete root.dataset.density;
    if (motion === 'reduced') root.dataset.motion = 'reduced';
    else delete root.dataset.motion;
  }, [theme, accent, density, motion]);

  // Persist to localStorage
  useEffect(() => {
    try {
      const liveIncidents = incidents.filter((i) => !BASE_INCIDENTS[i.key]);
      const baseStatuses = Object.fromEntries(
        incidents.filter((i) => BASE_INCIDENTS[i.key]).map((i) => [i.key, i.status])
      );
      const data: PersistedState = {
        liveIncidents,
        baseStatuses,
        notifications: notifications.slice(0, 30),
        notes,
        pinnedKeys,
        blockedAttempts: blockedAttempts.slice(0, 25),
        approvalDecisions,
        challengeHistory: challengeHistory.slice(0, 20),
        seq,
        range,
        theme,
        accent,
        density,
        motion,
        defaultSigma,
        notifyCritical,
        notifyAllAnomalies,
        navMin
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // ignore storage quota errors
    }
  }, [
    incidents,
    notifications,
    notes,
    pinnedKeys,
    blockedAttempts,
    approvalDecisions,
    challengeHistory,
    seq,
    range,
    theme,
    accent,
    density,
    motion,
    defaultSigma,
    notifyCritical,
    notifyAllAnomalies,
    navMin
  ]);

  // Sync URL hash
  useEffect(() => {
    const onHash = () => {
      const parsed = parseHash();
      setPage(parsed.page);
      if (parsed.incKey) setCurrentKey(parsed.incKey);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const pushToast = useCallback(
    (message: string, tone: ToastItem['tone'] = 'info', title?: string, onClick?: () => void) => {
      const id = `${Date.now()}-${Math.random()}`;
      setToasts((prev) => [...prev, { id, title, message, tone, onClick }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    []
  );

  const navigate = useCallback((nextPage: PageId, incKey?: string) => {
    setPage(nextPage);
    if (incKey) setCurrentKey(incKey);
    setMobileNavOpen(false);
    setNotifOpen(false);
    window.location.hash = incKey ? `${nextPage}/${incKey}` : nextPage;
  }, []);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
        return;
      }
      if (e.key === 'Escape') {
        setPaletteOpen(false);
        setShortcutsOpen(false);
        setNotifOpen(false);
        setMobileNavOpen(false);
        return;
      }
      const tag = (document.activeElement?.tagName || '').toUpperCase();
      if (e.key === '?' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const currentIncident = useMemo(
    () => incidents.find((i) => i.key === currentKey) || incidents[0],
    [incidents, currentKey]
  );

  const addNotification = useCallback((text: string, incidentKey: string, severity?: Incident['severity']) => {
    setNotifications((prev) => [
      { id: `${Date.now()}-${Math.random()}`, text, incidentKey, read: false, time: formatTimeNow(), severity },
      ...prev.slice(0, 29)
    ]);
  }, []);

  const updateIncidentStatus = useCallback(
    (key: string, status: IncidentStatus) => {
      setIncidents((prev) =>
        prev.map((inc) => {
          if (inc.key !== key) return inc;
          if (status === 'Closed' && inc.status !== 'Closed') {
            addNotification(`Incident ${inc.id} closed`, inc.key, inc.severity);
          } else if (status === 'Diagnosis completed' && inc.status === 'Investigating') {
            addNotification(`Investigation completed: ${inc.id}`, inc.key, inc.severity);
          } else if (status === 'Diagnosis uncertain' && inc.status === 'Investigating') {
            addNotification(`Diagnosis uncertain: ${inc.id}`, inc.key, inc.severity);
          }
          return { ...inc, status };
        })
      );
    },
    [addNotification]
  );

  const handleDetectedFromStream = useCallback(
    (type: AnomalyScenarioType, rule: string): Incident => {
      const nextSeq = seqRef.current + 1;
      setSeq(nextSeq);
      const inc = createSimulatedIncident(type, nextSeq, rule);
      setIncidents((prev) => [inc, ...prev]);
      addNotification(`Anomaly detected: ${inc.id} (${inc.title})`, inc.key, inc.severity);
      if (notifyAllAnomalies || (notifyCritical && inc.severity === 'Critical')) {
        pushToast(`${inc.id} created — click to investigate.`, inc.severity === 'Critical' ? 'cr' : 'wn', 'Anomaly detected', () =>
          navigate('investigation', inc.key)
        );
      }
      return inc;
    },
    [addNotification, notifyAllAnomalies, notifyCritical, pushToast, navigate]
  );

  const handleCustomIncidentCreated = useCallback(
    (inc: Incident) => {
      setSeq((s) => s + 1);
      setIncidents((prev) => [inc, ...prev]);
      setCurrentKey(inc.key);
      addNotification(`Live signal ingested: ${inc.id}`, inc.key, inc.severity);
      pushToast(`${inc.id} diagnosed (${inc.confidence}% confidence)`, 'ok', 'Signal analyzed', () =>
        navigate('investigation', inc.key)
      );
    },
    [addNotification, pushToast, navigate]
  );

  const handleLaunchPlayground = useCallback(
    (type: AnomalyScenarioType) => {
      const nextSeq = seqRef.current + 1;
      setSeq(nextSeq);
      const inc = createSimulatedIncident(
        type,
        nextSeq,
        'Playground fault injection: sustained anomaly exceeded baseline threshold for 3 samples'
      );
      setIncidents((prev) => [inc, ...prev]);
      setActiveChallenge(undefined);
      addNotification(`Playground scenario launched: ${inc.id}`, inc.key, inc.severity);
      setAutoPlayNext(true);
      navigate('investigation', inc.key);
    },
    [addNotification, navigate]
  );

  const handleStartChallenge = useCallback(
    (guess: string) => {
      const pool: AnomalyScenarioType[] = ['db', 'api', 'cpu', 'queue'];
      const chosen = pool[Math.floor(Math.random() * pool.length)];
      const nextSeq = seqRef.current + 1;
      setSeq(nextSeq);
      const inc = createSimulatedIncident(chosen, nextSeq, 'Blind challenge scenario (hidden root cause)');
      inc.title = 'Unclassified anomaly (blind challenge)';
      const actualCause = inc.confidence < 60 ? 'No definitive cause' : inc.rootCause.title;
      const challengeObj: ChallengeState = {
        incidentKey: inc.key,
        guess,
        actualCause,
        matched: guess === actualCause,
        time: formatTimeNow()
      };
      setIncidents((prev) => [inc, ...prev]);
      setActiveChallenge(challengeObj);
      setChallengeHistory((prev) => [challengeObj, ...prev]);
      setAutoPlayNext(true);
      navigate('investigation', inc.key);
    },
    [navigate]
  );

  const handleClearGenerated = useCallback(() => {
    setIncidents((prev) => prev.filter((i) => !!BASE_INCIDENTS[i.key]));
    setPinnedKeys((prev) => prev.filter((k) => !!BASE_INCIDENTS[k]));
    setNotifications((prev) => prev.filter((n) => !!BASE_INCIDENTS[n.incidentKey]));
    if (!BASE_INCIDENTS[currentKey]) setCurrentKey('pool');
    pushToast('Cleared all generated and ingested incidents', 'info');
  }, [currentKey, pushToast]);

  const handleResetDemoData = useCallback(() => {
    setIncidents(Object.values(BASE_INCIDENTS));
    setSeq(0);
    setNotifications([]);
    setNotes({});
    setPinnedKeys([]);
    setBlockedAttempts([]);
    setApprovalDecisions({});
    setChallengeHistory([]);
    setActiveChallenge(undefined);
    setCurrentKey('pool');
    pushToast('Demo data reset to factory baseline', 'ok');
  }, [pushToast]);

  const handleTogglePin = useCallback((key: string) => {
    setPinnedKeys((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [key, ...prev]));
  }, []);

  const handleAddNote = useCallback(
    (key: string, text: string) => {
      setNotes((prev) => ({
        ...prev,
        [key]: [...(prev[key] || []), { id: `${Date.now()}`, time: formatTimeNow(), author: 'Alex Kumar', text }]
      }));
      pushToast('Note added', 'ok');
    },
    [pushToast]
  );

  const handleDeleteNote = useCallback((key: string, noteId: string) => {
    setNotes((prev) => ({
      ...prev,
      [key]: (prev[key] || []).filter((n) => n.id !== noteId)
    }));
  }, []);

  const handleRecordApproval = useCallback(
    (incKey: string, decision: ApprovalDecision) => {
      setApprovalDecisions((prev) => ({
        ...prev,
        [incKey]: [decision, ...(prev[incKey] || [])]
      }));
      addNotification(
        `Human approval gate (${decision.decision}) logged for ${decision.incident_id} — 0 changes applied`,
        incKey,
        'Medium'
      );
      pushToast(
        `${decision.decision} recorded for ${decision.incident_id}. Execution blocked — 0 changes applied.`,
        decision.decision === 'APPROVE' ? 'ok' : 'wn',
        'Human Approval Gate'
      );
    },
    [addNotification, pushToast]
  );

  const handleSimulateBlockedWrite = useCallback(
    (action: string, target: string) => {
      const attempt: BlockedAttempt = {
        id: `BLK-${Date.now()}`,
        time: formatTimeNow(),
        action,
        target,
        reason: 'Denied by READ-ONLY guardrail policy (no write scope)'
      };
      setBlockedAttempts((prev) => [attempt, ...prev]);
      pushToast(`${action} on ${target} was blocked by read-only policy.`, 'cr', 'Guardrail enforced');
    },
    [pushToast]
  );

  const toggleThemeQuick = useCallback(() => {
    const isDark =
      theme === 'dark' || (!theme && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    setTheme(isDark ? 'light' : 'dark');
  }, [theme]);

  const health = computeHealthScore(incidents);
  const openCount = incidents.filter((i) => i.status !== 'Closed').length;
  const unreadNotifs = notifications.filter((n) => !n.read).length;

  let lastGroup = '';

  return (
    <div className={`app-shell ${navMin ? 'nav-min' : ''}`}>
      {/* Header */}
      <header className="app-header">
        <button className="icon-btn mobile-only" onClick={() => setMobileNavOpen((v) => !v)} aria-label="Menu">
          <Menu size={18} />
        </button>
        <button
          className="icon-btn desktop-only"
          onClick={() => setNavMin((v) => !v)}
          title="Toggle sidebar"
          aria-label="Toggle sidebar"
        >
          <PanelLeft size={16} />
        </button>
        <div className="logo" onClick={() => navigate('overview')}>
          <span className="logo-mark">S</span>
          <span className="logo-text">
            SignalIQ
            <span className="logo-sub">Agentic RCA Console</span>
          </span>
        </div>

        <span className="pill desktop-only">
          <span
            className="dot"
            style={{ background: `var(--${health > 85 ? 'ok' : health > 70 ? 'wn' : 'cr'})` }}
          />
          Health {health}%
        </span>

        <span className="sp" />

        <button
          className="desktop-only"
          onClick={() => setPaletteOpen(true)}
          style={{
            minWidth: 230,
            justifyContent: 'space-between',
            color: 'var(--t2)',
            background: 'color-mix(in srgb, var(--sf2) 72%, transparent)'
          }}
        >
          <span className="row" style={{ gap: 7 }}>
            <Search size={14} /> Search incidents, services…
          </span>
          <span
            className="mono"
            style={{
              fontSize: 10,
              padding: '2px 6px',
              border: '1px solid var(--bd)',
              borderRadius: 6,
              background: 'var(--sf)',
              color: 'var(--t3)'
            }}
          >
            Ctrl K
          </span>
        </button>

        <span
          className="pill pill-ro"
          onClick={() => navigate('audit')}
          title="Strictly read-only against every investigated system. Click to open Audit Log."
        >
          <span className="dot dot-pulse" />
          READ-ONLY
        </span>

        <button
          className="icon-btn desktop-only"
          onClick={() => setShortcutsOpen(true)}
          title="Keyboard shortcuts (?)"
          aria-label="Keyboard shortcuts"
          style={{ fontWeight: 700, minWidth: 34 }}
        >
          ?
        </button>

        <button
          ref={bellRef}
          className="icon-btn"
          style={{ position: 'relative' }}
          onClick={() => setNotifOpen((v) => !v)}
          aria-label="Notifications"
          title="Notifications"
        >
          <Bell size={16} />
          {unreadNotifs > 0 && (
            <span
              style={{
                position: 'absolute',
                top: 3,
                right: 3,
                minWidth: 16,
                height: 16,
                padding: '0 4px',
                borderRadius: 99,
                background: 'var(--cr)',
                color: '#fff',
                fontSize: 9.5,
                fontWeight: 700,
                display: 'grid',
                placeItems: 'center'
              }}
            >
              {unreadNotifs}
            </span>
          )}
        </button>

        <button className="icon-btn" onClick={toggleThemeQuick} title="Switch theme" aria-label="Switch theme">
          <SunMoon size={16} />
        </button>

        <button
          onClick={() => navigate('settings')}
          title="Settings & Profile"
          style={{
            width: 34,
            height: 34,
            padding: 0,
            justifyContent: 'center',
            borderRadius: 10,
            background: 'linear-gradient(180deg, var(--sf2), var(--sf))',
            fontSize: 11,
            fontWeight: 800,
            color: 'var(--ac)'
          }}
        >
          AK
        </button>
      </header>

      {/* Mobile Nav Backdrop */}
      <div className={`nav-backdrop ${mobileNavOpen ? 'open' : ''}`} onClick={() => setMobileNavOpen(false)} />

      {/* Sidebar Nav */}
      <nav className={`app-nav ${mobileNavOpen ? 'open' : ''}`} aria-label="Primary navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const showGroup = item.group !== lastGroup;
          lastGroup = item.group;
          return (
            <div key={item.id}>
              {showGroup && <div className="nav-sec-t">{item.group}</div>}
              <button
                className={`nav-link ${page === item.id ? 'active' : ''}`}
                onClick={() => navigate(item.id)}
                title={item.label}
              >
                <Icon size={17} />
                <span className="nav-label">{item.label}</span>
                {item.id === 'incidents' && <span className="nav-badge">{openCount}</span>}
              </button>
            </div>
          );
        })}

        {pinnedKeys.length > 0 && (
          <>
            <div className="nav-sec-t">Pinned</div>
            {pinnedKeys.map((pk) => {
              const inc = incidents.find((i) => i.key === pk);
              if (!inc) return null;
              return (
                <button
                  key={pk}
                  className={`nav-link ${page === 'investigation' && currentKey === pk ? 'active' : ''}`}
                  onClick={() => navigate('investigation', pk)}
                >
                  <span className="dot" style={{ background: 'var(--cr)' }} />
                  <span className="nav-label mono">{inc.id}</span>
                </button>
              );
            })}
          </>
        )}

        <div className="nav-foot">
          Shaastra FedEx Hackathon
          <br />
          Level 1 · Read-Only Agent
        </div>
      </nav>

      {/* Main Content */}
      <main className="app-main">
        {page === 'overview' && (
          <OverviewPage incidents={incidents} range={range} onChangeRange={setRange} onNavigate={navigate} />
        )}
        {page === 'monitoring' && (
          <MonitoringPage
            incidents={incidents}
            currentIncident={currentIncident}
            defaultSigma={defaultSigma}
            onDetected={handleDetectedFromStream}
            onClearGenerated={handleClearGenerated}
            onOpenIncident={(k) => navigate('investigation', k)}
          />
        )}
        {page === 'ingest' && (
          <SignalIngestPage
            defaultSigma={defaultSigma}
            nextSeq={seq + 1}
            onCreateIncident={handleCustomIncidentCreated}
            onOpenInvestigation={(k) => navigate('investigation', k)}
          />
        )}
        {page === 'incidents' && (
          <IncidentsPage
            incidents={incidents}
            pinnedKeys={pinnedKeys}
            onTogglePin={handleTogglePin}
            onOpenInvestigation={(k) => navigate('investigation', k)}
            onUpdateStatus={updateIncidentStatus}
          />
        )}
        {page === 'investigation' && (
          <InvestigationPage
            incidents={incidents}
            currentIncident={currentIncident}
            pinnedKeys={pinnedKeys}
            notes={notes[currentIncident.key] || []}
            challenge={
              activeChallenge?.incidentKey === currentIncident.key
                ? activeChallenge
                : challengeHistory.find((c) => c.incidentKey === currentIncident.key)
            }
            autoPlay={autoPlayNext}
            onConsumeAutoPlay={() => setAutoPlayNext(false)}
            onSelectIncident={(k) => navigate('investigation', k)}
            onTogglePin={handleTogglePin}
            onUpdateStatus={updateIncidentStatus}
            onAddNote={handleAddNote}
            onDeleteNote={handleDeleteNote}
            approvalDecisions={approvalDecisions[currentIncident.key] || []}
            onRecordApproval={handleRecordApproval}
            onNavigate={navigate}
            onNotifyToast={pushToast}
          />
        )}
        {page === 'architecture' && (
          <ArchitecturePage
            incidents={incidents}
            currentIncident={currentIncident}
            onSelectIncident={(k) => navigate('architecture', k)}
            onNavigate={navigate}
          />
        )}
        {page === 'history' && (
          <HistoryPage
            incidents={incidents}
            currentIncident={currentIncident}
            onSelectIncident={(k) => navigate('history', k)}
          />
        )}
        {page === 'playground' && (
          <PlaygroundPage
            challengeHistory={challengeHistory}
            onLaunchScenario={handleLaunchPlayground}
            onStartChallenge={handleStartChallenge}
          />
        )}
        {page === 'reports' && (
          <ReportsPage
            incidents={incidents}
            currentIncident={currentIncident}
            onSelectIncident={(k) => navigate('reports', k)}
            onNotifyToast={pushToast}
          />
        )}
        {page === 'audit' && (
          <AuditPage
            incidents={incidents}
            blockedAttempts={blockedAttempts}
            approvalDecisions={approvalDecisions}
            onSimulateBlockedWrite={handleSimulateBlockedWrite}
            onNotifyToast={pushToast}
          />
        )}
        {page === 'settings' && (
          <SettingsPage
            theme={theme}
            accent={accent}
            density={density}
            motion={motion}
            defaultSigma={defaultSigma}
            notifyCritical={notifyCritical}
            notifyAllAnomalies={notifyAllAnomalies}
            onChangeTheme={setTheme}
            onChangeAccent={setAccent}
            onChangeDensity={setDensity}
            onChangeMotion={setMotion}
            onChangeDefaultSigma={setDefaultSigma}
            onToggleNotifyCritical={setNotifyCritical}
            onToggleNotifyAll={setNotifyAllAnomalies}
            onResetDemoData={handleResetDemoData}
          />
        )}
      </main>

      {/* Notifications Popover */}
      {notifOpen && (
        <div className="popover" ref={notifRef}>
          <div className="row" style={{ marginBottom: 8 }}>
            <h2 style={{ margin: 0 }}>Notifications</h2>
            <span className="sp" />
            <button
              style={{ padding: '4px 8px', fontSize: 11 }}
              onClick={() => setNotifications((prev) => prev.map((n) => ({ ...n, read: true })))}
            >
              Mark read
            </button>
            <button style={{ padding: '4px 8px', fontSize: 11 }} onClick={() => setNotifications([])}>
              Clear
            </button>
            <button className="icon-btn" style={{ padding: 4 }} onClick={() => setNotifOpen(false)}>
              <X size={14} />
            </button>
          </div>
          {notifications.length ? (
            notifications.slice(0, 10).map((n) => (
              <div
                key={n.id}
                style={{
                  padding: '8px 0',
                  borderBottom: '1px solid var(--bd)',
                  cursor: 'pointer',
                  opacity: n.read ? 0.6 : 1
                }}
                onClick={() => {
                  setNotifications((prev) => prev.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
                  navigate('investigation', n.incidentKey);
                }}
              >
                {!n.read && <span className="dot" style={{ background: 'var(--ac)', marginRight: 6 }} />}
                <span>{n.text}</span> <span className="mono k">{n.time}</span>
              </div>
            ))
          ) : (
            <div className="k" style={{ padding: '10px 0' }}>
              No notifications yet. Trigger a scenario in Live Monitoring, Signal Analyzer, or Playground.
            </div>
          )}
        </div>
      )}

      {/* Command Palette */}
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        incidents={incidents}
        navItems={NAV_ITEMS.map((n) => ({ id: n.id, label: n.label }))}
        onNavigate={navigate}
        onToggleTheme={toggleThemeQuick}
        onSetAccent={(a) => {
          setAccent(a);
          pushToast(`Accent palette set to ${a}`, 'info');
        }}
      />

      {/* Keyboard Shortcuts Modal */}
      {shortcutsOpen && (
        <div className="modal-backdrop" onClick={() => setShortcutsOpen(false)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 480 }}>
            <div className="row" style={{ marginBottom: 10 }}>
              <h2 style={{ margin: 0 }}>Keyboard shortcuts</h2>
              <span className="sp" />
              <button onClick={() => setShortcutsOpen(false)}>Esc</button>
            </div>
            <table>
              <tbody>
                <tr>
                  <td className="mono">Ctrl / Cmd + K</td>
                  <td>Open Command Palette</td>
                </tr>
                <tr>
                  <td className="mono">↑ / ↓ / Enter</td>
                  <td>Navigate &amp; select in Command Palette</td>
                </tr>
                <tr>
                  <td className="mono">?</td>
                  <td>Toggle keyboard shortcuts guide</td>
                </tr>
                <tr>
                  <td className="mono">Esc</td>
                  <td>Close modals, popovers &amp; mobile menu</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Toast Container */}
      <div className="toast-wrap">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`toast ${t.tone}`}
            style={{ cursor: t.onClick ? 'pointer' : 'default' }}
            onClick={() => {
              if (t.onClick) t.onClick();
              setToasts((prev) => prev.filter((x) => x.id !== t.id));
            }}
          >
            {t.title && <div style={{ fontWeight: 700, marginBottom: 2 }}>{t.title}</div>}
            <div className="k" style={{ color: 'var(--tx)' }}>
              {t.message}
            </div>
            <div className="toast-bar" />
          </div>
        ))}
      </div>
    </div>
  );
}

export default App;
