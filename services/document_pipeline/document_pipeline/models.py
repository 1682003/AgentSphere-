from dataclasses import dataclass, asdict
from typing import Any


@dataclass(frozen=True)
class DocumentMetadata:
    tenant_id: str
    document_id: str
    filename: str
    extension: str
    content_sha256: str
    content_bytes: int
    character_count: int
    chunk_count: int
    pipeline_version: str


@dataclass
class DocumentChunk:
    chunk_id: str
    index: int
    text: str
    character_count: int
    embedding: list[float]


@dataclass
class IngestionResult:
    status: str
    message: str
    metadata: dict[str, Any]
    chunks: list[dict[str, Any]]

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


class PipelineError(Exception):
    """Expected document pipeline error."""


class UnsupportedFileError(PipelineError):
    pass


class InvalidDocumentError(PipelineError):
    pass


class DocumentTooLargeError(PipelineError):
    pass
