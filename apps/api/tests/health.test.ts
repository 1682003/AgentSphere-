import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import app from "../src/app";

const workspace = "assessment01";
const headers = { "x-workspace-id": workspace };

describe("AgentSphere Assessment 01 API", () => {
  beforeEach(() => {
    const file = path.resolve(process.cwd(), "../../data/agentsphere.json");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({
      agents: [],
      workflows: [],
      tools: [],
      knowledge: [],
      executions: []
    }));
  });

  it("returns a healthy API status", async () => {
    const response = await request(app).get("/api/v1/health");
    expect(response.status).toBe(200);
    expect(response.body.data).toBeUndefined();
    expect(response.body.status).toBe("healthy");
  });

  it("rejects requests without workspace context", async () => {
    const response = await request(app).get("/api/v1/agents");
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("WORKSPACE_REQUIRED");
  });

  it("creates and lists workspace agents", async () => {
    const created = await request(app)
      .post("/api/v1/agents")
      .set(headers)
      .send({ name: "Support Agent", instructions: "Help customers clearly." });

    expect(created.status).toBe(201);
    expect(created.body.data.name).toBe("Support Agent");

    const listed = await request(app).get("/api/v1/agents").set(headers);
    expect(listed.body.data).toHaveLength(1);
  });

  it("rejects invalid agent input", async () => {
    const response = await request(app)
      .post("/api/v1/agents")
      .set(headers)
      .send({ name: "", instructions: "" });

    expect(response.status).toBe(400);
  });

  it("does not expose another workspace agent", async () => {
    const created = await request(app)
      .post("/api/v1/agents")
      .set(headers)
      .send({ name: "Private Agent", instructions: "Private instructions." });

    const otherWorkspace = await request(app)
      .get("/api/v1/agents")
      .set({ "x-workspace-id": "anotherworkspace" });

    expect(otherWorkspace.body.data).toHaveLength(0);

    const inaccessible = await request(app)
      .patch(`/api/v1/agents/${created.body.data.id}`)
      .set({ "x-workspace-id": "anotherworkspace" })
      .send({ status: "paused" });

    expect(inaccessible.status).toBe(404);
  });

  it("creates a workflow", async () => {
    const response = await request(app)
      .post("/api/v1/workflows")
      .set(headers)
      .send({ name: "Lead qualification", steps: [{ type: "agent" }] });

    expect(response.status).toBe(201);
  });

  it("creates a tool", async () => {
    const response = await request(app)
      .post("/api/v1/tools")
      .set(headers)
      .send({ name: "CRM Lookup", description: "Look up customer records." });

    expect(response.status).toBe(201);
  });

  it("executes an agent and records a trace", async () => {
    const agent = await request(app)
      .post("/api/v1/agents")
      .set(headers)
      .send({ name: "Execution Agent", instructions: "Answer questions." });

    const response = await request(app)
      .post("/api/v1/executions")
      .set(headers)
      .send({ agentId: agent.body.data.id, prompt: "Explain the product." });

    expect(response.status).toBe(201);
    expect(response.body.data.trace.length).toBeGreaterThan(0);
    expect(response.body.data.status).toBe("completed");
  });

  it("rejects empty execution prompts", async () => {
    const response = await request(app)
      .post("/api/v1/executions")
      .set(headers)
      .send({ prompt: "", agentId: "missing" });

    expect(response.status).toBe(400);
  });

  it("returns workspace usage metrics", async () => {
    const response = await request(app)
      .get("/api/v1/dashboard")
      .set(headers);

    expect(response.status).toBe(200);
    expect(response.body.data).toHaveProperty("totalAgents");
    expect(response.body.data).toHaveProperty("executions");
  });
});
