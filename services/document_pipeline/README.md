# AgentSphere Python Document Pipeline

Assessment 05 – Python Document Pipeline

## Purpose

A separate Python processing package/service for document validation,
text extraction, chunking, metadata generation, embedding-provider
integration, ingestion status and repeatable re-indexing.

## Supported formats

- TXT
- Markdown
- CSV
- JSON
- HTML

PDF and DOCX extraction are not implemented in this version.

## Architecture

- document_pipeline/extractors.py: validation and text extraction.
- document_pipeline/chunking.py: overlapping text chunks.
- document_pipeline/embeddings.py: embedding provider interface.
- document_pipeline/pipeline.py: orchestration and re-indexing.
- document_pipeline/repository.py: local JSON checkpoint.
- document_pipeline/api.py: FastAPI endpoints.

## Prerequisites

Use the existing Python virtual environment:

services/inference/.venv

## Run tests

From repository root, execute:

$PY = ".\services\inference\.venv\Scripts\python.exe"
$env:PYTHONPATH = (Resolve-Path ".\services\document_pipeline").Path
& $PY -m pytest .\services\document_pipeline\tests -v

## Run the service

Configure the internal service token:

$env:PYTHONPATH = (Resolve-Path ".\services\document_pipeline").Path
$env:DOCUMENT_PIPELINE_SERVICE_TOKEN = "replace-with-a-long-random-secret"
$env:DOCUMENT_PIPELINE_MANIFEST = "E:\AgentSphere\services\document_pipeline\storage\manifest.json"

Start the service on port 8002:

& ".\services\inference\.venv\Scripts\python.exe" -m uvicorn document_pipeline.api:app --host 127.0.0.1 --port 8010

## Endpoints

GET /health

POST /v1/documents/ingest

The ingestion endpoint accepts multipart fields:

- tenant_id
- document_id
- file
- force_reindex

Required header:

X-Internal-Service-Token

## Benchmark

Run:

$PY = ".\services\inference\.venv\Scripts\python.exe"
& $PY .\services\document_pipeline\benchmarks\benchmark_pipeline.py

## Re-indexing

Unchanged documents are skipped when their content hash and pipeline
version match the stored manifest.

Set force_reindex=True to regenerate chunks and embeddings.

## Important limitations

- PDF and DOCX extraction are not implemented.
- HashEmbeddingProvider is deterministic feature hashing, not a semantic AI embedding model.
- The JSON manifest is a local checkpoint, not PostgreSQL persistence.
- Core API integration is not yet verified.
- The API relies on a trusted caller to supply an authorized tenant ID.
- No distributed job queue is implemented here.

Do not represent these limitations as completed production integrations.

