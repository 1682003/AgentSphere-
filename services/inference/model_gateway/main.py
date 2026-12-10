import hmac
import json
import os
import uuid

from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.responses import StreamingResponse

from .models import (
    ChatCompletionRequest,
    GatewayHealth,
    ProviderHealth,
)
from .providers import MockProvider
from .service import ModelGateway, GatewayError
from .usage import UsageLedger


SERVICE_TOKEN = os.getenv("MODEL_GATEWAY_SERVICE_TOKEN", "").strip()
GATEWAY_ENV = os.getenv("MODEL_GATEWAY_ENV", "production").lower()

try:
    TIMEOUT_SECONDS = float(
        os.getenv("MODEL_GATEWAY_TIMEOUT_SECONDS", "15")
    )
    MAX_RETRIES = int(
        os.getenv("MODEL_GATEWAY_MAX_RETRIES", "2")
    )
except ValueError as exc:
    raise RuntimeError(
        "Invalid model gateway timeout or retry configuration."
    ) from exc

if TIMEOUT_SECONDS <= 0:
    raise RuntimeError("MODEL_GATEWAY_TIMEOUT_SECONDS must be positive.")

if MAX_RETRIES < 0 or MAX_RETRIES > 5:
    raise RuntimeError(
        "MODEL_GATEWAY_MAX_RETRIES must be between 0 and 5."
    )

if GATEWAY_ENV not in {"development", "test", "production"}:
    raise RuntimeError("Invalid MODEL_GATEWAY_ENV.")

ledger = UsageLedger()

primary_provider = MockProvider(name="mock-primary")
fallback_provider = MockProvider(name="mock-fallback")

gateway = ModelGateway(
    primary=primary_provider,
    fallback=fallback_provider,
    ledger=ledger,
    timeout_seconds=TIMEOUT_SECONDS,
    max_retries=MAX_RETRIES,
)

SUPPORTED_MODELS = {"mock-model"}

app = FastAPI(
    title="AgentSphere Model Gateway",
    description=(
        "Provider-agnostic model gateway with timeout handling, "
        "fallback, streaming and usage accounting."
    ),
    version="1.1.0",
)


def verify_service_token(token: str | None):
    # Explicit local/test bypass only. Production fails closed.
    if not SERVICE_TOKEN:
        if GATEWAY_ENV in {"development", "test"}:
            return

        raise HTTPException(
            status_code=503,
            detail="Gateway service authentication is not configured.",
        )

    if not token or not hmac.compare_digest(token, SERVICE_TOKEN):
        raise HTTPException(
            status_code=401,
            detail="Invalid internal service token.",
        )


def validate_model(request: ChatCompletionRequest):
    if request.model not in SUPPORTED_MODELS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported model. Supported models: "
                   f"{', '.join(sorted(SUPPORTED_MODELS))}",
        )


@app.middleware("http")
async def request_id_middleware(request: Request, call_next):
    request_id = request.headers.get("X-Request-ID") or str(uuid.uuid4())

    response = await call_next(request)
    response.headers["X-Request-ID"] = request_id

    return response


@app.get("/health")
async def health():
    return {
        "status": "ok",
        "service": "agentsphere-model-gateway",
        "version": "1.1.0",
    }


@app.get("/health/providers", response_model=GatewayHealth)
async def provider_health(
    x_internal_service_token: str | None = Header(default=None),
):
    verify_service_token(x_internal_service_token)

    primary_ok = await primary_provider.health()
    fallback_ok = await fallback_provider.health()

    providers = [
        ProviderHealth(
            name=primary_provider.name,
            status="healthy" if primary_ok else "unavailable",
            kind="primary",
        ),
        ProviderHealth(
            name=fallback_provider.name,
            status="healthy" if fallback_ok else "unavailable",
            kind="fallback",
        ),
    ]

    overall = (
        "healthy"
        if primary_ok or fallback_ok
        else "unavailable"
    )

    return GatewayHealth(
        status=overall,
        service="agentsphere-model-gateway",
        version="1.1.0",
        providers=providers,
    )


@app.post("/v1/chat/completions")
async def chat_completions(
    request: ChatCompletionRequest,
    x_internal_service_token: str | None = Header(default=None),
):
    verify_service_token(x_internal_service_token)
    validate_model(request)

    if request.stream:
        async def event_stream():
            try:
                async for chunk in gateway.stream(request):
                    payload = {
                        "id": "chatcmpl-stream",
                        "object": "chat.completion.chunk",
                        "model": request.model,
                        "choices": [
                            {
                                "index": 0,
                                "delta": {"content": chunk},
                                "finish_reason": None,
                            }
                        ],
                    }

                    yield "data: " + json.dumps(payload) + "\n\n"

                yield "data: [DONE]\n\n"

            except GatewayError:
                error_payload = {
                    "error": {
                        "message": "Model streaming failed.",
                        "type": "gateway_error",
                    }
                }

                yield "data: " + json.dumps(error_payload) + "\n\n"

        return StreamingResponse(
            event_stream(),
            media_type="text/event-stream",
            headers={
                "Cache-Control": "no-cache",
                "X-Accel-Buffering": "no",
            },
        )

    try:
        return await gateway.complete(request)

    except GatewayError as exc:
        raise HTTPException(
            status_code=503,
            detail=str(exc),
        ) from exc


@app.get("/v1/usage")
async def usage(
    x_internal_service_token: str | None = Header(default=None),
):
    verify_service_token(x_internal_service_token)
    return await ledger.snapshot()
