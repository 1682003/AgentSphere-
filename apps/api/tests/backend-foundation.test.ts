import request from "supertest";
import { describe, expect, it } from "vitest";
import app from "../src/app";
import { prisma } from "../src/lib/prisma";
import { beforeEach } from "vitest";

const headers = {
  "x-workspace-id": "assessment02"
};

describe("Assessment 02 - Backend foundation", () => {
  beforeEach(async () => {
    await prisma.workspace.deleteMany({ where: { id: "assessment02" } });
  });
  it("generates a request ID for API requests", async () => {
    const response = await request(app)
      .get("/api/v1/health");

    expect(response.status).toBe(200);
    expect(response.headers["x-request-id"]).toBeTruthy();
  });

  it("preserves a valid incoming request ID", async () => {
    const response = await request(app)
      .get("/api/v1/health")
      .set("x-request-id", "assessment02-test-001");

    expect(response.status).toBe(200);
    expect(response.headers["x-request-id"]).toBe("assessment02-test-001");
  });

  it("replaces an invalid incoming request ID", async () => {
    const response = await request(app)
      .get("/api/v1/health")
      .set("x-request-id", "invalid request id with spaces");

    expect(response.status).toBe(200);
    expect(response.headers["x-request-id"]).not.toBe(
      "invalid request id with spaces"
    );
  });

  it("rejects an agent with an empty name", async () => {
    const response = await request(app)
      .post("/api/v1/agents")
      .set(headers)
      .send({
        name: "",
        instructions: "Valid instructions"
      });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
    expect(response.body.requestId).toBeTruthy();
  });

  it("rejects an agent with instructions beyond the boundary", async () => {
    const response = await request(app)
      .post("/api/v1/agents")
      .set(headers)
      .send({
        name: "Boundary Agent",
        instructions: "x".repeat(10001)
      });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("accepts an agent at the instruction length boundary", async () => {
    const response = await request(app)
      .post("/api/v1/agents")
      .set(headers)
      .send({
        name: "Boundary Agent",
        instructions: "x".repeat(10000)
      });

    expect(response.status).toBe(201);
  });

  it("rejects an invalid agent status", async () => {
    const created = await request(app)
      .post("/api/v1/agents")
      .set(headers)
      .send({
        name: "Status Agent",
        instructions: "Test status validation."
      });

    const response = await request(app)
      .patch(`/api/v1/agents/${created.body.data.id}`)
      .set(headers)
      .send({ status: "deleted" });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("rejects a workflow with more than 50 steps", async () => {
    const response = await request(app)
      .post("/api/v1/workflows")
      .set(headers)
      .send({
        name: "Oversized Workflow",
        steps: Array.from({ length: 51 }, () => ({ type: "agent" }))
      });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("rejects an execution with an invalid agent ID format", async () => {
    const response = await request(app)
      .post("/api/v1/executions")
      .set(headers)
      .send({
        agentId: "not-a-uuid",
        prompt: "Run this prompt."
      });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("returns rate limit headers", async () => {
    const response = await request(app)
      .get("/api/v1/agents")
      .set(headers);

    expect(response.status).toBe(200);
    expect(response.headers["x-ratelimit-limit"]).toBe("120");
    expect(response.headers["x-ratelimit-remaining"]).toBeTruthy();
  });
});
