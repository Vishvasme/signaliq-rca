import { jsPDF } from 'jspdf';
import { Incident } from '../types';

export function downloadBlob(filename: string, data: BlobPart, mime = 'application/octet-stream') {
  const blob = data instanceof Blob ? data : new Blob([data], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1200);
}

export function formatReportMarkdown(inc: Incident): string {
  return [
    `# ${inc.id} — ${inc.title}`,
    `Severity: ${inc.severity} | Service: ${inc.service} | Detected: ${inc.detectedAt} | Status: ${inc.status}`,
    `Signal: ${inc.metric} — Observed ${inc.observed} vs Baseline ${inc.baseline} (${inc.deviation}, ${inc.zScore}σ)`,
    `Detection Rule: ${inc.detectionRule}`,
    '',
    `## Root Cause Diagnosis (Confidence: ${inc.confidence}%)`,
    `**${inc.confidence < 60 ? 'Insufficient evidence for a definitive root cause.' : inc.rootCause.title}**`,
    inc.rootCause.explanation,
    `- Trigger: ${inc.rootCause.trigger}`,
    `- Affected: ${inc.rootCause.affected}`,
    '',
    '## Investigation Timeline (Read-Only)',
    ...inc.steps.map((s) => `- +${s.offsetSec}s **${s.title}** [${s.source}] — ${s.summary}`),
    '',
    '## Supporting Evidence',
    ...inc.evidence.map((e) => `- \`${e.id}\` (${e.source} @ ${e.timestamp}): ${e.headline} — ${e.rationale}`),
    '',
    '## Remaining Uncertainties',
    inc.unavailableSource,
    '',
    '## Suggested Next Read-Only Checks',
    ...inc.nextChecks.map((c) => `- ${c}`),
    '',
    '_Read-only audit guarantee: 0 write operations attempted._'
  ].join('\n');
}

export function formatEvidenceText(inc: Incident): string {
  return inc.evidence.map((e) => `${e.id} | ${e.source} | ${e.timestamp} | ${e.headline} | ${e.rationale}`).join('\n');
}

export function exportIncidentJSON(inc: Incident) {
  downloadBlob(
    `${inc.id}-diagnosis-report.json`,
    JSON.stringify({ ...inc, exportedAt: new Date().toISOString(), mode: 'read-only' }, null, 2),
    'application/json'
  );
}

export function exportIncidentMarkdown(inc: Incident) {
  downloadBlob(`${inc.id}-diagnosis-report.md`, formatReportMarkdown(inc), 'text/markdown');
}

export function exportAuditCSV(incidents: Incident[]) {
  const header = 'AuditID,IncidentID,Timestamp,Operation,DataSource,LatencyMs,Result,Permission\n';
  const rows = incidents
    .flatMap((inc) =>
      inc.steps.map((s, idx) => {
        const clean = (v: string) => `"${v.replace(/"/g, '""')}"`;
        return [
          `AUD-${inc.id.slice(4)}-${idx + 1}`,
          inc.id,
          clean(`${inc.detectedAt} +${s.offsetSec}s`),
          clean(`READ · ${s.title}`),
          clean(s.source),
          s.latencyMs,
          clean(s.outcome),
          'Allowed (read-only)'
        ].join(',');
      })
    )
    .join('\n');
  downloadBlob('signaliq-audit-log.csv', header + rows, 'text/csv');
}

export function exportIncidentPDF(inc: Incident) {
  const doc = new jsPDF();
  let y = 18;
  const write = (text: string, size = 10, bold = false, color: [number, number, number] = [15, 23, 42]) => {
    doc.setFontSize(size);
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setTextColor(...color);
    const lines = doc.splitTextToSize(text, 174) as string[];
    lines.forEach((line) => {
      if (y > 280) {
        doc.addPage();
        y = 18;
      }
      doc.text(line, 18, y);
      y += size * 0.45 + 2;
    });
  };

  write('SignalIQ — Read-Only Root Cause Diagnosis Report', 16, true, [37, 99, 235]);
  write(`${inc.id} · ${inc.title}`, 12, true);
  write(`Severity: ${inc.severity}  |  Service: ${inc.service}  |  Detected: ${inc.detectedAt}  |  Status: ${inc.status}`, 9, false, [91, 107, 128]);
  y += 3;

  write('1. Observed Abnormal Signal', 11, true);
  write(`${inc.metric}: ${inc.observed} vs baseline ${inc.baseline} (${inc.deviation}, z-score ${inc.zScore}σ)`, 9);
  write(inc.whyAbnormal, 9);
  y += 3;

  write(`2. Root Cause Diagnosis (Confidence: ${inc.confidence}/100)`, 11, true);
  write(inc.confidence < 60 ? 'Insufficient evidence for a definitive root cause.' : inc.rootCause.title, 10, true);
  write(inc.rootCause.explanation, 9);
  write(`Trigger: ${inc.rootCause.trigger}`, 9);
  write(`Affected Components: ${inc.rootCause.affected}`, 9);
  y += 3;

  write('3. Investigation Timeline (Read-Only)', 11, true);
  inc.steps.forEach((s) => {
    write(`+${s.offsetSec}s  ${s.title} [${s.source} · ${s.latencyMs}ms]: ${s.summary}`, 9);
  });
  y += 3;

  write('4. Supporting Evidence', 11, true);
  inc.evidence.forEach((e) => {
    write(`${e.id} | ${e.source} | ${e.timestamp} — ${e.headline}`, 9, true);
    write(`Why: ${e.rationale}`, 8.5, false, [71, 85, 105]);
  });
  y += 3;

  write('5. Alternative Hypotheses', 11, true);
  inc.alternatives.forEach((a) => {
    write(`${a.cause} (${a.confidence}%) — Supporting: ${a.supporting}; Contradicting: ${a.contradicting}`, 8.5);
  });
  y += 3;

  write('6. Remaining Uncertainties & Next Checks', 11, true);
  write(`Unavailable: ${inc.unavailableSource}`, 9);
  inc.nextChecks.forEach((c) => write(`• ${c}`, 9));
  y += 5;

  write('Generated by SignalIQ Read-Only Agentic Console. 0 write operations were performed against investigated systems.', 8, false, [100, 116, 139]);

  doc.save(`${inc.id}-diagnosis-report.pdf`);
}
