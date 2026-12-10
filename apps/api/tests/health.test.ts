import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../src/lib/prisma";
import app from "../src/app";

const workspace = "assessment01";
const headers = { "x-workspace-id": workspace };

describe("AgentSphere API - PostgreSQL integration", () => {
  beforeEach(async () => {
    await prisma.workspace.deleteMany({ where: { id: workspace } });
  });

  it("returns a healthy API and database status", async () => {
    const response = await request(app).get("/api/v1/health");

    expect(response.status).toBe(200);
    expect(response.body.status).toBe("healthy");
    expect(response.body.database).toBe("connected");
  });

  it("rejects requests without workspace context", async () => {
    const response = await request(app).get("/api/v1/agents");

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("AUTHENTICATION_REQUIRED");
  });

  it("creates and lists workspace agents from PostgreSQL", async () => {
    const created = await request(app)
      .post("/api/v1/agents")
      .set(headers)
      .send({
        name: "Support Agent",
        instructions: "Help customers clearly."
      });

    expect(created.status).toBe(201);
    expect(created.body.data.name).toBe("Support Agent");

    const listed = await request(app).get("/api/v1/agents").set(headers);

    expect(listed.status).toBe(200);
    expect(listed.body.data).toHaveLength(1);
    expect(listed.body.data[0].id).toBe(created.body.data.id);

    const persisted = await prisma.agent.findUnique({
      where: { id: created.body.data.id }
    });

    expect(persisted?.workspaceId).toBe(workspace);
  });

  it("rejects invalid agent input", async () => {
    const response = await request(app)
      .post("/api/v1/agents")
      .set(headers)
      .send({ name: "", instructions: "" });

    expect(response.status).toBe(400);
  });

  it("isolates agents between workspaces", async () => {
    const created = await request(app)
      .post("/api/v1/agents")
      .set(headers)
      .send({
        name: "Private Agent",
        instructions: "Private instructions."
      });

    const otherWorkspace = await request(app)
      .get("/api/v1/agents")
      .set({ "x-workspace-id": "anotherworkspace" });

    expect(otherWorkspace.status).toBe(200);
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
      .send({
        name: "Lead qualification",
        steps: [{ type: "agent" }]
      });

    expect(response.status).toBe(201);
    expect(response.body.data.steps).toEqual([{ type: "agent" }]);
  });

  it("creates a tool", async () => {
    const response = await request(app)
      .post("/api/v1/tools")
      .set(headers)
      .send({
        name: "CRM Lookup",
        description: "Look up customer records."
      });

    expect(response.status).toBe(201);
    expect(response.body.data.enabled).toBe(true);
  });

  it("executes an agent and persists its trace", async () => {
    const agent = await request(app)
      .post("/api/v1/agents")
      .set(headers)
      .send({
        name: "Execution Agent",
        instructions: "Answer questions."
      });

    const response = await request(app)
      .post("/api/v1/executions")
      .set(headers)
      .send({
        agentId: agent.body.data.id,
        prompt: "Explain the product."
      });

    expect(response.status).toBe(201);
    expect(response.body.data.trace.length).toBeGreaterThan(0);
    expect(response.body.data.status).toBe("completed");

    const persisted = await prisma.execution.findUnique({
      where: { id: response.body.data.id }
    });

    expect(persisted?.workspaceId).toBe(workspace);
    expect(persisted?.trace).toBeTruthy();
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

  it("updates and deletes only an agent in the current workspace", async () => {
    const created = await request(app)
      .post("/api/v1/agents")
      .set(headers)
      .send({
        name: "Lifecycle Agent",
        instructions: "Test update and delete."
      });

    const updated = await request(app)
      .patch(`/api/v1/agents/${created.body.data.id}`)
      .set(headers)
      .send({ status: "paused" });

    expect(updated.status).toBe(200);
    expect(updated.body.data.status).toBe("paused");

    const deleted = await request(app)
      .delete(`/api/v1/agents/${created.body.data.id}`)
      .set(headers);

    expect(deleted.status).toBe(200);

    const persisted = await prisma.agent.findUnique({
      where: { id: created.body.data.id }
    });

    expect(persisted).toBeNull();
  });
});
