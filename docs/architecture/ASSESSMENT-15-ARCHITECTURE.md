# Assessment 15 — System Architecture

## Architecture diagram

    USERS / TENANTS
          |
          v
    NEXT.JS WEB APPLICATION
          |
          v
    EXPRESS API
          |
          +----------> AUTHENTICATION / RBAC
          |                       |
          |                       v
          |                  POSTGRESQL
          |
          +----------> REDIS
          |              |
          |              v
          |           WORKER
          |              |
          |              +-------> POSTGRESQL
          |              |
          |              +-------> EXTERNAL PROVIDERS
          |
          +----------> FASTAPI MODEL GATEWAY
                         |
                         +-------> QDRANT
                         |
                         +-------> MODEL PROVIDERS

## Component responsibilities

| Component | Responsibility |
|---|---|
| Next.js | Frontend |
| Express API | Business logic and authorization |
| PostgreSQL | Authoritative relational data |
| Redis | Cache and job coordination |
| Worker | Background processing |
| FastAPI | Model gateway |
| Qdrant | Vector retrieval |
| External providers | Third-party services |

## Data flow

1. User submits a request through the frontend.
2. API authenticates the user.
3. Authorization verifies tenant membership.
4. API reads or writes PostgreSQL.
5. Background work is submitted to Redis.
6. Worker processes the job.
7. Worker communicates with PostgreSQL or external providers.
8. Results are persisted and returned through the API.

## Failure boundaries

- PostgreSQL failure: fail dependent writes safely.
- Redis failure: do not treat cache as authoritative.
- Duplicate jobs: enforce durable idempotency.
- Provider failure: bounded retries and recovery.
- Concurrent writes: optimistic concurrency.
- Tenant access: server-side ownership checks.
