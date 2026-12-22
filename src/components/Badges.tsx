import { IncidentStatus, Severity } from '../types';

export function SeverityBadge({ severity }: { severity: Severity }) {
  const cls =
    severity === 'Critical'
      ? 'badge-cr'
      : severity === 'High'
        ? 'badge-wn'
        : severity === 'Medium'
          ? 'badge-ac'
          : 'badge-ok';
  return <span className={`badge ${cls}`}>{severity}</span>;
}

export function StatusBadge({ status }: { status: IncidentStatus }) {
  const cls =
    status === 'Diagnosis completed'
      ? 'badge-ok'
      : status === 'Diagnosis uncertain'
        ? 'badge-wn'
        : status === 'Closed'
          ? 'badge-neu'
          : 'badge-ac';
  return <span className={`badge ${cls}`}>{status}</span>;
}
