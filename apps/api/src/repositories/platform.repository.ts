import { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "../lib/prisma";

export async function listAgents(workspaceId: string) {
  return prisma.agent.findMany({
    where: { workspaceId },
    orderBy: { createdAt: "desc" }
  });
}

export async function createAgent(data: {
  workspaceId: string;
  name: string;
  instructions: string;
  model: string;
}) {
  return prisma.agent.create({ data });
}

export async function findAgent(workspaceId: string, id: string) {
  return prisma.agent.findFirst({ where: { id, workspaceId } });
}

export async function updateAgent(
  workspaceId: string,
  id: string,
  data: Prisma.AgentUpdateManyMutationInput
) {
  const result = await prisma.agent.updateMany({
    where: { id, workspaceId },
    data
  });

  if (result.count === 0) return null;
  return findAgent(workspaceId, id);
}

export async function deleteAgent(workspaceId: string, id: string) {
  return prisma.agent.deleteMany({ where: { id, workspaceId } });
}

export async function listWorkflows(workspaceId: string) {
  return prisma.workflow.findMany({
    where: { workspaceId },
    orderBy: { createdAt: "desc" }
  });
}

export async function createWorkflow(data: {
  workspaceId: string;
  name: string;
  steps: Prisma.InputJsonValue;
}) {
  return prisma.workflow.create({ data });
}

export async function listTools(workspaceId: string) {
  return prisma.tool.findMany({
    where: { workspaceId },
    orderBy: { createdAt: "desc" }
  });
}

export async function createTool(data: {
  workspaceId: string;
  name: string;
  description: string;
  enabled: boolean;
}) {
  return prisma.tool.create({ data });
}

export async function listKnowledge(workspaceId: string) {
  return prisma.knowledgeDocument.findMany({
    where: { workspaceId },
    orderBy: { createdAt: "desc" }
  });
}

export async function createKnowledge(data: {
  workspaceId: string;
  originalName: string;
  storedName: string;
  mimeType: string;
  size: number;
}) {
  return prisma.knowledgeDocument.create({ data });
}

export async function findKnowledge(workspaceId: string, id: string) {
  return prisma.knowledgeDocument.findFirst({
    where: { id, workspaceId }
  });
}

export async function listExecutions(workspaceId: string) {
  return prisma.execution.findMany({
    where: { workspaceId },
    orderBy: { createdAt: "desc" }
  });
}

export async function createExecution(data: {
  workspaceId: string;
  agentId: string;
  agentName: string;
  prompt: string;
  output: string;
  status: string;
  trace: Prisma.InputJsonValue;
}) {
  return prisma.execution.create({ data });
}

export async function getDashboard(workspaceId: string) {
  const [
    totalAgents,
    activeAgents,
    workflows,
    knowledgeSources,
    executions,
    successfulExecutions,
    failedExecutions,
    recentExecutions
  ] = await Promise.all([
    prisma.agent.count({ where: { workspaceId } }),
    prisma.agent.count({ where: { workspaceId, status: "active" } }),
    prisma.workflow.count({ where: { workspaceId } }),
    prisma.knowledgeDocument.count({ where: { workspaceId } }),
    prisma.execution.count({ where: { workspaceId } }),
    prisma.execution.count({ where: { workspaceId, status: "completed" } }),
    prisma.execution.count({ where: { workspaceId, status: "failed" } }),
    prisma.execution.findMany({
      where: { workspaceId },
      orderBy: { createdAt: "desc" },
      take: 10
    })
  ]);

  return {
    totalAgents,
    activeAgents,
    workflows,
    knowledgeSources,
    executions,
    successfulExecutions,
    failedExecutions,
    recentExecutions
  };
}

// Exposed for integration tests and controlled maintenance tasks.
export async function deleteWorkspaceData(workspaceId: string) {
  return prisma.workspace.deleteMany({ where: { id: workspaceId } });
}

export async function databaseHealth() {
  await prisma.$queryRaw`SELECT 1`;
  return true;
}

export type PlatformDatabase = PrismaClient;
