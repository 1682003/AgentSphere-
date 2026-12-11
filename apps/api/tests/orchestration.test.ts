import { beforeAll, afterAll, describe, expect, it } from "vitest";
import request from "supertest";
import { randomUUID } from "node:crypto";
import app from "../src/app";
import { prisma } from "../src/lib/prisma";

const workspaceA = `orch-a-${randomUUID().slice(0, 8)}`;
const workspaceB = `orch-b-${randomUUID().slice(0, 8)}`;

let agentId: string;

async function registerTools(workspaceId: string) {
  for (const name of [
    "text.uppercase",
    "text.concat",
    "math.sum"
  ]) {
    await prisma.tool.create({
      data: {
        workspaceId,
        name,
        description: "Assessment 07 test tool",
        enabled: true
      }
    });
  }
}

describe("Assessment 07 orchestration engine", () => {
  beforeAll(async () => {
    await prisma.workspace.createMany({
      data: [
        { id: workspaceA, name: "Orchestration Test A" },
        { id: workspaceB, name: "Orchestration Test B" }
      ]
    });

    await registerTools(workspaceA);
    await registerTools(workspaceB);

    const agent = await prisma.agent.create({
      data: {
        workspaceId: workspaceA,
        name: "Orchestration Test Agent",
        instructions: "Deterministic test agent",
        model: "mock-model",
        status: "active"
      }
    });

    agentId = agent.id;
  });

  afterAll(async () => {
    await prisma.workspace.deleteMany({
      where: {
        id: { in: [workspaceA, workspaceB] }
      }
    });

    await prisma.$disconnect();
  });

  it("executes sequential tools and persists outputs", async () => {
    const response = await request(app)
      .post("/api/v1/orchestrations")
      .set("x-workspace-id", workspaceA)
      .send({
        agentId,
        prompt: "hello agentsphere",
        steps: [
          {
            type: "tool",
            toolName: "text.uppercase",
            input: { text: "{{prompt}}" }
          },
          {
            type: "tool",
            toolName: "text.concat",
            input: {
              values: ["Result: ", "{{previous}}"]
            }
          }
        ]
      });

    expect(response.status).toBe(201);
    expect(response.body.data.status).toBe("completed");
    expect(response.body.data.steps).toHaveLength(2);
    expect(response.body.data.steps[0].status).toBe("completed");
    expect(response.body.data.steps[1].status).toBe("completed");
    expect(response.body.data.steps[0].output.text).toBe(
      "HELLO AGENTSPHERE"
    );
    expect(response.body.data.steps[1].output.text).toBe(
      "Result: {\"text\":\"HELLO AGENTSPHERE\"}"
    );
  });

  it("pauses for approval and resumes without repeating completed steps", async () => {
    const started = await request(app)
      .post("/api/v1/orchestrations")
      .set("x-workspace-id", workspaceA)
      .send({
        prompt: "approval test",
        steps: [
          {
            type: "tool",
            toolName: "text.uppercase",
            input: { text: "before approval" }
          },
          {
            type: "approval",
            input: {}
          },
          {
            type: "tool",
            toolName: "math.sum",
            input: { numbers: [10, 20, 30] }
          }
        ]
      });

    expect(started.status).toBe(201);
    expect(started.body.data.status).toBe("paused");

    const runId = started.body.data.id;

    const approved = await request(app)
      .post(`/api/v1/orchestrations/${runId}/approval`)
      .set("x-workspace-id", workspaceA)
      .send({ approved: true, comment: "Reviewed." });

    expect(approved.status).toBe(200);
    expect(approved.body.data.status).toBe("completed");

    const steps = approved.body.data.steps;

    expect(steps[0].status).toBe("completed");
    expect(steps[1].status).toBe("approved");
    expect(steps[2].status).toBe("completed");

    expect(steps[0].output.text).toBe("BEFORE APPROVAL");
    expect(steps[2].output.result).toBe(60);
  });

  it("rejects unregistered tools", async () => {
    const response = await request(app)
      .post("/api/v1/orchestrations")
      .set("x-workspace-id", workspaceA)
      .send({
        prompt: "invalid tool",
        steps: [
          {
            type: "tool",
            toolName: "system.shell",
            input: {}
          }
        ]
      });

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
  });

  it("rejects a tool that is not enabled for the workspace", async () => {
    const response = await request(app)
      .post("/api/v1/orchestrations")
      .set("x-workspace-id", workspaceA)
      .send({
        prompt: "disabled tool",
        steps: [
          {
            type: "tool",
            toolName: "math.sum",
            input: { numbers: [1, 2] }
          }
        ]
      });

    // This test disables the tool first.
    await prisma.tool.updateMany({
      where: {
        workspaceId: workspaceA,
        name: "math.sum"
      },
      data: { enabled: false }
    });

    const second = await request(app)
      .post("/api/v1/orchestrations")
      .set("x-workspace-id", workspaceA)
      .send({
        prompt: "disabled tool",
        steps: [
          {
            type: "tool",
            toolName: "math.sum",
            input: { numbers: [1, 2] }
          }
        ]
      });

    expect(response.status).toBe(201);
    expect(second.status).toBe(201);
    expect(second.body.data.status).toBe("failed");

    await prisma.tool.updateMany({
      where: {
        workspaceId: workspaceA,
        name: "math.sum"
      },
      data: { enabled: true }
    });
  });

  it("prevents cross-workspace run access", async () => {
    const created = await request(app)
      .post("/api/v1/orchestrations")
      .set("x-workspace-id", workspaceA)
      .send({
        prompt: "tenant test",
        steps: [
          {
            type: "tool",
            toolName: "text.uppercase",
            input: { text: "private" }
          }
        ]
      });

    const runId = created.body.data.id;

    const response = await request(app)
      .get(`/api/v1/orchestrations/${runId}`)
      .set("x-workspace-id", workspaceB);

    expect(response.status).toBe(404);
  });

  it("rejects unauthenticated requests", async () => {
    const response = await request(app)
      .get("/api/v1/orchestrations");

    expect(response.status).toBe(401);
  });

  it("rejects invalid orchestration payloads", async () => {
    const response = await request(app)
      .post("/api/v1/orchestrations")
      .set("x-workspace-id", workspaceA)
      .send({
        prompt: "",
        steps: []
      });

    expect(response.status).toBe(400);
  });

  it("supports idempotency keys", async () => {
    const key = `orch-test-${randomUUID()}`;

    const payload = {
      prompt: "idempotent test",
      steps: [
        {
          type: "tool",
          toolName: "math.sum",
          input: { numbers: [5, 5] }
        }
      ]
    };

    const first = await request(app)
      .post("/api/v1/orchestrations")
      .set("x-workspace-id", workspaceA)
      .set("Idempotency-Key", key)
      .send(payload);

    const second = await request(app)
      .post("/api/v1/orchestrations")
      .set("x-workspace-id", workspaceA)
      .set("Idempotency-Key", key)
      .send(payload);

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(second.body.data.id).toBe(first.body.data.id);
  });

  it("cancels a paused orchestration", async () => {
    const started = await request(app)
      .post("/api/v1/orchestrations")
      .set("x-workspace-id", workspaceA)
      .send({
        prompt: "cancel test",
        steps: [
          { type: "approval", input: {} }
        ]
      });

    expect(started.body.data.status).toBe("paused");

    const cancelled = await request(app)
      .post(`/api/v1/orchestrations/${started.body.data.id}/cancel`)
      .set("x-workspace-id", workspaceA)
      .send({});

    expect(cancelled.status).toBe(200);
    expect(cancelled.body.data.status).toBe("cancelled");
  });
});
