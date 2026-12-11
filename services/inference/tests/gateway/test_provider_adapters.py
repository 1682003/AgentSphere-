import httpx
import pytest

from model_gateway.models import ChatCompletionRequest, ChatMessage
from model_gateway.provider_adapters import (
    OpenAIProvider,
    AnthropicProvider,
    ProviderConfigurationError,
    ProviderRequestError,
)


def request():
    return ChatCompletionRequest(
        model="openai",
        messages=[
            ChatMessage(role="system", content="Be concise."),
            ChatMessage(role="user", content="Explain APIs."),
        ],
        max_tokens=100,
    )


@pytest.mark.anyio
async def test_openai_success_and_usage():
    seen = {}

    def handler(http_request):
        seen["url"] = str(http_request.url)
        seen["authorization"] = http_request.headers["authorization"]
        seen["body"] = httpx.Request(
            "POST",
            "https://example.com",
            content=http_request.content,
        ).content.decode()

        return httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "message": {"content": "An API is an interface."},
                        "finish_reason": "stop",
                    }
                ],
                "usage": {
                    "prompt_tokens": 12,
                    "completion_tokens": 7,
                },
            },
        )

    provider = OpenAIProvider(
        api_key="test-openai-key",
        transport=httpx.MockTransport(handler),
    )

    result = await provider.complete(request())

    assert result.content == "An API is an interface."
    assert result.prompt_tokens == 12
    assert result.completion_tokens == 7
    assert result.estimated is False
    assert seen["url"] == "https://api.openai.com/v1/chat/completions"
    assert seen["authorization"] == "Bearer test-openai-key"


@pytest.mark.anyio
async def test_anthropic_success_and_usage():
    seen = {}

    def handler(http_request):
        seen["api_key"] = http_request.headers["x-api-key"]
        seen["version"] = http_request.headers["anthropic-version"]

        return httpx.Response(
            200,
            json={
                "content": [
                    {"type": "text", "text": "Anthropic response."}
                ],
                "stop_reason": "end_turn",
                "usage": {
                    "input_tokens": 10,
                    "output_tokens": 5,
                },
            },
        )

    provider = AnthropicProvider(
        api_key="test-anthropic-key",
        transport=httpx.MockTransport(handler),
    )

    result = await provider.complete(request())

    assert result.content == "Anthropic response."
    assert result.prompt_tokens == 10
    assert result.completion_tokens == 5
    assert result.estimated is False
    assert seen["api_key"] == "test-anthropic-key"
    assert seen["version"] == "2023-06-01"


@pytest.mark.anyio
async def test_openai_http_error_is_sanitized():
    def handler(_request):
        return httpx.Response(401, json={"error": "invalid key"})

    provider = OpenAIProvider(
        api_key="test-key",
        transport=httpx.MockTransport(handler),
    )

    with pytest.raises(ProviderRequestError) as error:
        await provider.complete(request())

    assert "401" in str(error.value)
    assert "test-key" not in str(error.value)


@pytest.mark.anyio
async def test_anthropic_http_error_is_sanitized():
    def handler(_request):
        return httpx.Response(429, json={"error": "rate limited"})

    provider = AnthropicProvider(
        api_key="test-key",
        transport=httpx.MockTransport(handler),
    )

    with pytest.raises(ProviderRequestError) as error:
        await provider.complete(request())

    assert "429" in str(error.value)
    assert "test-key" not in str(error.value)


def test_openai_requires_api_key():
    with pytest.raises(ProviderConfigurationError):
        OpenAIProvider(api_key="")


def test_anthropic_requires_api_key():
    with pytest.raises(ProviderConfigurationError):
        AnthropicProvider(api_key="")


@pytest.mark.anyio
async def test_openai_health_does_not_make_network_request():
    provider = OpenAIProvider(api_key="configured-key")
    assert await provider.health() is True


@pytest.mark.anyio
async def test_anthropic_health_does_not_make_network_request():
    provider = AnthropicProvider(api_key="configured-key")
    assert await provider.health() is True

def test_health_providers_does_not_duplicate_primary_without_fallback(
    monkeypatch,
):
    from fastapi.testclient import TestClient
    from model_gateway import main

    monkeypatch.setattr(main, "SERVICE_TOKEN", "")
    monkeypatch.setattr(main, "GATEWAY_ENV", "test")
    monkeypatch.setattr(main, "fallback_provider", main.primary_provider)

    response = TestClient(main.app).get("/health/providers")

    assert response.status_code == 200

    providers = response.json()["providers"]

    assert len(providers) == 1
    assert providers[0]["kind"] == "primary"
