import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../src/lib/prisma";

const unique = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
const workspaceA = `concurrent_a_${unique}`;
const workspaceB = `concurrent_b_${unique}`;

describe("Assessment 12 - Database concurrency and isolation", () => {
  beforeAll(async () => {
    await prisma.workspace.createMany({
      data: [
        { id: workspaceA, name: "Concurrent Tenant A" },
        { id: workspaceB, name: "Concurrent Tenant B" }
      ]
    });
  });

  afterAll(async () => {
    await prisma.workspace.deleteMany({
      where: {
        id: { in: [workspaceA, workspaceB] }
      }
    });
  });

  it("preserves independent fields during concurrent edits", async () => {
    const agent = await prisma.agent.create({
      data: {
        workspaceId: workspaceA,
        name: "Original Agent",
        instructions: "Original instructions"
      }
    });

    await Promise.all([
      prisma.agent.update({
        where: { id: agent.id },
        data: { name: "Updated Concurrent Name" }
      }),
      prisma.agent.update({
        where: { id: agent.id },
        data: { instructions: "Updated Concurrent Instructions" }
      })
    ]);

    const stored = await prisma.agent.findUnique({
      where: { id: agent.id }
    });

    expect(stored).not.toBeNull();
    expect(stored?.name).toBe("Updated Concurrent Name");
    expect(stored?.instructions).toBe("Updated Concurrent Instructions");
  });

  it("persists multiple simultaneous inserts without losing records", async () => {
    const total = 12;

    const created = await Promise.all(
      Array.from({ length: total }, (_, index) =>
        prisma.agent.create({
          data: {
            workspaceId: workspaceA,
            name: `Concurrent Agent ${index}`,
            instructions: `Concurrent insertion ${index}`
          }
        })
      )
    );

    const stored = await prisma.agent.findMany({
      where: {
        workspaceId: workspaceA,
        id: { in: created.map(agent => agent.id) }
      }
    });

    expect(created).toHaveLength(total);
    expect(stored).toHaveLength(total);
    expect(new Set(stored.map(agent => agent.id)).size).toBe(total);
  });

  it("prevents cross-tenant updates during concurrent operations", async () => {
    const agent = await prisma.agent.create({
      data: {
        workspaceId: workspaceA,
        name: "Tenant A Protected Agent",
        instructions: "Original tenant data"
      }
    });

    const [tenantAUpdate, tenantBUpdate] = await Promise.all([
      prisma.agent.updateMany({
        where: {
          id: agent.id,
          workspaceId: workspaceA
        },
        data: {
          instructions: "Authorized concurrent update"
        }
      }),

      prisma.agent.updateMany({
        where: {
          id: agent.id,
          workspaceId: workspaceB
        },
        data: {
          name: "Unauthorized tenant update"
        }
      })
    ]);

    const stored = await prisma.agent.findUnique({
      where: { id: agent.id }
    });

    expect(tenantAUpdate.count).toBe(1);
    expect(tenantBUpdate.count).toBe(0);
    expect(stored?.workspaceId).toBe(workspaceA);
    expect(stored?.name).toBe("Tenant A Protected Agent");
    expect(stored?.instructions).toBe("Authorized concurrent update");
  });

  it("keeps concurrent tenant reads isolated", async () => {
    await Promise.all([
      prisma.agent.create({
        data: {
          workspaceId: workspaceA,
          name: "Private A",
          instructions: "Tenant A content"
        }
      }),
      prisma.agent.create({
        data: {
          workspaceId: workspaceB,
          name: "Private B",
          instructions: "Tenant B content"
        }
      })
    ]);

    const [tenantARecords, tenantBRecords] = await Promise.all([
      prisma.agent.findMany({
        where: { workspaceId: workspaceA }
      }),
      prisma.agent.findMany({
        where: { workspaceId: workspaceB }
      })
    ]);

    expect(tenantARecords.length).toBeGreaterThan(0);
    expect(tenantBRecords.length).toBeGreaterThan(0);

    expect(
      tenantARecords.every(record => record.workspaceId === workspaceA)
    ).toBe(true);

    expect(
      tenantBRecords.every(record => record.workspaceId === workspaceB)
    ).toBe(true);

    expect(
      tenantARecords.some(record => record.name === "Private B")
    ).toBe(false);

    expect(
      tenantBRecords.some(record => record.name === "Private A")
    ).toBe(false);
  });
});
