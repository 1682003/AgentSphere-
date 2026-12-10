import asyncio
from collections import defaultdict


class UsageLedger:
    def __init__(self):
        self._lock = asyncio.Lock()
        self._requests = 0
        self._errors = 0
        self._fallbacks = 0
        self._prompt_tokens = 0
        self._completion_tokens = 0
        self._by_provider = defaultdict(int)

    async def record(
        self,
        provider: str,
        prompt_tokens: int,
        completion_tokens: int,
        fallback_used: bool,
    ):
        async with self._lock:
            self._requests += 1
            self._prompt_tokens += prompt_tokens
            self._completion_tokens += completion_tokens
            self._by_provider[provider] += 1

            if fallback_used:
                self._fallbacks += 1

    async def record_error(self):
        async with self._lock:
            self._errors += 1

    async def snapshot(self):
        async with self._lock:
            return {
                "requests": self._requests,
                "errors": self._errors,
                "fallbacks": self._fallbacks,
                "estimated_prompt_tokens": self._prompt_tokens,
                "estimated_completion_tokens": self._completion_tokens,
                "estimated_total_tokens": (
                    self._prompt_tokens + self._completion_tokens
                ),
                "requests_by_provider": dict(self._by_provider),
                "storage": "process-memory",
            }
