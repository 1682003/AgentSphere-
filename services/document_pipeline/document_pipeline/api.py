import hmac
import os
from pathlib import Path

from fastapi import FastAPI, File, Form, Header, HTTPException, UploadFile

from .models import PipelineError
from .pipeline import ingest_document


app = FastAPI(
    title="AgentSphere Document Pipeline",
    version="1.0.0",
    description="Validated document extraction, chunking and indexing service.",
)

MAX_UPLOAD_BYTES = 10 * 1024 * 1024


def _verify_internal_token(token: str | None):
    expected = os.getenv("DOCUMENT_PIPELINE_SERVICE_TOKEN")

    if not expected:
        raise HTTPException(
            status_code=503,
            detail="Document pipeline service authentication is not configured.",
        )

    if not token or not hmac.compare_digest(token, expected):
        raise HTTPException(
            status_code=401,
            detail="Invalid service credentials.",
        )


@app.get("/health")
def health():
    return {
        "status": "ok",
        "service": "document-pipeline",
        "version": "1.0.0",
    }


@app.post("/v1/documents/ingest")
async def ingest(
    tenant_id: str = Form(...),
    document_id: str = Form(...),
    file: UploadFile = File(...),
    force_reindex: bool = Form(False),
    x_internal_service_token: str | None = Header(
        default=None,
        alias="X-Internal-Service-Token",
    ),
):
    _verify_internal_token(x_internal_service_token)

    content = await file.read(MAX_UPLOAD_BYTES + 1)

    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=413,
            detail="Uploaded file exceeds the 10 MB limit.",
        )

    storage_path = os.getenv(
        "DOCUMENT_PIPELINE_MANIFEST",
        str(
            Path(__file__).resolve().parent.parent
            / "storage"
            / "manifest.json"
        ),
    )

    try:
        result = ingest_document(
            tenant_id=tenant_id,
            document_id=document_id,
            filename=file.filename or "",
            content=content,
            manifest_path=storage_path,
            force_reindex=force_reindex,
        )

        return result.to_dict()

    except PipelineError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    except RuntimeError as exc:
        raise HTTPException(
            status_code=500,
            detail="Document processing or persistence failed.",
        ) from exc
