import { useState } from 'react';
import { AccentPreset, DensityMode, MotionMode, ThemeMode } from '../types';
import { PERMISSION_MATRIX } from '../data/scenarios';

interface SettingsPageProps {
  theme: ThemeMode;
  accent: AccentPreset;
  density: DensityMode;
  motion: MotionMode;
  defaultSigma: number;
  notifyCritical: boolean;
  notifyAllAnomalies: boolean;
  onChangeTheme: (t: ThemeMode) => void;
  onChangeAccent: (a: AccentPreset) => void;
  onChangeDensity: (d: DensityMode) => void;
  onChangeMotion: (m: MotionMode) => void;
  onChangeDefaultSigma: (s: number) => void;
  onToggleNotifyCritical: (v: boolean) => void;
  onToggleNotifyAll: (v: boolean) => void;
  onResetDemoData: () => void;
}

const ACCENT_OPTIONS: Array<{ id: AccentPreset; color: string; label: string }> = [
  { id: 'cobalt', color: '#2563eb', label: 'Cobalt' },
  { id: 'violet', color: '#7c3aed', label: 'Violet' },
  { id: 'emerald', color: '#059669', label: 'Emerald' },
  { id: 'amber', color: '#d97706', label: 'Amber' },
  { id: 'rose', color: '#e11d48', label: 'Rose' }
];

export function SettingsPage({
  theme,
  accent,
  density,
  motion,
  defaultSigma,
  notifyCritical,
  notifyAllAnomalies,
  onChangeTheme,
  onChangeAccent,
  onChangeDensity,
  onChangeMotion,
  onChangeDefaultSigma,
  onToggleNotifyCritical,
  onToggleNotifyAll,
  onResetDemoData
}: SettingsPageProps) {
  const [confirmReset, setConfirmReset] = useState(false);

  const handleReset = () => {
    if (!confirmReset) {
      setConfirmReset(true);
      setTimeout(() => setConfirmReset(false), 4000);
      return;
    }
    setConfirmReset(false);
    onResetDemoData();
  };

  return (
    <div className="page-enter">
      <div className="eyebrow">Workspace Preferences</div>
      <h1>Settings</h1>
      <p className="sub">
        Customize theme, accent palette, layout density, anomaly detector sensitivity, notifications, and persisted demo
        state.
      </p>

      <div className="grid g2">
        <div className="card">
          <h2>Appearance &amp; Theme</h2>
          <div className="k" style={{ marginBottom: 6 }}>
            Color mode
          </div>
          <div className="row" style={{ marginBottom: 16 }}>
            <button className={theme === 'light' ? 'btn-on' : ''} onClick={() => onChangeTheme('light')}>
              Light
            </button>
            <button className={theme === 'dark' ? 'btn-on' : ''} onClick={() => onChangeTheme('dark')}>
              Dark
            </button>
            <button className={theme === '' ? 'btn-on' : ''} onClick={() => onChangeTheme('')}>
              System
            </button>
          </div>

          <div className="k" style={{ marginBottom: 6 }}>
            Accent palette
          </div>
          <div className="row" style={{ marginBottom: 16 }}>
            {ACCENT_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                className={`swatch ${accent === opt.id ? 'on' : ''}`}
                style={{ background: opt.color }}
                title={opt.label}
                aria-label={`${opt.label} accent`}
                onClick={() => onChangeAccent(opt.id)}
              />
            ))}
          </div>

          <div className="k" style={{ marginBottom: 6 }}>
            Layout density &amp; motion
          </div>
          <div className="row">
            <button className={density === 'comfortable' ? 'btn-on' : ''} onClick={() => onChangeDensity('comfortable')}>
              Comfortable
            </button>
            <button className={density === 'compact' ? 'btn-on' : ''} onClick={() => onChangeDensity('compact')}>
              Compact
            </button>
            <button onClick={() => onChangeMotion(motion === 'reduced' ? 'full' : 'reduced')}>
              Reduced motion: {motion === 'reduced' ? 'On' : 'Off'}
            </button>
          </div>
        </div>

        <div className="card">
          <h2>Detector &amp; Notifications</h2>
          <div className="k" style={{ marginBottom: 6 }}>
            Default anomaly z-score threshold
          </div>
          <select
            value={defaultSigma}
            onChange={(e) => onChangeDefaultSigma(Number(e.target.value))}
            style={{ marginBottom: 16 }}
          >
            <option value={2.5}>2.5σ (High sensitivity)</option>
            <option value={3}>3.0σ (Balanced)</option>
            <option value={4}>4.0σ (Standard)</option>
            <option value={5}>5.0σ (Strict)</option>
          </select>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 16 }}>
            <label className="row" style={{ cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={notifyCritical}
                onChange={(e) => onToggleNotifyCritical(e.target.checked)}
              />
              <span>Toast alert on Critical incidents</span>
            </label>
            <label className="row" style={{ cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={notifyAllAnomalies}
                onChange={(e) => onToggleNotifyAll(e.target.checked)}
              />
              <span>Toast alert on all newly detected anomalies</span>
            </label>
          </div>

          <h2>Profile &amp; Demo state</h2>
          <div className="k" style={{ marginBottom: 12 }}>
            Analyst: <b>Alex Kumar · SRE</b> (Read-Only Viewer Role)
          </div>
          <button className={confirmReset ? 'btn-danger' : ''} onClick={handleReset}>
            {confirmReset ? 'Click again to confirm full reset' : 'Reset demo data'}
          </button>
        </div>

        <div className="card">
          <h2>Connected data sources</h2>
          {[
            ['Metrics store (Prometheus-compatible)', 'Simulated'],
            ['Application logs (Loki-compatible)', 'Simulated'],
            ['Distributed traces (OTel / Jaeger)', 'Simulated'],
            ['PostgreSQL stats (SELECT-only)', 'Simulated'],
            ['Custom Signal Ingest (JSON / CSV)', 'Ready'],
            ['External vendor internal logs', 'Disconnected']
          ].map(([name, status]) => (
            <div className="row" key={name} style={{ padding: '8px 0', borderBottom: '1px solid var(--bd)' }}>
              <span>{name}</span>
              <span className="sp" />
              <span
                className={`badge ${
                  status === 'Ready' ? 'badge-ok' : status === 'Simulated' ? 'badge-wn' : 'badge-neu'
                }`}
              >
                {status}
              </span>
            </div>
          ))}
        </div>

        <div className="card">
          <h2>Read-only guardrail summary</h2>
          <table>
            <tbody>
              {PERMISSION_MATRIX.slice(0, 8).map((p) => (
                <tr key={p.label}>
                  <td>{p.label}</td>
                  <td>
                    <span className={`badge ${p.allowed ? 'badge-ok' : 'badge-cr'}`}>
                      {p.allowed ? 'Allowed' : 'Blocked'}
                    </span>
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
