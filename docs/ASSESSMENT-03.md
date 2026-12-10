# Assessment 03 - AI Data Architecture

## Implemented architecture

- PostgreSQL 16 as the relational database.
- Prisma ORM 6 as the database access layer.
- Version-controlled Prisma migrations.
- Workspace-scoped relational records.
- Repository layer for platform data operations.
- PostgreSQL-backed API persistence for agents, workflows, tools,
  knowledge document metadata, and executions.
- Foreign keys and cascade relationships.
- JSON persistence for workflow steps and execution traces.
- Document chunk model with Float[] embedding storage.
- Database-backed integration tests.

## Tenant isolation

Every tenant-owned API query is scoped using the workspace ID resolved
from the x-workspace-id request header.

The workspace middleware creates the workspace record if it does not
exist. Agent updates and deletes use both the resource ID and workspace
ID in their database filters.

IMPORTANT: x-workspace-id is a development/demo tenant selector, not
authentication. Production deployment must derive workspace membership
from an authenticated identity and authorization layer.

## Database configuration

The root .env file provides DATABASE_URL. Keep credentials private.
The local Docker Compose PostgreSQL service uses host port 55433.

Do not commit .env files or database credentials.

## Migrations

Generate a development migration:

    npm run db:migrate -w @agentsphere/api -- --name migration_name

Apply committed migrations in deployment:

    npm run db:deploy -w @agentsphere/api

Check migration state:

    npm run db:status -w @agentsphere/api

Regenerate Prisma Client:

    npm run db:generate -w @agentsphere/api

Seed the demo workspace:

    npm run db:seed -w @agentsphere/api

## Backup

Create a logical PostgreSQL backup from PowerShell:

    docker exec agentsphere-postgres pg_dump -U agentsphere -d agentsphere -Fc -f /tmp/agentsphere.dump
    docker cp agentsphere-postgres:/tmp/agentsphere.dump .\agentsphere-backup.dump

The backup contains application data. Store it securely and do not
commit it to Git.

## Restore

Restore into a prepared database:

    docker cp .\agentsphere-backup.dump agentsphere-postgres:/tmp/agentsphere-backup.dump
    docker exec agentsphere-postgres pg_restore -U agentsphere -d agentsphere --clean --if-exists /tmp/agentsphere-backup.dump

Restore should be tested against a separate disposable database before
using it in production.

## Current limitations

- The workspace header is not a substitute for authentication.
- Agent execution is mock inference; no real LLM provider is invoked.
- Knowledge files remain on local disk; only metadata is stored in PostgreSQL.
- Document parsing, chunk generation, and embedding generation are not yet implemented.
- Float[] embedding storage exists in the relational model, but pgvector is not enabled or verified.
- Qdrant is a separate running vector service; this assessment does not claim a verified vector search pipeline.
- PostgreSQL backup commands are documented but a restore drill is still required.
- No production database deployment or managed backup policy is claimed.
