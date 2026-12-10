# AgentSphere

Multi-Tenant AI Agent, Knowledge & Workflow Automation Platform.

## Architecture

- `apps/web`: Next.js App Router frontend.
- `apps/api`: Express REST API and primary business logic.
- `services/inference`: FastAPI inference and document-processing service.
- `packages/shared`: Shared contracts and types.
- PostgreSQL: System of record.
- Redis: Cache and asynchronous job infrastructure.
- Qdrant: Vector database.

## Local development

1. Copy `.env.example` to `.env` and change local secrets.
2. Start infrastructure: `docker compose up -d`.
3. Install JavaScript dependencies: `npm install`.
4. Start API and frontend: `npm run dev`.
5. Start Python service separately using the commands in `services/inference/README.md`.

## Local URLs

- Frontend: http://localhost:3300
- API: http://localhost:4401
- API health: http://localhost:4401/api/v1/health
- FastAPI: http://localhost:8011/docs
- Qdrant: http://localhost:6333/dashboard

Only synthetic data and sandbox integrations should be used.
