import asyncio
import os
import pytest

from fastapi.testclient import TestClient

from model_gateway.main import app
from model_gateway.models import ChatCompletionRequest, ChatMessage
from model_gateway.providers import (
    MockProvider,
    UnavailableProvider,
    ProviderResult,
)
from model_gateway.service import ModelGateway, GatewayError
from model_gateway.usage import UsageLedger


TEST_HEADERS = {}
_test_token = os.getenv("MODEL_GATEWAY_SERVICE_TOKEN", "").strip()

if _test_token:
    TEST_HEADERS["X-Internal-Service-Token"] = _test_token

client = TestClient(app, headers=TEST_HEADERS)
@pytest.fixture
def anyio_backend():
    return "asyncio"



def sample_payload(**overrides):
    payload = {
        "model": "mock-model",
        "messages": [
            {"role": "user", "content": "Explain API gateways."}
        ],
        "temperature": 0.5,
        "max_tokens": 100,
        "stream": False,
    }
    payload.update(overrides)
    return payload


def test_health_endpoint():
    response = client.get("/health")

    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_provider_health_endpoint():
    response = client.get("/health/providers")

    assert response.status_code == 200
    assert response.json()["status"] == "healthy"
    assert len(response.json()["providers"]) == 2


def test_chat_completion_success():
    response = client.post(
        "/v1/chat/completions",
        json=sample_payload(),
    )

    assert response.status_code == 200

    data = response.json()

    assert data["object"] == "chat.completion"
    assert data["provider"] == "mock-primary"
    assert data["usage"]["total_tokens"] > 0
    assert data["usage"]["estimated"] is True
    assert data["fallback_used"] is False


def test_empty_messages_rejected():
    response = client.post(
        "/v1/chat/completions",
        json=sample_payload(messages=[]),
    )

    assert response.status_code == 422


def test_invalid_temperature_rejected():
    response = client.post(
        "/v1/chat/completions",
        json=sample_payload(temperature=5),
    )

    assert response.status_code == 422


def test_invalid_max_tokens_rejected():
    response = client.post(
        "/v1/chat/completions",
        json=sample_payload(max_tokens=0),
    )

    assert response.status_code == 422


def test_unknown_request_field_rejected():
    response = client.post(
        "/v1/chat/completions",
        json=sample_payload(unexpected="value"),
    )

    assert response.status_code == 422


def test_internal_authentication_when_configured(monkeypatch):
    import model_gateway.main as gateway_main

    monkeypatch.setattr(
        gateway_main,
        "SERVICE_TOKEN",
        "test-secret-token",
    )

    response = client.get("/v1/usage")

    assert response.status_code == 401

    response = client.get(
        "/v1/usage",
        headers={
            "X-Internal-Service-Token": "test-secret-token"
        },
    )

    assert response.status_code == 200


def test_usage_endpoint():
    response = client.get("/v1/usage")

    assert response.status_code == 200
    assert "estimated_total_tokens" in response.json()


def test_streaming_response():
    response = client.post(
        "/v1/chat/completions",
        json=sample_payload(stream=True),
    )

    assert response.status_code == 200
    assert "text/event-stream" in response.headers["content-type"]
    assert "data: [DONE]" in response.text


@pytest.mark.anyio
async def test_primary_provider_failure_uses_fallback():
    ledger = UsageLedger()

    gateway = ModelGateway(
        primary=UnavailableProvider(),
        fallback=MockProvider(),
        ledger=ledger,
        timeout_seconds=1,
        max_retries=1,
    )

    request = ChatCompletionRequest(
        messages=[
            ChatMessage(role="user", content="Fallback test")
        ]
    )

    result = await gateway.complete(request)

    assert result.fallback_used is True
    assert result.provider == "mock"

    usage = await ledger.snapshot()

    assert usage["fallbacks"] == 1
    assert usage["requests"] == 1


@pytest.mark.anyio
async def test_timeout_uses_fallback():
    class SlowProvider:
        name = "slow"

        async def complete(self, request):
            await asyncio.sleep(2)
            return ProviderResult("late", 1, 1)

        async def stream(self, request):
            yield "late"

        async def health(self):
            return True

    gateway = ModelGateway(
        primary=SlowProvider(),
        fallback=MockProvider(),
        ledger=UsageLedger(),
        timeout_seconds=0.5,
        max_retries=0,
    )

    request = ChatCompletionRequest(
        messages=[
            ChatMessage(role="user", content="Timeout test")
        ]
    )

    result = await gateway.complete(request)

    assert result.fallback_used is True
    assert result.provider == "mock"


@pytest.mark.anyio
async def test_all_providers_failure_returns_gateway_error():
    gateway = ModelGateway(
        primary=UnavailableProvider(),
        fallback=UnavailableProvider(),
        ledger=UsageLedger(),
        timeout_seconds=1,
        max_retries=0,
    )

    request = ChatCompletionRequest(
        messages=[
            ChatMessage(role="user", content="Failure test")
        ]
    )

    with pytest.raises(GatewayError):
        await gateway.complete(request)


def test_response_has_request_id_header():
    response = client.get("/health")

    assert response.status_code == 200
    assert response.headers.get("X-Request-ID")


def test_completion_response_contains_finish_reason():
    response = client.post(
        "/v1/chat/completions",
        json=sample_payload(),
    )

    assert response.status_code == 200
    assert response.json()["finish_reason"] == "stop"



