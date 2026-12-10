import hashlib
import re
import uuid
from pathlib import Path

from .chunking import chunk_text
from .embeddings import EmbeddingProvider, HashEmbeddingProvider
from .extractors import extract_text
from .models import (
    DocumentMetadata,
    DocumentChunk,
    IngestionResult,
    InvalidDocumentError,
)
from .repository import JsonManifestRepository


PIPELINE_VERSION = "1.0.0"


def _validate_identifier(value: str, field: str):
    if not isinstance(value, str):
        raise InvalidDocumentError(f"{field} must be a string.")

    if not re.fullmatch(r"[A-Za-z0-9_-]{1,100}", value):
        raise InvalidDocumentError(
            f"{field} must contain only letters, numbers, hyphens or underscores."
        )


def ingest_document(
    *,
    tenant_id: str,
    document_id: str,
    filename: str,
    content: bytes,
    manifest_path: str | Path,
    chunk_size: int = 1000,
    overlap: int = 150,
    embedding_provider: EmbeddingProvider | None = None,
    force_reindex: bool = False,
) -> IngestionResult:

    _validate_identifier(tenant_id, "tenant_id")
    _validate_identifier(document_id, "document_id")

    provider = embedding_provider or HashEmbeddingProvider()

    content_hash = hashlib.sha256(content).hexdigest()
    repository = JsonManifestRepository(manifest_path)

    # Tenant is part of the key: one tenant cannot overwrite another
    # tenant's document checkpoint through a matching document ID.
    manifest_key = f"{tenant_id}:{document_id}"

    previous = repository.get(manifest_key)

    if (
        previous
        and previous.get("content_sha256") == content_hash
        and previous.get("pipeline_version") == PIPELINE_VERSION
        and not force_reindex
    ):
        return IngestionResult(
            status="skipped",
            message="Document content and pipeline version are unchanged.",
            metadata=previous["metadata"],
            chunks=previous["chunks"],
        )

    extracted_text = extract_text(filename, content)

    pieces = chunk_text(
        extracted_text,
        chunk_size=chunk_size,
        overlap=overlap,
    )

    extension = Path(filename).suffix.lower()

    metadata = DocumentMetadata(
        tenant_id=tenant_id,
        document_id=document_id,
        filename=Path(filename).name,
        extension=extension,
        content_sha256=content_hash,
        content_bytes=len(content),
        character_count=len(extracted_text),
        chunk_count=len(pieces),
        pipeline_version=PIPELINE_VERSION,
    )

    chunks = []

    for index, piece in enumerate(pieces):
        embedding = provider.embed(piece)

        if not isinstance(embedding, list) or not embedding:
            raise InvalidDocumentError(
                "Embedding provider returned an invalid vector."
            )

        if any(
            not isinstance(value, (int, float))
            for value in embedding
        ):
            raise InvalidDocumentError(
                "Embedding vector contains non-numeric values."
            )

        chunk = DocumentChunk(
            chunk_id=str(uuid.uuid5(
                uuid.NAMESPACE_URL,
                f"{tenant_id}:{document_id}:{content_hash}:{index}",
            )),
            index=index,
            text=piece,
            character_count=len(piece),
            embedding=[float(value) for value in embedding],
        )

        chunks.append(chunk.__dict__)

    metadata_dict = metadata.__dict__

    record = {
        "status": "completed",
        "metadata": metadata_dict,
        "chunks": chunks,
        "content_sha256": content_hash,
        "pipeline_version": PIPELINE_VERSION,
    }

    repository.save(manifest_key, record)

    return IngestionResult(
        status="completed",
        message=(
            "Document successfully processed and indexed."
            if not force_reindex or not previous
            else "Document successfully re-indexed."
        ),
        metadata=metadata_dict,
        chunks=chunks,
    )
