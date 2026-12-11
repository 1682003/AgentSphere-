import {
  afterAll,
  beforeAll,
  afterEach,
  describe,
  expect,
  it,
  vi
} from "vitest";

import request from "supertest";
import { randomUUID } from "node:crypto";
import app from "../src/app";
import { prisma } from "../src/lib/prisma";

const workspaceId = `inference-${randomUUID().slice(0, 12)}`;

let agentId: string;

function successfulGatewayResponse() {
  return new Response(
    JSON.stringify({
      id: "chatcmpl-test-123",
      object: "chat.completion",
      model: "mock-model",
      provider: "mock-primary",
      content: "This is a real gateway integration test response.",
      finish_reason: "stop",
      fallback_used: false,
      usage: {
        prompt_tokens: 20,
        completion_tokens: 12,
        total_tokens: 32,
        estimated: true
      }
    }),
    {
      status: 200,
      headers: { "Content-Type": "application/json" }
    }
  );
}

describe("Assessment 08 AI provider integration", () => {
  beforeAll(async () => {
    await prisma.workspace.create({
      data: {
        id: workspaceId,
        name: "Inference Integration Test"
      }
    });

    const agent = await prisma.agent.create({
      data: {
        workspaceId,
        name: "Inference Test Agent",
        instructions: "Answer clearly and accurately.",
        model: "mock-model",
        status: "active"
      }
    });

    agentId = agent.id;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await prisma.workspace.deleteMany({
      where: { id: workspaceId }
    });

    await prisma.$disconnect();
  });

  it("executes an agent through the inference gateway and persists its output", async () => {
    const fetchMock = vi.fn(async () => successfulGatewayResponse());
    vi.stubGlobal("fetch", fetchMock);

    const response = await request(app)
      .post("/api/v1/executions")
      .set("x-workspace-id", workspaceId)
      .send({
        agentId,
        prompt: "Explain artificial intelligence."
      });

    expect(response.status).toBe(201);
    expect(response.body.success).toBe(true);
    expect(response.body.data.output).toBe(
      "This is a real gateway integration test response."
    );
    expect(response.body.data.status).toBe("completed");

    expect(fetchMock).toHaveBeenCalledTimes(1);

    const requestOptions = fetchMock.mock.calls[0][1] as RequestInit;
    const body = JSON.parse(String(requestOptions.body));

    expect(body.model).toBe("mock-model");
    expect(body.messages).toHaveLength(2);
    expect(body.messages[0].role).toBe("system");
    expect(body.messages[1].content).toBe(
      "Explain artificial intelligence."
    );

    const persisted = await prisma.execution.findFirst({
      where: {
        workspaceId,
        id: response.body.data.id
      }
    });

    expect(persisted).not.toBeNull();
    expect(persisted?.output).toContain("gateway integration test");

    const trace = persisted?.trace as Array<Record<string, unknown>>;

    expect(trace.some(item => item.event === "inference_started")).toBe(true);
    expect(trace.some(item => item.event === "inference_completed")).toBe(true);
  });

  it("does not expose gateway error details and persists failed execution", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(
        JSON.stringify({
          detail: "Sensitive provider information"
        }),
        {
          status: 503,
          headers: { "Content-Type": "application/json" }
        }
      ))
    );

    const response = await request(app)
      .post("/api/v1/executions")
      .set("x-workspace-id", workspaceId)
      .send({
        agentId,
        prompt: "Test provider failure."
      });

    expect(response.status).toBe(502);
    expect(response.body.success).toBe(false);
    expect(response.body.error.code).toBe("INFERENCE_PROVIDER_ERROR");
    expect(JSON.stringify(response.body)).not.toContain(
      "Sensitive provider information"
    );

    expect(response.body.data.status).toBe("failed");

    const persisted = await prisma.execution.findFirst({
      where: {
        id: response.body.data.id,
        workspaceId
      }
    });

    expect(persisted?.status).toBe("failed");
  });

  it("rejects an agent belonging to another workspace", async () => {
    const fetchMock = vi.fn(async () => successfulGatewayResponse());
    vi.stubGlobal("fetch", fetchMock);

    const response = await request(app)
      .post("/api/v1/executions")
      .set("x-workspace-id", "different-workspace")
      .send({
        agentId,
        prompt: "Cross-tenant test."
      });

    expect(response.status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects invalid execution payloads", async () => {
    const response = await request(app)
      .post("/api/v1/executions")
      .set("x-workspace-id", workspaceId)
      .send({
        agentId,
        prompt: ""
      });

    expect(response.status).toBe(400);
  });

  it("rejects unauthenticated execution requests", async () => {
    const response = await request(app)
      .post("/api/v1/executions")
      .send({
        agentId,
        prompt: "Unauthenticated test."
      });

    expect(response.status).toBe(401);
  });
});
