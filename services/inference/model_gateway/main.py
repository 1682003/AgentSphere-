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
from .providers import MockProvider, UnavailableProvider
from .provider_adapters import (
    OpenAIProvider,
    AnthropicProvider,
    ProviderConfigurationError,
)
from .service import ModelGateway, GatewayError
from .usage import UsageLedger


SERVICE_TOKEN = os.getenv("MODEL_GATEWAY_SERVICE_TOKEN", "").strip()
GATEWAY_ENV = os.getenv("MODEL_GATEWAY_ENV", "development").lower()

PRIMARY_NAME = os.getenv(
    "MODEL_GATEWAY_PROVIDER",
    "mock",
).strip().lower()

FALLBACK_NAME = os.getenv(
    "MODEL_GATEWAY_FALLBACK_PROVIDER",
    "mock" if GATEWAY_ENV != "production" else "none",
).strip().lower()

OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "").strip()
ANTHROPIC_API_KEY = os.getenv("ANTHROPIC_API_KEY", "").strip()

OPENAI_MODEL = os.getenv(
    "OPENAI_MODEL",
    "gpt-4o-mini",
).strip()

ANTHROPIC_MODEL = os.getenv(
    "ANTHROPIC_MODEL",
    "claude-3-5-haiku-latest",
).strip()

ALLOW_MOCK_PRODUCTION = (
    os.getenv("MODEL_GATEWAY_ALLOW_MOCK_IN_PRODUCTION", "false")
    .strip()
    .lower() == "true"
)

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

if PRIMARY_NAME not in {"mock", "openai", "anthropic"}:
    raise RuntimeError("Unsupported MODEL_GATEWAY_PROVIDER.")

if FALLBACK_NAME not in {"none", "mock", "openai", "anthropic"}:
    raise RuntimeError("Unsupported MODEL_GATEWAY_FALLBACK_PROVIDER.")

if GATEWAY_ENV == "production":
    if PRIMARY_NAME == "mock" and not ALLOW_MOCK_PRODUCTION:
        raise RuntimeError(
            "Mock provider is disabled in production. "
            "Configure a real provider or explicitly allow mock mode."
        )

    if not SERVICE_TOKEN:
        raise RuntimeError(
            "MODEL_GATEWAY_SERVICE_TOKEN is required in production."
        )


def build_provider(name: str, role: str):
    if name == "none":
        return UnavailableProvider()

    if name == "mock":
        return MockProvider(name=f"mock-{role}")

    if name == "openai":
        return OpenAIProvider(
            api_key=OPENAI_API_KEY,
            model=OPENAI_MODEL,
            timeout_seconds=TIMEOUT_SECONDS,
        )

    if name == "anthropic":
        return AnthropicProvider(
            api_key=ANTHROPIC_API_KEY,
            model=ANTHROPIC_MODEL,
            timeout_seconds=TIMEOUT_SECONDS,
        )

    raise RuntimeError("Unsupported provider configuration.")


try:
    primary_provider = build_provider(PRIMARY_NAME, "primary")
    fallback_provider = (
        primary_provider
        if FALLBACK_NAME == "none"
        else build_provider(FALLBACK_NAME, "fallback")
    )
except ProviderConfigurationError as exc:
    raise RuntimeError(str(exc)) from exc


ledger = UsageLedger()

gateway = ModelGateway(
    primary=primary_provider,
    fallback=fallback_provider,
    ledger=ledger,
    timeout_seconds=TIMEOUT_SECONDS,
    max_retries=MAX_RETRIES,
)

SUPPORTED_MODELS = {"mock-model"}

if PRIMARY_NAME == "openai" or FALLBACK_NAME == "openai":
    SUPPORTED_MODELS.update({"openai", OPENAI_MODEL})

if PRIMARY_NAME == "anthropic" or FALLBACK_NAME == "anthropic":
    SUPPORTED_MODELS.update({"anthropic", ANTHROPIC_MODEL})


app = FastAPI(
    title="AgentSphere Model Gateway",
    description="""
    Provider-agnostic model gateway.

    Features:
    - OpenAI and Anthropic provider adapters.
    - Configurable fallback provider.
    - Timeout and retry configuration.
    - Usage accounting.
    - Optional server-sent event streaming.

    Internal endpoints use X-Internal-Service-Token when configured.
    API version: v1.
    """,
    version="1.2.0",
    openapi_tags=[
        {
            "name": "Health",
            "description": "Gateway and provider health."
        },
        {
            "name": "Completions",
            "description": "Chat completion and streaming operations."
        },
        {
            "name": "Usage",
            "description": "Internal usage accounting."
        }
    ],
    docs_url="/docs",
    redoc_url="/redoc",
    openapi_url="/openapi.json",
)


def verify_service_token(token: str | None):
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
            detail=(
                "Unsupported model. Supported models: "
                f"{', '.join(sorted(SUPPORTED_MODELS))}"
            ),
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
        "version": "1.2.0",
        "provider": PRIMARY_NAME,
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
        )
    ]

    if fallback_provider is not primary_provider:
        providers.append(
            ProviderHealth(
                name=fallback_provider.name,
                status="healthy" if fallback_ok else "unavailable",
                kind="fallback",
            )
        )

    overall = (
        "healthy"
        if primary_ok or (
            fallback_provider is not primary_provider and fallback_ok
        )
        else "unavailable"
    )

    return GatewayHealth(
        status=overall,
        service="agentsphere-model-gateway",
        version="1.2.0",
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
