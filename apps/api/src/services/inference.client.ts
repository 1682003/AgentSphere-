import { randomUUID } from "node:crypto";

export interface InferenceResult {
  id: string;
  model: string;
  provider: string;
  content: string;
  finish_reason: string;
  fallback_used: boolean;
  usage: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
    estimated: boolean;
  };
}

export class InferenceServiceError extends Error {
  constructor(
    public readonly code: string,
    public readonly statusCode: number,
    message: string
  ) {
    super(message);
    this.name = "InferenceServiceError";
  }
}

interface InvokeModelInput {
  model: string;
  instructions: string;
  prompt: string;
}

export async function invokeModel(
  input: InvokeModelInput
): Promise<InferenceResult> {
  const baseUrl = (
    process.env.INFERENCE_SERVICE_URL ||
    "http://127.0.0.1:8012"
  ).replace(/\/+$/, "");

  const token = process.env.INTERNAL_SERVICE_TOKEN?.trim();

  if (
    process.env.NODE_ENV === "production" &&
    !token
  ) {
    throw new InferenceServiceError(
      "INFERENCE_AUTH_NOT_CONFIGURED",
      503,
      "AI inference authentication is not configured."
    );
  }

  const requestId = randomUUID();

  let response: Response;

  try {
    response = await fetch(
      `${baseUrl}/v1/chat/completions`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Request-ID": requestId,
          ...(token
            ? { "X-Internal-Service-Token": token }
            : {})
        },
        body: JSON.stringify({
          model: input.model,
          messages: [
            ...(input.instructions.trim()
              ? [{
                  role: "system",
                  content: input.instructions
                }]
              : []),
            {
              role: "user",
              content: input.prompt
            }
          ],
          temperature: 0.7,
          max_tokens: 1024,
          stream: false,
          request_id: requestId
        }),
        signal: AbortSignal.timeout(25000)
      }
    );
  } catch (error) {
    if (
      error instanceof Error &&
      error.name === "TimeoutError"
    ) {
      throw new InferenceServiceError(
        "INFERENCE_TIMEOUT",
        504,
        "The AI inference service timed out."
      );
    }

    throw new InferenceServiceError(
      "INFERENCE_UNAVAILABLE",
      503,
      "The AI inference service is unavailable."
    );
  }

  if (!response.ok) {
    // Do not forward internal gateway/provider error details.
    throw new InferenceServiceError(
      "INFERENCE_PROVIDER_ERROR",
      502,
      "The AI provider could not complete the request."
    );
  }

  let result: unknown;

  try {
    result = await response.json();
  } catch {
    throw new InferenceServiceError(
      "INFERENCE_INVALID_RESPONSE",
      502,
      "The AI inference service returned an invalid response."
    );
  }

  if (
    typeof result !== "object" ||
    result === null
  ) {
    throw new InferenceServiceError(
      "INFERENCE_INVALID_RESPONSE",
      502,
      "The AI inference service returned an invalid response."
    );
  }

  const data = result as Record<string, unknown>;
  const usage = data.usage as Record<string, unknown> | undefined;

  if (
    typeof data.content !== "string" ||
    typeof data.provider !== "string" ||
    typeof data.model !== "string" ||
    !usage ||
    typeof usage.prompt_tokens !== "number" ||
    typeof usage.completion_tokens !== "number" ||
    typeof usage.total_tokens !== "number"
  ) {
    throw new InferenceServiceError(
      "INFERENCE_INVALID_RESPONSE",
      502,
      "The AI inference service returned an incomplete response."
    );
  }

  return {
    id: typeof data.id === "string" ? data.id : requestId,
    model: data.model,
    provider: data.provider,
    content: data.content,
    finish_reason:
      typeof data.finish_reason === "string"
        ? data.finish_reason
        : "stop",
    fallback_used: data.fallback_used === true,
    usage: {
      prompt_tokens: usage.prompt_tokens,
      completion_tokens: usage.completion_tokens,
      total_tokens: usage.total_tokens,
      estimated: usage.estimated !== false
    }
  };
}
