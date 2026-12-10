# Assessment 05 – Python Document Pipeline

## Implemented

- File extension allowlist and input validation.
- UTF-8 text extraction for TXT and Markdown.
- CSV row extraction.
- JSON parsing and normalized extraction.
- HTML extraction with script/style exclusion.
- Configurable overlapping text chunks.
- Document metadata and SHA-256 fingerprints.
- Embedding provider interface.
- Deterministic local feature-hashing provider for development/tests.
- Tenant-scoped manifest keys.
- Repeatable ingestion and forced re-indexing.
- FastAPI health and ingestion endpoints.
- Internal service-token authentication.
- Automated unit and API tests.
- Sample documents and benchmark script.

## Verification

Test results and benchmark measurements are recorded in:

docs/evidence/assessment-05-verification.txt

## Known limitations

- PDF and DOCX extraction are not implemented.
- No production semantic embedding provider is configured.
- Local JSON manifest is not PostgreSQL persistence.
- Core API-to-pipeline production integration is not verified.
- Tenant authorization depends on the trusted core API caller.
- No distributed job queue is implemented in this batch.

These limitations must remain visible in the submission.
