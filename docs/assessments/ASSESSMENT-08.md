# Assessment 08 — AI Provider Integrations

## Implemented

- OpenAI Chat Completions adapter.
- Anthropic Messages API adapter.
- Shared provider result contract.
- Environment-driven primary and fallback provider selection.
- Server-side API key handling.
- Provider-specific token usage parsing.
- Estimated token fallback when provider usage is absent.
- Sanitized HTTP errors.
- Configuration-only provider health checks.
- Mock provider retained for offline development and testing.

## Configuration

The inference service reads these environment variables:

| Variable | Purpose |
|---|---|
| MODEL_GATEWAY_ENV | development, test, or production |
| MODEL_GATEWAY_SERVICE_TOKEN | Internal service authentication |
| MODEL_GATEWAY_PROVIDER | mock, openai, or anthropic |
| MODEL_GATEWAY_FALLBACK_PROVIDER | none, mock, openai, or anthropic |
| MODEL_GATEWAY_TIMEOUT_SECONDS | Provider request timeout |
| MODEL_GATEWAY_MAX_RETRIES | Retry count, 0–5 |
| MODEL_GATEWAY_ALLOW_MOCK_IN_PRODUCTION | Explicit mock-mode override |
| OPENAI_API_KEY | OpenAI server-side credential |
| OPENAI_MODEL | OpenAI model identifier |
| ANTHROPIC_API_KEY | Anthropic server-side credential |
| ANTHROPIC_MODEL | Anthropic model identifier |

Never commit actual API credentials.

## Model names accepted by the gateway

- mock-model
- openai
- Configured OpenAI model identifier
- anthropic
- Configured Anthropic model identifier

The configured provider model is selected server-side. Do not send provider credentials from clients.

## OpenAI configuration

Set:

MODEL_GATEWAY_ENV=production
MODEL_GATEWAY_PROVIDER=openai
MODEL_GATEWAY_FALLBACK_PROVIDER=none
OPENAI_API_KEY=<secret>
OPENAI_MODEL=gpt-4o-mini
MODEL_GATEWAY_SERVICE_TOKEN=<internal-secret>

## Anthropic configuration

Set:

MODEL_GATEWAY_ENV=production
MODEL_GATEWAY_PROVIDER=anthropic
MODEL_GATEWAY_FALLBACK_PROVIDER=none
ANTHROPIC_API_KEY=<secret>
ANTHROPIC_MODEL=claude-3-5-haiku-latest
MODEL_GATEWAY_SERVICE_TOKEN=<internal-secret>

Model availability depends on the provider account and provider-side model lifecycle.

## Health-check limitation

The provider health check verifies that a credential is configured. It does not perform a live provider request or guarantee that the credential is valid, funded, or authorized for the configured model.

## Streaming limitation

The existing gateway has mock streaming support. Native OpenAI and Anthropic streaming adapters are not implemented in this assessment batch. A streaming request against a real provider therefore returns a gateway streaming error unless a compatible fallback is configured.

## Testing

Tests use HTTPX MockTransport. They do not require real provider credentials and do not make billable API requests.

## Remaining integration work

- Connect the Express execution endpoint to the inference gateway.
- Add the inference gateway to Docker Compose.
- Verify internal service authentication across the API boundary.
- Verify provider connectivity with authorized credentials, if available.
- Capture final assessment evidence after integration tests.
