import { prisma } from "../lib/prisma";

export async function ensureWorkspace(workspaceId: string) {
  return prisma.workspace.upsert({
    where: { id: workspaceId },
    create: {
      id: workspaceId,
      name: workspaceId === "agentsphere-demo"
        ? "AgentSphere Demo Workspace"
        : `Workspace ${workspaceId}`,
    },
    update: {},
  });
}

export async function getWorkspace(workspaceId: string) {
  return prisma.workspace.findUnique({
    where: { id: workspaceId },
  });
}

export async function deleteWorkspace(workspaceId: string) {
  return prisma.workspace.deleteMany({
    where: { id: workspaceId },
  });
}
