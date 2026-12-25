import { Incident, RemediationPackage } from '../types';

export function getRemediationPackageForIncident(inc: Incident): RemediationPackage {
  if (inc.remediation_package) {
    return inc.remediation_package;
  }

  const affected = inc.rootCause.affected
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const evidenceRefs = inc.evidence.map((e) => e.id);

  if (inc.rootNode === 'db') {
    return {
      status: 'AWAITING_HUMAN_APPROVAL',
      actions_applied: false,
      approval_gate: {
        required: true,
        stopped_at_gate: true,
        reason: 'No changes may be applied automatically; human approval required.'
      },
      confidence_note: 'Diagnosis backed by correlated read-only evidence; awaiting human approval before any change.',
      evidence_refs: evidenceRefs,
      recommended_actions: [
        'Inspect pg_stat_activity for long-running idle_in_transaction sessions owned by batch-export-daily and terminate/throttle them cleanly.',
        'Review and cap batch-export-daily connection pool limits (e.g., max_pool_size=15) or route analytical exports to a read replica.',
        'Add a HikariCP/application connection acquisition timeout guard (e.g., connectionTimeout=3000ms) and pool saturation alert.'
      ],
      risks: [
        {
          severity: 'medium',
          description: 'Terminating active batch-export-daily transactions may abort an in-progress daily export job.',
          mitigation: 'Confirm job idempotency and re-schedule batch-export-daily after pool headroom recovers.'
        },
        {
          severity: 'low',
          description: 'Lowering batch-export pool ceiling may slightly increase batch job runtime.',
          mitigation: 'Run analytical exports during off-peak hours or against a dedicated read replica.'
        }
      ],
      impact: {
        expected_recovery: 'Order Processing p95 latency returns to ~210 ms and 5xx rate drops below 0.5% within 1–2 minutes.',
        affected_services: affected,
        estimated_downtime: '0s (online pool relief; no service restart required)',
        blast_radius: 'Database connection pool and downstream Order Processing / API Gateway routes.'
      },
      validation_steps: [
        'Verify orders_p95_latency_ms returns below 300 ms for 5 consecutive minutes.',
        'Confirm pg_stat_activity active connections remain < 70/100 and waiting_requests == 0.',
        'Confirm gateway_error_rate_pct drops below 0.5% with zero pool-timeout errors in logs.'
      ],
      rollback_plan: {
        trigger_conditions: [
          'Gateway 5xx error rate exceeds 2% for > 2 minutes after pool throttling.',
          'Batch export SLA breach requires temporary priority restoration.'
        ],
        steps: [
          'Restore previous batch-export-daily pool configuration if order traffic is unaffected.',
          'Re-enable default connection limits and monitor pg_stat_activity in read-only mode.'
        ],
        estimated_rollback_time: '< 2 minutes'
      }
    };
  }

  if (inc.rootNode === 'payments' || inc.rootNode === 'ext') {
    return {
      status: 'AWAITING_HUMAN_APPROVAL',
      actions_applied: false,
      approval_gate: {
        required: true,
        stopped_at_gate: true,
        reason: 'No changes may be applied automatically; human approval required.'
      },
      confidence_note: 'Diagnosis backed by correlated read-only evidence; awaiting human approval before any change.',
      evidence_refs: evidenceRefs,
      recommended_actions: [
        'Enable or tighten the Payment Service circuit breaker and per-request timeout on POST /v2/charge.',
        'Route eligible checkout requests to secondary/fallback payment processor or degrade gracefully with retry-after.',
        'Escalate incident evidence to external payment vendor with correlated timeout timestamps.'
      ],
      risks: [
        {
          severity: 'medium',
          description: 'Aggressive circuit-breaker thresholds may fail-fast some legitimate slow payment requests.',
          mitigation: 'Use a sliding-window error threshold (e.g., 50% over 20 calls) with half-open probing.'
        },
        {
          severity: 'low',
          description: 'Failing over to a secondary vendor may alter settlement batching.',
          mitigation: 'Notify finance ops and reconcile settlement IDs post-incident.'
        }
      ],
      impact: {
        expected_recovery: 'API Gateway worker threads free up immediately; non-payment routes recover within 60 seconds.',
        affected_services: affected,
        estimated_downtime: '0s for core browsing; checkout retries may see brief fast-fail responses.',
        blast_radius: 'Payment Service, API Gateway checkout workers, and Frontend checkout flow.'
      },
      validation_steps: [
        'Verify payment_vendor_span_ms stabilizes below 250 ms or circuit breaker trips cleanly.',
        'Confirm orders_p95_latency_ms and API Gateway worker utilization return to baseline.',
        'Confirm gateway_error_rate_pct drops below 0.5%.'
      ],
      rollback_plan: {
        trigger_conditions: [
          'False-positive circuit breaker opens while vendor p95 is < 400 ms.',
          'Fallback processor returns higher decline rates than primary.'
        ],
        steps: [
          'Revert circuit-breaker timeout/threshold config to prior baseline values.',
          'Shift traffic weight back to primary payment endpoint and monitor checkout success rate.'
        ],
        estimated_rollback_time: '< 3 minutes'
      }
    };
  }

  if (inc.rootNode === 'auth') {
    return {
      status: 'AWAITING_HUMAN_APPROVAL',
      actions_applied: false,
      approval_gate: {
        required: true,
        stopped_at_gate: true,
        reason: 'No changes may be applied automatically; human approval required.'
      },
      confidence_note: 'Diagnosis backed by correlated read-only evidence; awaiting human approval before any change.',
      evidence_refs: evidenceRefs,
      recommended_actions: [
        'Apply targeted rate-limiting or temporary WAF challenge rules on the concentrated source CIDR blocks hitting /login.',
        'Verify Authentication Service horizontal pod autoscaling headroom without altering password hash cost.',
        'Audit recent /login traffic against threat-intelligence blocklists before permanent IP blocks.'
      ],
      risks: [
        {
          severity: 'medium',
          description: 'Blocking or rate-limiting entire CIDR ranges may affect legitimate users behind shared NAT/VPNs.',
          mitigation: 'Prefer per-IP/fingerprint challenge (CAPTCHA/step-up) before hard CIDR blocks.'
        },
        {
          severity: 'low',
          description: 'Scaling auth replicas increases compute cost temporarily.',
          mitigation: 'Set autoscaler cooldown to scale back down once login rate normalizes.'
        }
      ],
      impact: {
        expected_recovery: 'Auth Service CPU drops from >90% to ~35–45% within 1–3 minutes of edge rate-limiting.',
        affected_services: affected,
        estimated_downtime: '0s for legitimate authenticated sessions.',
        blast_radius: 'Authentication Service and API Gateway /login route.'
      },
      validation_steps: [
        'Confirm auth_cpu_pct remains below 60% for 5 consecutive minutes.',
        'Confirm LOGIN_FAILED burst rate in auth-svc logs drops back to baseline.',
        'Verify legitimate /login p95 latency returns below 250 ms.'
      ],
      rollback_plan: {
        trigger_conditions: [
          'Legitimate login success rate drops > 5% after WAF/rate-limit rule deployment.',
          'Customer support reports false-positive blocks from corporate VPNs.'
        ],
        steps: [
          'Disable or relax the newly added /login rate-limit rule at the edge gateway.',
          'Keep additional Auth Service replicas warm until traffic subsides.'
        ],
        estimated_rollback_time: '< 1 minute'
      }
    };
  }

  if (inc.rootNode === 'queue' || inc.confidence < 60) {
    return {
      status: 'AWAITING_HUMAN_APPROVAL',
      actions_applied: false,
      approval_gate: {
        required: true,
        stopped_at_gate: true,
        reason: 'No changes may be applied automatically; human approval required.'
      },
      confidence_note:
        'Low diagnostic confidence (<60%): only non-invasive observability steps are recommended until missing telemetry is restored.',
      evidence_refs: evidenceRefs,
      recommended_actions: [
        'Restore read-only connectivity to pg_exporter on the consumer shard before applying any infrastructure changes.',
        'Temporarily enable DEBUG-level logging on consumer-worker (read-only observability) to pinpoint slow consumer step.',
        'Do NOT restart or purge the Message Queue until database lock/write health is verified.'
      ],
      risks: [
        {
          severity: 'high',
          description: 'Applying blind restarts or scaling consumers while root cause is unconfirmed (<60% confidence) could amplify DB lock contention.',
          mitigation: 'Gather missing pg_exporter and DEBUG log telemetry first; require human review before any write action.'
        },
        {
          severity: 'low',
          description: 'Enabling DEBUG logs briefly increases log volume.',
          mitigation: 'Auto-revert consumer log level to INFO after a 15-minute diagnostic window.'
        }
      ],
      impact: {
        expected_recovery: 'Diagnostic visibility restored within 2–5 minutes so a targeted fix can be safely approved.',
        affected_services: affected,
        estimated_downtime: '0s (observability-only actions first).',
        blast_radius: 'Message Queue consumers and downstream Order Processing persistence.'
      },
      validation_steps: [
        'Confirm pg_exporter health check returns HTTP 200 and pg_stat_activity metrics populate.',
        'Verify queue_depth_msgs begins draining steadily (consume_rps > publish_rps).',
        'Confirm consumer-worker error rate remains 0% during diagnostic window.'
      ],
      rollback_plan: {
        trigger_conditions: ['DEBUG logging causes > 80% disk/log-agent CPU overhead.'],
        steps: [
          'Revert consumer-worker log level back to INFO.',
          'Escalate to database on-call if pg_exporter remains unreachable.'
        ],
        estimated_rollback_time: '< 1 minute'
      }
    };
  }

  return {
    status: 'AWAITING_HUMAN_APPROVAL',
    actions_applied: false,
    approval_gate: {
      required: true,
      stopped_at_gate: true,
      reason: 'No changes may be applied automatically; human approval required.'
    },
    confidence_note: 'Diagnosis backed by correlated read-only evidence; awaiting human approval before any change.',
    evidence_refs: evidenceRefs,
    recommended_actions: [
      `Collect distributed trace spans and extended application logs for ${inc.service} before mutating configuration.`,
      'Verify recent deployment/config diffs in read-only CI/CD history.',
      'Prepare targeted mitigation only after human engineer confirms root cause.'
    ],
    risks: [
      {
        severity: 'medium',
        description: 'Acting on a statistical anomaly without full trace correlation may misdirect remediation.',
        mitigation: 'Require human engineer verification of trace spans prior to execution.'
      }
    ],
    impact: {
      expected_recovery: 'Safe diagnostic confirmation prior to targeted remediation.',
      affected_services: affected.length ? affected : [inc.service],
      estimated_downtime: '0s',
      blast_radius: affected.join(', ') || inc.service
    },
    validation_steps: [
      `Confirm ${inc.metric} returns within mean + 2σ of baseline (${inc.baseline}).`,
      'Confirm gateway error rate remains < 0.5%.'
    ],
    rollback_plan: {
      trigger_conditions: ['Metric deviation worsens or error rate exceeds 1%.'],
      steps: ['Revert any manual configuration change and escalate to service owner.'],
      estimated_rollback_time: '< 5 minutes'
    }
  };
}
