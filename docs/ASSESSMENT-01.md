# AgentSphere — Assessment 01: AI SaaS Frontend

## Objective
Deliver a functional AI SaaS interface connected to the AgentSphere API.

## Implemented modules
- Dashboard with API-backed records and usage information.
- AI agent listing and agent creation/management.
- Workflow creation using structured steps.
- Knowledge document upload and listing.
- Tool registry and tool creation.
- Agent execution interface with output and execution trace.
- Workspace-aware API requests.
- Loading, success and error feedback.

## Architecture
- Frontend: Next.js App Router, React, TypeScript.
- Backend: Node.js, Express, TypeScript.
- API prefix: /api/v1
- Frontend API URL: NEXT_PUBLIC_API_URL.
- Workspace context: x-workspace-id.
- Current persistence: JSON file store.
- Knowledge uploads: local filesystem storage.

## API routes
- GET /health
- GET /dashboard
- GET /agents
- POST /agents
- PATCH /agents/:id
- DELETE /agents/:id
- GET /workflows
- POST /workflows
- GET /tools
- POST /tools
- GET /knowledge
- POST /knowledge/upload
- GET /knowledge/:id/download
- GET /executions
- POST /executions

## Verification
- TypeScript checks: passed.
- API automated tests: 10 passed.
- Production build: passed.
- Local API smoke tests: recorded in evidence/api-smoke-test.json.
- Manual browser verification: records reported loading by project operator.

## Known limitations — not production claims
- Workspace header is demo workspace scoping, not user authentication.
- The current agent execution response is mocked; no real LLM inference is claimed.
- Knowledge files are stored, but document parsing, chunking and vector indexing are not implemented.
- JSON persistence is not a production database.
- Local file storage is not object storage.
- Production deployment and live URL have not been verified.

## Run locally
1. Configure apps/api/.env and apps/web/.env.local.
2. Install dependencies from repository root using npm install.
3. Start API using npm run dev:api.
4. Start frontend using npm run dev:web.
5. Open http://localhost:13300.

## Assessment status
Implementation and local build verification are complete.
Final acceptance remains subject to successful integration smoke tests, review of evidence, and repository commit.