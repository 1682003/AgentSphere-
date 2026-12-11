import asyncio
import hashlib
from dataclasses import dataclass
from typing import AsyncIterator, Protocol

from .models import ChatCompletionRequest


@dataclass
class ProviderResult:
    content: str
    prompt_tokens: int
    completion_tokens: int
    finish_reason: str = "stop"
    estimated: bool = True


class ModelProvider(Protocol):
    name: str

    async def complete(
        self,
        request: ChatCompletionRequest,
    ) -> ProviderResult:
        ...

    async def stream(
        self,
        request: ChatCompletionRequest,
    ) -> AsyncIterator[str]:
        ...

    async def health(self) -> bool:
        ...


def estimate_tokens(text: str) -> int:
    """Rough token estimate, not provider-reported usage."""
    if not text:
        return 0
    return max(1, (len(text) + 3) // 4)


class MockProvider:
    def __init__(self, name: str = "mock"):
        self.name = name

    async def complete(
        self,
        request: ChatCompletionRequest,
    ) -> ProviderResult:
        await asyncio.sleep(0.01)

        user_messages = [
            message.content
            for message in request.messages
            if message.role == "user"
        ]

        prompt = "\n".join(
            message.content for message in request.messages
        )

        latest = user_messages[-1] if user_messages else prompt

        content = (
            f"Mock model response: "
            f"I received your message: {latest[:1000]}"
        )

        if request.max_tokens < 20:
            content = content[:request.max_tokens * 4]

        return ProviderResult(
            content=content,
            prompt_tokens=estimate_tokens(prompt),
            completion_tokens=estimate_tokens(content),
            estimated=True,
        )

    async def stream(
        self,
        request: ChatCompletionRequest,
    ) -> AsyncIterator[str]:
        result = await self.complete(request)

        for word in result.content.split():
            yield word + " "
            await asyncio.sleep(0.005)

    async def health(self) -> bool:
        return True


class UnavailableProvider:
    name = "unavailable"

    async def complete(
        self,
        request: ChatCompletionRequest,
    ) -> ProviderResult:
        raise RuntimeError("Provider is intentionally unavailable.")

    async def stream(
        self,
        request: ChatCompletionRequest,
    ) -> AsyncIterator[str]:
        raise RuntimeError("Provider is intentionally unavailable.")
        yield ""

    async def health(self) -> bool:
        return False


def stable_request_hash(request: ChatCompletionRequest) -> str:
    raw = "|".join(
        f"{message.role}:{message.content}"
        for message in request.messages
    )
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()
