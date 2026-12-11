# Assessment 15 — Incident Response Runbook

## Severity levels

| Severity | Description |
|---|---|
| SEV-1 | Data exposure, data loss or tenant isolation breach |
| SEV-2 | Core API or database unavailable |
| SEV-3 | Background processing degraded |
| SEV-4 | Non-critical functionality degraded |

## Standard incident procedure

1. Acknowledge the incident.
2. Record UTC start time.
3. Identify affected services and tenants.
4. Preserve logs, request IDs and job IDs.
5. Contain unsafe operations.
6. Apply the smallest safe mitigation.
7. Verify recovery.
8. Document root cause.
9. Add regression tests.

## Drill 1 — Database latency

Symptoms:
- Slow API requests.
- Database timeouts.
- Connection pool pressure.

Response:
- Inspect PostgreSQL health.
- Inspect slow queries and connection counts.
- Apply bounded timeouts.
- Avoid unlimited retries.
- Verify representative reads and writes.

## Drill 2 — Redis outage

Symptoms:
- Cache failures.
- Queue processing delays.

Response:
- Check Redis connectivity.
- Preserve pending job identifiers.
- Do not silently acknowledge failed enqueue operations.
- Recover Redis.
- Reconcile pending jobs.

## Drill 3 — Duplicate jobs

Symptoms:
- Repeated workflow actions.
- Duplicate notifications.

Response:
- Identify job IDs and idempotency keys.
- Stop unsafe duplicate processing.
- Deduplicate using durable identifiers.
- Verify business state.

## Drill 4 — External email failure

Symptoms:
- Provider timeouts.
- Rate limits.
- Rejected deliveries.

Response:
- Preserve notification intent.
- Record failed delivery.
- Retry with bounded backoff.
- Use stable provider idempotency keys where supported.

## Drill 5 — Stale task updates

Symptoms:
- Concurrent users overwrite changes.

Response:
- Compare expected version with current version.
- Reject stale updates with HTTP 409.
- Preserve activity history.
- Require reload and reconciliation.

## Drill 6 — Cross-tenant access

Symptoms:
- User attempts to access another tenant's resource.

Response:
- Deny access server-side.
- Avoid revealing whether the resource exists.
- Record a sanitized security audit event.
- Investigate possible unauthorized access.

## Incident closure template

- Incident ID:
- Severity:
- Start/end time UTC:
- Affected services:
- Affected tenants:
- Customer impact:
- Detection:
- Root cause:
- Containment:
- Recovery:
- Data integrity verification:
- Regression test:
- Preventive action:
- Owner:
