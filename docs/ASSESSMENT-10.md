# Assessment 10 — Git and Prompt Version Governance

## Implemented capabilities

1. Workspace-scoped prompt version registry.
2. SHA-256 integrity digest for prompt content.
3. Append-only prompt version creation through the application API.
4. Prompt approval records with author self-approval prevention.
5. Workspace-scoped tool-schema version registry.
6. Basic JSON object-schema validation.
7. Release manifests linked to full Git commit SHAs.
8. Release manifest integrity hashes.
9. Release creation blocked when a latest prompt version has no approval.
10. Authenticated API routes with owner/admin write permissions.
11. Automated integrity tests.
12. GitHub Actions quality workflow and pull-request template.

## API endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| GET | /api/v1/governance/prompts | List prompt versions |
| POST | /api/v1/governance/prompts/:key/versions | Create prompt version |
| POST | /api/v1/governance/prompts/:key/versions/:version/approval | Approve or reject |
| GET | /api/v1/governance/tool-schemas | List tool schemas |
| POST | /api/v1/governance/tool-schemas | Create tool-schema version |
| GET | /api/v1/governance/releases | List release manifests |
| POST | /api/v1/governance/releases | Create release manifest |

## Security controls

- Workspace ID is obtained from authenticated request context.
- Write operations require owner or admin role.
- Prompt authors cannot approve their own prompt versions.
- Prompt and tool-schema records are scoped by workspace.
- Full Git commit SHA is required for release creation.
- SHA-256 hashes are calculated server-side.
- Internal database error details are not returned to API clients.

## Important limitations

- Application APIs create new versions but do not expose update/delete operations. This is application-level immutability, not database-enforced immutability.
- Version creation uses a read-then-insert sequence. Concurrent requests may conflict on the unique database constraint; a conflicting request must be retried.
- Tool schemas are stored and versioned but are not yet dynamically enforced by the orchestration runtime.
- Release manifests capture the latest prompt and tool-schema versions at creation time. They do not automatically deploy those versions.
- Approval currently requires at least one approval record. It does not implement multi-reviewer quorum.
- GitHub Actions files do not activate repository branch protection by themselves.
- Actual branch protection requires a GitHub remote and repository settings configuration.

## Verification required

- Prisma schema validation
- Database migration status
- API and root TypeScript checks
- Governance tests
- Full project tests
- Production build
- Git whitespace validation
- Git working-tree and commit verification
