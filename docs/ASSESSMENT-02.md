# Assessment 02 - AI Platform Backend

## Objective

Establish a stronger backend foundation for AgentSphere with request
tracing, structured input validation, API rate limiting, consistent
error responses, and automated tests.

## Implemented

### Request context
- Generates request IDs for incoming requests.
- Validates incoming request IDs before accepting them.
- Propagates valid request IDs.
- Returns the request ID through the `x-request-id` response header.
- Includes request IDs in validation error responses.

### Input validation
- Zod schemas for agent creation and updates.
- Zod schemas for workflow creation.
- Zod schemas for tool creation.
- Zod schemas for execution requests.
- Field-level validation error details.
- Rejects invalid values and out-of-range input.

### Rate limiting
- Maximum 120 requests per IP.
- 60-second rate-limit window.
- Health endpoint excluded.
- Returns rate-limit response headers.
- Returns HTTP 429 when the configured limit is exceeded.
- In-memory implementation for a single API instance.

### Automated tests
- Request ID generation.
- Valid and invalid request ID handling.
- Invalid agent input.
- Maximum instruction-length boundary.
- Invalid agent status.
- Workflow step-count boundary.
- Invalid execution agent ID.
- Rate-limit response headers.
- Existing Assessment 01 API regression tests.

## Verification

The final verification must pass:

- `npm run typecheck`
- `npm test`
- `npm run build`
- `git diff --check`

The API test suite currently contains 20 tests across 2 test files.

Vitest file parallelism is disabled because the current JSON file store is
shared between test files and concurrent writes can cause Windows file
rename collisions.

## Limitations

- Workspace header is a demonstration scope, not real user authentication.
- JSON file persistence remains temporary.
- Rate limiting is in-memory and not distributed across API instances.
- Execution still uses mock inference.
- No production deployment is claimed.

Authentication, persistent database infrastructure, distributed rate
limiting, and real model inference remain separate implementation work.

Assessment 02 is considered complete only after successful verification
and a committed implementation.
