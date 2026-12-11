import httpx

from .models import ChatCompletionRequest
from .providers import ProviderResult, estimate_tokens


class ProviderConfigurationError(RuntimeError):
    pass


class ProviderRequestError(RuntimeError):
    pass


class OpenAIProvider:
    name = "openai"

    def __init__(
        self,
        api_key: str,
        model: str = "gpt-4o-mini",
        timeout_seconds: float = 30.0,
        transport: httpx.AsyncBaseTransport | None = None,
    ):
        if not api_key.strip():
            raise ProviderConfigurationError(
                "OpenAI API key is not configured."
            )

        self._api_key = api_key
        self.model = model
        self.timeout_seconds = timeout_seconds
        self.transport = transport

    async def complete(
        self,
        request: ChatCompletionRequest,
    ) -> ProviderResult:
        messages = [
            {
                "role": message.role,
                "content": message.content,
            }
            for message in request.messages
        ]

        payload = {
            "model": self.model,
            "messages": messages,
            "temperature": request.temperature,
            "max_tokens": request.max_tokens,
            "stream": False,
        }

        headers = {
            "Authorization": f"Bearer {self._api_key}",
            "Content-Type": "application/json",
        }

        try:
            async with httpx.AsyncClient(
                timeout=self.timeout_seconds,
                transport=self.transport,
            ) as client:
                response = await client.post(
                    "https://api.openai.com/v1/chat/completions",
                    json=payload,
                    headers=headers,
                )

                response.raise_for_status()
                data = response.json()

        except httpx.TimeoutException as exc:
            raise ProviderRequestError(
                "OpenAI request timed out."
            ) from exc

        except httpx.HTTPStatusError as exc:
            raise ProviderRequestError(
                f"OpenAI returned HTTP {exc.response.status_code}."
            ) from exc

        except httpx.HTTPError as exc:
            raise ProviderRequestError(
                "OpenAI network request failed."
            ) from exc

        except (ValueError, TypeError) as exc:
            raise ProviderRequestError(
                "OpenAI returned an invalid response."
            ) from exc

        try:
            choices = data["choices"]

            if not choices:
                raise ValueError("No completion choices.")

            choice = choices[0]
            content = choice["message"]["content"]

            if not isinstance(content, str):
                raise ValueError("Invalid completion content.")

            usage = data.get("usage") or {}

            prompt_tokens = usage.get("prompt_tokens")
            completion_tokens = usage.get("completion_tokens")

            estimated = not (
                isinstance(prompt_tokens, int)
                and isinstance(completion_tokens, int)
            )

            if estimated:
                prompt_tokens = estimate_tokens(
                    "\n".join(m.content for m in request.messages)
                )
                completion_tokens = estimate_tokens(content)

            return ProviderResult(
                content=content,
                prompt_tokens=prompt_tokens,
                completion_tokens=completion_tokens,
                finish_reason=choice.get("finish_reason") or "stop",
                estimated=estimated,
            )

        except (KeyError, IndexError, TypeError, ValueError) as exc:
            raise ProviderRequestError(
                "OpenAI response format was invalid."
            ) from exc

    async def stream(self, request: ChatCompletionRequest):
        raise ProviderRequestError(
            "Native OpenAI streaming is not implemented yet."
        )
        yield ""

    async def health(self) -> bool:
        # Configuration check only. This does not make a billable API call.
        return bool(self._api_key)


class AnthropicProvider:
    name = "anthropic"

    def __init__(
        self,
        api_key: str,
        model: str = "claude-3-5-haiku-latest",
        timeout_seconds: float = 30.0,
        transport: httpx.AsyncBaseTransport | None = None,
    ):
        if not api_key.strip():
            raise ProviderConfigurationError(
                "Anthropic API key is not configured."
            )

        self._api_key = api_key
        self.model = model
        self.timeout_seconds = timeout_seconds
        self.transport = transport

    async def complete(
        self,
        request: ChatCompletionRequest,
    ) -> ProviderResult:
        system_messages = [
            message.content
            for message in request.messages
            if message.role == "system"
        ]

        conversation = [
            {
                "role": message.role,
                "content": message.content,
            }
            for message in request.messages
            if message.role in {"user", "assistant"}
        ]

        payload = {
            "model": self.model,
            "max_tokens": request.max_tokens,
            "temperature": request.temperature,
            "messages": conversation,
        }

        if system_messages:
            payload["system"] = "\n\n".join(system_messages)

        headers = {
            "x-api-key": self._api_key,
            "anthropic-version": "2023-06-01",
            "content-type": "application/json",
        }

        try:
            async with httpx.AsyncClient(
                timeout=self.timeout_seconds,
                transport=self.transport,
            ) as client:
                response = await client.post(
                    "https://api.anthropic.com/v1/messages",
                    json=payload,
                    headers=headers,
                )

                response.raise_for_status()
                data = response.json()

        except httpx.TimeoutException as exc:
            raise ProviderRequestError(
                "Anthropic request timed out."
            ) from exc

        except httpx.HTTPStatusError as exc:
            raise ProviderRequestError(
                f"Anthropic returned HTTP {exc.response.status_code}."
            ) from exc

        except httpx.HTTPError as exc:
            raise ProviderRequestError(
                "Anthropic network request failed."
            ) from exc

        except (ValueError, TypeError) as exc:
            raise ProviderRequestError(
                "Anthropic returned an invalid response."
            ) from exc

        try:
            blocks = data["content"]

            content = "".join(
                block["text"]
                for block in blocks
                if block.get("type") == "text"
                and isinstance(block.get("text"), str)
            )

            if not content:
                raise ValueError("No text content returned.")

            usage = data.get("usage") or {}

            prompt_tokens = usage.get("input_tokens")
            completion_tokens = usage.get("output_tokens")

            estimated = not (
                isinstance(prompt_tokens, int)
                and isinstance(completion_tokens, int)
            )

            if estimated:
                prompt_tokens = estimate_tokens(
                    "\n".join(m.content for m in request.messages)
                )
                completion_tokens = estimate_tokens(content)

            return ProviderResult(
                content=content,
                prompt_tokens=prompt_tokens,
                completion_tokens=completion_tokens,
                finish_reason=data.get("stop_reason") or "stop",
                estimated=estimated,
            )

        except (KeyError, TypeError, ValueError) as exc:
            raise ProviderRequestError(
                "Anthropic response format was invalid."
            ) from exc

    async def stream(self, request: ChatCompletionRequest):
        raise ProviderRequestError(
            "Native Anthropic streaming is not implemented yet."
        )
        yield ""

    async def health(self) -> bool:
        # Configuration check only. This does not make a billable API call.
        return bool(self._api_key)
