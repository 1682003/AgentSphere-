# Assessment 15 — Incident Drill RCA

These are controlled simulations, not claims of real production incidents.

| Scenario | Failure simulation | Expected recovery |
|---|---|---|
| Database latency | Delayed database operation | Bounded timeout |
| Redis outage | Cache read failure | Database fallback |
| Duplicate jobs | Concurrent identical job IDs | Single execution |
| Email failure | Provider rejection | Failed state and retry |
| Stale task updates | Old version submitted | HTTP 409 conflict |
| Cross-tenant access | Foreign tenant identifier | HTTP 404 response |

## Database latency

Root cause: database operation exceeds timeout.

Mitigation: bounded timeout and controlled failure.

Prevention: query monitoring, indexes and connection pool limits.

## Redis outage

Root cause: cache dependency unavailable.

Mitigation: read from authoritative database.

Prevention: health monitoring and queue reconciliation.

## Duplicate jobs

Root cause: repeated delivery with identical job identifier.

Mitigation: idempotency checks.

Prevention: durable database uniqueness and idempotent consumers.

## Email provider failure

Root cause: provider rejects or times out.

Mitigation: preserve notification state and retry.

Prevention: transactional outbox and provider idempotency.

## Stale task updates

Root cause: concurrent updates use an outdated version.

Mitigation: reject stale writes.

Prevention: database optimistic locking and transaction-based activity history.

## Cross-tenant access

Root cause: caller requests a resource outside its tenant.

Mitigation: deny access.

Prevention: tenant-scoped database queries and authorization checks.

## Evidence limitations

The automated tests exercise isolated reference implementations.

They do not prove every existing API route or worker uses these implementations. Durable database and queue integration must be verified separately.
