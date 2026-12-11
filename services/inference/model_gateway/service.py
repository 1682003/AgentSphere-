import asyncio
import uuid

from .models import (
    ChatCompletionRequest,
    ChatCompletionResponse,
    Usage,
)
from .providers import (
    ModelProvider,
    estimate_tokens,
)
from .usage import UsageLedger


class GatewayError(Exception):
    pass


class ModelGateway:
    def __init__(
        self,
        primary: ModelProvider,
        fallback: ModelProvider,
        ledger: UsageLedger,
        timeout_seconds: float = 15.0,
        max_retries: int = 2,
    ):
        if timeout_seconds <= 0:
            raise ValueError("timeout_seconds must be positive.")

        if max_retries < 0 or max_retries > 5:
            raise ValueError("max_retries must be between 0 and 5.")

        self.primary = primary
        self.fallback = fallback
        self.ledger = ledger
        self.timeout_seconds = timeout_seconds
        self.max_retries = max_retries

    async def _call_provider(self, provider, request):
        last_error = None

        for attempt in range(self.max_retries + 1):
            try:
                return await asyncio.wait_for(
                    provider.complete(request),
                    timeout=self.timeout_seconds,
                )
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                last_error = exc

                if attempt < self.max_retries:
                    await asyncio.sleep(
                        min(0.1 * (2 ** attempt), 1.0)
                    )

        raise GatewayError(
            f"Provider {provider.name} failed after "
            f"{self.max_retries + 1} attempt(s)."
        ) from last_error

    async def complete(
        self,
        request: ChatCompletionRequest,
    ) -> ChatCompletionResponse:
        fallback_used = False
        selected_provider = self.primary

        try:
            try:
                result = await self._call_provider(
                    self.primary,
                    request,
                )
            except GatewayError:
                if self.fallback is self.primary:
                    raise

                fallback_used = True
                selected_provider = self.fallback

                result = await self._call_provider(
                    self.fallback,
                    request,
                )

            await self.ledger.record(
                provider=selected_provider.name,
                prompt_tokens=result.prompt_tokens,
                completion_tokens=result.completion_tokens,
                fallback_used=fallback_used,
            )

            return ChatCompletionResponse(
                id="chatcmpl-" + uuid.uuid4().hex,
                model=request.model,
                provider=selected_provider.name,
                content=result.content,
                finish_reason=result.finish_reason,
                usage=Usage(
                    prompt_tokens=result.prompt_tokens,
                    completion_tokens=result.completion_tokens,
                    total_tokens=(
                        result.prompt_tokens + result.completion_tokens
                    ),
                    estimated=result.estimated,
                ),
                fallback_used=fallback_used,
            )

        except asyncio.CancelledError:
            raise
        except Exception as exc:
            await self.ledger.record_error()

            if isinstance(exc, GatewayError):
                raise

            raise GatewayError(
                "All configured providers failed."
            ) from exc

    async def _next_chunk(self, iterator):
        """
        Return the next chunk or None when the stream is exhausted.
        A provider must not use None as a valid content chunk.
        """
        try:
            return await asyncio.wait_for(
                anext(iterator),
                timeout=self.timeout_seconds,
            )
        except StopAsyncIteration:
            return None

    async def _stream_provider(
        self,
        provider,
        request,
        fallback_used,
    ):
        """
        Stream one provider.

        Before the first chunk, failures can be handled by trying
        another provider. After the first chunk, switching providers
        would create a misleading mixed response and is prohibited.
        """
        output_started = False
        collected = []

        try:
            healthy = await asyncio.wait_for(
                provider.health(),
                timeout=self.timeout_seconds,
            )

            if not healthy:
                raise GatewayError(
                    f"Provider {provider.name} is unhealthy."
                )

            iterator = provider.stream(request).__aiter__()

            while True:
                chunk = await self._next_chunk(iterator)

                if chunk is None:
                    break

                if not isinstance(chunk, str):
                    raise GatewayError(
                        "Provider returned a non-text stream chunk."
                    )

                if not chunk:
                    continue

                output_started = True
                collected.append(chunk)
                yield chunk

            prompt = "\n".join(
                message.content for message in request.messages
            )

            await self.ledger.record(
                provider=provider.name,
                prompt_tokens=estimate_tokens(prompt),
                completion_tokens=estimate_tokens(
                    "".join(collected)
                ),
                fallback_used=fallback_used,
            )

        except asyncio.CancelledError:
            raise
        except Exception as exc:
            await self.ledger.record_error()

            if output_started:
                raise GatewayError(
                    f"Streaming failed after output started "
                    f"for provider {provider.name}; provider "
                    f"switching is not safe."
                ) from exc

            raise GatewayError(
                f"Provider {provider.name} failed before "
                f"streaming output."
            ) from exc

        finally:
            if "iterator" in locals():
                close = getattr(iterator, "aclose", None)

                if close is not None:
                    try:
                        await close()
                    except Exception:
                        pass

    async def stream(self, request: ChatCompletionRequest):
        """
        Try primary, then fallback if primary fails before output.

        Once the first chunk is emitted, no provider switch is allowed.
        """
        providers = [self.primary]

        if self.fallback is not self.primary:
            providers.append(self.fallback)

        last_error = None

        for index, provider in enumerate(providers):
            fallback_used = index > 0

            try:
                async for chunk in self._stream_provider(
                    provider,
                    request,
                    fallback_used,
                ):
                    yield chunk

                return

            except asyncio.CancelledError:
                raise
            except GatewayError as exc:
                last_error = exc

                # If the first provider has already emitted output,
                # _stream_provider has raised a post-output failure.
                # Do not attempt to append another provider's response.
                if "after output started" in str(exc):
                    raise

                if index == len(providers) - 1:
                    raise GatewayError(
                        "All configured streaming providers failed."
                    ) from exc

        raise GatewayError(
            "No streaming provider could complete the request."
        ) from last_error
