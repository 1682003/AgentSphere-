import json

import pytest
from fastapi.testclient import TestClient

from document_pipeline.api import app
from document_pipeline.chunking import chunk_text
from document_pipeline.embeddings import HashEmbeddingProvider
from document_pipeline.models import (
    InvalidDocumentError,
    UnsupportedFileError,
)
from document_pipeline.pipeline import ingest_document


client = TestClient(app)


def test_successful_text_ingestion(tmp_path):
    result = ingest_document(
        tenant_id="tenant_a",
        document_id="doc_1",
        filename="notes.txt",
        content=b"AgentSphere document pipeline test content.",
        manifest_path=tmp_path / "manifest.json",
        chunk_size=100,
        overlap=10,
    )

    assert result.status == "completed"
    assert result.metadata["tenant_id"] == "tenant_a"
    assert result.metadata["chunk_count"] == 1
    assert len(result.chunks[0]["embedding"]) == 384


def test_repeat_ingestion_is_idempotent(tmp_path):
    args = {
        "tenant_id": "tenant_a",
        "document_id": "doc_2",
        "filename": "notes.txt",
        "content": b"Repeatable ingestion test.",
        "manifest_path": tmp_path / "manifest.json",
    }

    first = ingest_document(**args)
    second = ingest_document(**args)

    assert first.status == "completed"
    assert second.status == "skipped"
    assert first.metadata == second.metadata


def test_force_reindex(tmp_path):
    args = {
        "tenant_id": "tenant_a",
        "document_id": "doc_3",
        "filename": "notes.txt",
        "content": b"Reindex this document.",
        "manifest_path": tmp_path / "manifest.json",
    }

    ingest_document(**args)

    result = ingest_document(**args, force_reindex=True)

    assert result.status == "completed"
    assert "re-indexed" in result.message


def test_tenant_manifest_isolation(tmp_path):
    manifest = tmp_path / "manifest.json"

    first = ingest_document(
        tenant_id="tenant_a",
        document_id="same_id",
        filename="notes.txt",
        content=b"Tenant A private information.",
        manifest_path=manifest,
    )

    second = ingest_document(
        tenant_id="tenant_b",
        document_id="same_id",
        filename="notes.txt",
        content=b"Tenant B private information.",
        manifest_path=manifest,
    )

    assert first.metadata["tenant_id"] == "tenant_a"
    assert second.metadata["tenant_id"] == "tenant_b"

    data = json.loads(manifest.read_text(encoding="utf-8"))

    assert "tenant_a:same_id" in data
    assert "tenant_b:same_id" in data


def test_unsupported_extension_rejected(tmp_path):
    with pytest.raises(UnsupportedFileError):
        ingest_document(
            tenant_id="tenant_a",
            document_id="doc_4",
            filename="payload.exe",
            content=b"not allowed",
            manifest_path=tmp_path / "manifest.json",
        )


def test_empty_file_rejected(tmp_path):
    with pytest.raises(InvalidDocumentError):
        ingest_document(
            tenant_id="tenant_a",
            document_id="doc_5",
            filename="empty.txt",
            content=b"",
            manifest_path=tmp_path / "manifest.json",
        )


def test_invalid_utf8_rejected(tmp_path):
    with pytest.raises(InvalidDocumentError):
        ingest_document(
            tenant_id="tenant_a",
            document_id="doc_6",
            filename="invalid.txt",
            content=b"\xff\xfe\xfa",
            manifest_path=tmp_path / "manifest.json",
        )


def test_invalid_json_rejected(tmp_path):
    with pytest.raises(InvalidDocumentError):
        ingest_document(
            tenant_id="tenant_a",
            document_id="doc_7",
            filename="invalid.json",
            content=b'{"invalid": ',
            manifest_path=tmp_path / "manifest.json",
        )


def test_csv_extraction(tmp_path):
    result = ingest_document(
        tenant_id="tenant_a",
        document_id="doc_8",
        filename="data.csv",
        content=b"name,role\nAnuj,Builder\n",
        manifest_path=tmp_path / "manifest.json",
    )

    assert result.status == "completed"
    assert "name=Anuj" in result.chunks[0]["text"]


def test_html_removes_script_content(tmp_path):
    result = ingest_document(
        tenant_id="tenant_a",
        document_id="doc_9",
        filename="page.html",
        content=b"<html><body><h1>Public content</h1><script>secret()</script></body></html>",
        manifest_path=tmp_path / "manifest.json",
    )

    extracted = result.chunks[0]["text"]

    assert "Public content" in extracted
    assert "secret()" not in extracted


def test_chunking_respects_size():
    text = " ".join(["agentsphere"] * 500)

    chunks = chunk_text(text, chunk_size=200, overlap=30)

    assert len(chunks) > 1
    assert all(len(chunk) <= 200 for chunk in chunks)


def test_invalid_chunk_configuration():
    with pytest.raises(InvalidDocumentError):
        chunk_text("some text", chunk_size=100, overlap=100)


def test_hash_embedding_is_deterministic():
    provider = HashEmbeddingProvider(dimensions=32)

    first = provider.embed("AgentSphere document")
    second = provider.embed("AgentSphere document")

    assert first == second
    assert len(first) == 32


def test_tenant_identifier_validation(tmp_path):
    with pytest.raises(InvalidDocumentError):
        ingest_document(
            tenant_id="../other-tenant",
            document_id="doc_10",
            filename="notes.txt",
            content=b"test",
            manifest_path=tmp_path / "manifest.json",
        )


def test_health_endpoint():
    response = client.get("/health")

    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_ingestion_requires_internal_authentication(monkeypatch):
    monkeypatch.setenv("DOCUMENT_PIPELINE_SERVICE_TOKEN", "test-secret")

    response = client.post(
        "/v1/documents/ingest",
        headers={"X-Internal-Service-Token": "wrong-token"},
        data={
            "tenant_id": "tenant_a",
            "document_id": "doc_api",
        },
        files={
            "file": ("notes.txt", b"hello world", "text/plain"),
        },
    )

    assert response.status_code == 401


def test_ingestion_api_success(monkeypatch, tmp_path):
    monkeypatch.setenv("DOCUMENT_PIPELINE_SERVICE_TOKEN", "test-secret")
    monkeypatch.setenv(
        "DOCUMENT_PIPELINE_MANIFEST",
        str(tmp_path / "manifest.json"),
    )

    response = client.post(
        "/v1/documents/ingest",
        headers={"X-Internal-Service-Token": "test-secret"},
        data={
            "tenant_id": "tenant_a",
            "document_id": "doc_api",
        },
        files={
            "file": ("notes.txt", b"API ingestion success.", "text/plain"),
        },
    )

    assert response.status_code == 200
    assert response.json()["status"] == "completed"
