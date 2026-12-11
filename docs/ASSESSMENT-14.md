# AgentSphere Production Deployment

## Architecture

The production Compose overlay adds an Nginx reverse proxy.

Public traffic:
- HTTP port 80 redirects to HTTPS.
- HTTPS port 443 terminates TLS.
- `/api/v1/` is routed to the Express API.
- Other requests are routed to the Next.js web application.

PostgreSQL, Redis, Qdrant, inference, API, worker, and web ports are not published by the production overlay.

## Requirements

- Docker Engine and Docker Compose
- A server with ports 80 and 443 available
- A DNS A/AAAA record pointing the domain to the server
- A valid TLS certificate and private key
- A privately configured `.env.production`

## Configure

Copy `.env.production.example` to `.env.production`.

Configure:
- PostgreSQL password
- Separate JWT secrets
- Internal model gateway token
- Real domain name
- HTTPS website origin
- HTTPS API URL
- Provider credentials if a real inference provider is enabled

Use long, unique random secrets. The PostgreSQL password must be hexadecimal to avoid URL encoding problems in the current connection-string configuration.

Never commit `.env.production` or TLS private keys.

## TLS files

Place the certificate chain at:

`infra/nginx/certs/fullchain.pem`

Place its matching private key at:

`infra/nginx/certs/privkey.pem`

The certificate must be valid for DOMAIN_NAME.

Do not use a self-signed certificate as evidence of publicly trusted HTTPS.

## Validate configuration

Run:

`powershell -ExecutionPolicy Bypass -File .\infra\scripts\validate-production-env.ps1`

Then validate Compose:

`docker compose --env-file .env.production -f docker-compose.yml -f docker-compose.production.yml config --quiet`

## Deploy

Only after DNS, firewall, secrets, and TLS files are correctly configured:

`docker compose --env-file .env.production -f docker-compose.yml -f docker-compose.production.yml up -d --build`

Check services:

`docker compose --env-file .env.production -f docker-compose.yml -f docker-compose.production.yml ps`

Check logs:

`docker compose --env-file .env.production -f docker-compose.yml -f docker-compose.production.yml logs --tail 100 nginx api web`

## Backups

Create a PostgreSQL backup:

`powershell -ExecutionPolicy Bypass -File .\infra\scripts\backup-database.ps1`

Verify a backup by restoring it into a separate test database:

`powershell -ExecutionPolicy Bypass -File .\infra\scripts\verify-backup-restore.ps1 -BackupFile .\backups\YOUR_BACKUP.dump`

Do not restore test backups into the active production database.

Backups should be copied to secure off-server storage and periodically tested.

## Security notes

- Only Nginx should publish public application ports.
- Restrict server firewall access to required ports.
- Keep Docker daemon access restricted.
- Protect `.env.production` and TLS private keys.
- Rotate secrets through a controlled deployment.
- Configure external monitoring and alerting.
- Configure off-server backups.
- Review logs for sensitive information before sharing them.

## Deployment status

This directory contains production deployment configuration and operational scripts.

A successful local Compose validation is not proof of a public production deployment. Record the real domain, HTTPS verification, backup restore evidence, monitoring evidence, and deployment logs only after those checks have actually been completed.

## Verification Record — 11 December 2026

### Verified locally

| Check | Result |
|---|---|
| Production Compose configuration syntax | Passed |
| PostgreSQL backup creation | Passed |
| Backup SHA256 checksum | Passed |
| PostgreSQL archive validation | Passed |
| Isolated PostgreSQL restore | Passed |
| Source public table count | 16 |
| Restored public table count | 16 |
| Source and restored table names | Matched |
| Docker API health | Passed |
| Docker API database connectivity | Passed |
| Frontend HTTP response | 200 |
| Development Swagger UI | HTTP 200 |
| Development OpenAPI document | OpenAPI 3.1.0 |
| Docker Swagger UI | Passed — HTTP 200 |
| Docker OpenAPI endpoint | Passed — OpenAPI 3.1.0 |

### Production deployment limitations

The local Docker environment is a production-like deployment environment, not proof of a public production deployment.

The following still require real infrastructure:

- A registered domain and DNS configuration.
- Valid TLS certificate and private key.
- Production secrets stored outside source control.
- A configured production model provider and credentials.
- External backup storage and a documented retention policy.
- External monitoring and alerting.
- A public deployment URL and HTTPS verification.

### Backup and restore evidence

A PostgreSQL custom-format backup was created under `backups/`.
Its SHA256 checksum was verified.
The archive was restored into an isolated database without modifying the original database.
All 16 public tables were present in both source and restored databases.



## Operational procedures

### Local health verification

Run:

`powershell -ExecutionPolicy Bypass -File .\infra\scripts\health-check.ps1`

This checks the local API health endpoint, OpenAPI endpoint, Swagger UI, frontend, and application container states.

This script is a local verification tool. It does not replace external uptime monitoring, alerting, or production observability.

### Production pre-deployment checklist

Before deploying:

1. Confirm DNS resolves to the intended server.
2. Confirm inbound TCP ports 80 and 443 are permitted.
3. Configure unique production secrets in `.env.production`.
4. Configure a real inference provider and valid API credentials.
5. Run the production environment validator.
6. Verify the TLS certificate matches DOMAIN_NAME.
7. Verify the certificate chain and private key are readable by Nginx.
8. Validate the merged Docker Compose configuration.
9. Create and verify a database backup.
10. Deploy and verify all service health checks.
11. Verify public HTTPS, API health, authentication, and critical application workflows.
12. Verify off-server backup storage and monitoring.

### Rollback procedure

1. Identify the last known-good application revision and image versions.
2. Preserve deployment logs and the current database backup.
3. Restore the previous application revision or previously published immutable images.
4. Rebuild or redeploy the previous application version using the production Compose configuration.
5. Verify API, frontend, database connectivity, authentication, and critical workflows.
6. Do not reverse database migrations unless a tested rollback migration exists.
7. If data recovery is required, use the separately verified restore procedure and an approved recovery plan.

Do not use `docker compose down -v` as a rollback procedure. It can destroy persistent data.

### Backup operations

The backup script creates a PostgreSQL custom-format archive and checksum. The restore verification script tests recovery in an isolated database.

Production operations must additionally copy backups to secure off-server storage, define retention, restrict access, and schedule periodic restore drills.

### Scope and limitations

The local deployment configuration and verification scripts are implemented. Public cloud deployment, real DNS, trusted TLS, external monitoring, off-server backup storage, and live production inference remain infrastructure-dependent acceptance items.

