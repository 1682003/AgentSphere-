import { describe, expect, it } from "vitest";
import { prisma } from "../src/lib/prisma";
import request from "supertest";
import app from "../src/app";

const unique = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
const workspaceA = `dbtest_a_${unique}`;
const workspaceB = `dbtest_b_${unique}`;

describe("Assessment 03 - Database architecture", () => {
  it("persists workspace and agent records in PostgreSQL", async () => {
    const response = await request(app)
      .post("/api/v1/agents")
      .set({ "x-workspace-id": workspaceA })
      .send({
        name: "Persistent Agent",
        instructions: "Verify durable storage."
      });

    expect(response.status).toBe(201);

    const stored = await prisma.agent.findUnique({
      where: { id: response.body.data.id }
    });

    expect(stored).not.toBeNull();
    expect(stored?.workspaceId).toBe(workspaceA);
  });

  it("prevents cross-workspace reads", async () => {
    await prisma.workspace.upsert({
      where: { id: workspaceA },
      create: { id: workspaceA, name: "Tenant A" },
      update: {}
    });

    await prisma.workspace.upsert({
      where: { id: workspaceB },
      create: { id: workspaceB, name: "Tenant B" },
      update: {}
    });

    await prisma.agent.create({
      data: {
        workspaceId: workspaceA,
        name: "Tenant A Agent",
        instructions: "Private data."
      }
    });

    const response = await request(app)
      .get("/api/v1/agents")
      .set({ "x-workspace-id": workspaceB });

    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(0);
  });

  it("prevents cross-workspace updates and deletes", async () => {
    const agent = await prisma.agent.create({
      data: {
        workspaceId: workspaceA,
        name: "Protected Agent",
        instructions: "Do not modify from another tenant."
      }
    });

    const update = await request(app)
      .patch(`/api/v1/agents/${agent.id}`)
      .set({ "x-workspace-id": workspaceB })
      .send({ status: "paused" });

    expect(update.status).toBe(404);

    const deletion = await request(app)
      .delete(`/api/v1/agents/${agent.id}`)
      .set({ "x-workspace-id": workspaceB });

    expect(deletion.status).toBe(404);

    const unchanged = await prisma.agent.findUnique({
      where: { id: agent.id }
    });

    expect(unchanged?.status).toBe("active");
  });

  it("enforces workspace foreign keys", async () => {
    await expect(
      prisma.agent.create({
        data: {
          workspaceId: `missing_${unique}`,
          name: "Invalid Agent",
          instructions: "This should fail."
        }
      })
    ).rejects.toMatchObject({ code: "P2003" });
  });

  it("persists workflow JSON steps", async () => {
    const workflow = await prisma.workflow.create({
      data: {
        workspaceId: workspaceA,
        name: "JSON Workflow",
        steps: [
          { type: "agent", config: { retries: 3 } },
          { type: "condition", expression: "score > 10" }
        ]
      }
    });

    const stored = await prisma.workflow.findUnique({
      where: { id: workflow.id }
    });

    expect(stored?.steps).toEqual([
      { type: "agent", config: { retries: 3 } },
      { type: "condition", expression: "score > 10" }
    ]);
  });

  it("cascades workspace deletion to tenant records", async () => {
    const workspace = `cascade_${unique}`;

    await prisma.workspace.create({
      data: { id: workspace, name: "Cascade Test" }
    });

    const agent = await prisma.agent.create({
      data: {
        workspaceId: workspace,
        name: "Cascade Agent",
        instructions: "Delete with workspace."
      }
    });

    await prisma.workspace.delete({ where: { id: workspace } });

    const stored = await prisma.agent.findUnique({
      where: { id: agent.id }
    });

    expect(stored).toBeNull();
  });

  it("persists knowledge document metadata and isolates it by workspace", async () => {
    const document = await prisma.knowledgeDocument.create({
      data: {
        workspaceId: workspaceA,
        originalName: "architecture.txt",
        storedName: `stored_${unique}.txt`,
        mimeType: "text/plain",
        size: 128
      }
    });

    const tenantA = await prisma.knowledgeDocument.findMany({
      where: { workspaceId: workspaceA }
    });

    const tenantB = await prisma.knowledgeDocument.findMany({
      where: { workspaceId: workspaceB }
    });

    expect(tenantA.some(item => item.id === document.id)).toBe(true);
    expect(tenantB.some(item => item.id === document.id)).toBe(false);
  });
});
