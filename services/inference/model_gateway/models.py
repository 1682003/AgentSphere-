from typing import Literal
from pydantic import BaseModel, Field, ConfigDict


class ChatMessage(BaseModel):
    model_config = ConfigDict(extra="forbid")

    role: Literal["system", "user", "assistant"]
    content: str = Field(min_length=1, max_length=20000)


class ChatCompletionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    model: str = Field(default="mock-model", min_length=1, max_length=100)
    messages: list[ChatMessage] = Field(min_length=1, max_length=100)
    temperature: float = Field(default=0.7, ge=0.0, le=2.0)
    max_tokens: int = Field(default=512, ge=1, le=4096)
    stream: bool = False
    request_id: str | None = Field(default=None, max_length=100)


class Usage(BaseModel):
    prompt_tokens: int
    completion_tokens: int
    total_tokens: int
    estimated: bool = True


class ChatCompletionResponse(BaseModel):
    id: str
    object: str = "chat.completion"
    model: str
    provider: str
    content: str
    finish_reason: str = "stop"
    usage: Usage
    fallback_used: bool = False


class ProviderHealth(BaseModel):
    name: str
    status: Literal["healthy", "unavailable"]
    kind: str


class GatewayHealth(BaseModel):
    status: str
    service: str
    version: str
    providers: list[ProviderHealth]
