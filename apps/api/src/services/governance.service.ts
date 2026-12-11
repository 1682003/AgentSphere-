import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma";

export function stableJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(stableJson).join(",")}]`;
  }

  if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record).sort();

    return `{${keys.map((key) =>
      `${JSON.stringify(key)}:${stableJson(record[key])}`
    ).join(",")}}`;
  }

  return JSON.stringify(value) ?? "null";
}

export function sha256(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export function hashJson(value: unknown): string {
  return sha256(stableJson(value));
}

export async function listPromptVersions(workspaceId: string) {
  return prisma.promptVersion.findMany({
    where: { workspaceId },
    include: {
      approvals: {
        orderBy: { createdAt: "desc" }
      }
    },
    orderBy: [
      { promptKey: "asc" },
      { version: "desc" }
    ]
  });
}

export async function createPromptVersion(
  workspaceId: string,
  promptKey: string,
  content: string,
  createdById: string
) {
  const latest = await prisma.promptVersion.findFirst({
    where: { workspaceId, promptKey },
    orderBy: { version: "desc" },
    select: { version: true }
  });

  const version = (latest?.version ?? 0) + 1;

  return prisma.promptVersion.create({
    data: {
      workspaceId,
      promptKey,
      version,
      content,
      sha256: sha256(content),
      createdById
    }
  });
}

export async function approvePromptVersion(
  workspaceId: string,
  promptKey: string,
  version: number,
  reviewerId: string,
  decision: "approved" | "rejected",
  comment?: string
) {
  const prompt = await prisma.promptVersion.findUnique({
    where: {
      workspaceId_promptKey_version: {
        workspaceId,
        promptKey,
        version
      }
    }
  });

  if (!prompt) {
    throw new Error("PROMPT_VERSION_NOT_FOUND");
  }

  if (prompt.createdById === reviewerId) {
    throw new Error("SELF_APPROVAL_NOT_ALLOWED");
  }

  return prisma.promptApproval.create({
    data: {
      workspaceId,
      promptVersionId: prompt.id,
      reviewerId,
      decision,
      comment
    }
  });
}

export async function listToolSchemaVersions(workspaceId: string) {
  return prisma.toolSchemaVersion.findMany({
    where: { workspaceId },
    orderBy: [
      { toolName: "asc" },
      { version: "desc" }
    ]
  });
}

export async function createToolSchemaVersion(
  workspaceId: string,
  toolName: string,
  schema: Prisma.InputJsonValue,
  createdById: string
) {
  const latest = await prisma.toolSchemaVersion.findFirst({
    where: { workspaceId, toolName },
    orderBy: { version: "desc" },
    select: { version: true }
  });

  const version = (latest?.version ?? 0) + 1;

  return prisma.toolSchemaVersion.create({
    data: {
      workspaceId,
      toolName,
      version,
      schema,
      sha256: hashJson(schema),
      createdById
    }
  });
}

export async function listReleaseManifests(workspaceId: string) {
  return prisma.releaseManifest.findMany({
    where: { workspaceId },
    orderBy: { createdAt: "desc" }
  });
}

export async function createReleaseManifest(
  workspaceId: string,
  commitSha: string,
  createdById: string
) {
  const existing = await prisma.releaseManifest.findUnique({
    where: {
      workspaceId_commitSha: {
        workspaceId,
        commitSha
      }
    }
  });

  if (existing) {
    return existing;
  }

  const promptVersions = await prisma.promptVersion.findMany({
    where: { workspaceId },
    include: { approvals: true },
    orderBy: [
      { promptKey: "asc" },
      { version: "desc" }
    ]
  });

  const latestPrompts = new Map<string, typeof promptVersions[number]>();

  for (const prompt of promptVersions) {
    if (!latestPrompts.has(prompt.promptKey)) {
      latestPrompts.set(prompt.promptKey, prompt);
    }
  }

  const promptEntries = [...latestPrompts.values()].map((prompt) => {
    const approved = prompt.approvals.some(
      (approval) => approval.decision === "approved"
    );

    if (!approved) {
      throw new Error(`PROMPT_APPROVAL_REQUIRED:${prompt.promptKey}`);
    }

    return {
      key: prompt.promptKey,
      version: prompt.version,
      sha256: prompt.sha256
    };
  });

  const toolVersions = await prisma.toolSchemaVersion.findMany({
    where: { workspaceId },
    orderBy: [
      { toolName: "asc" },
      { version: "desc" }
    ]
  });

  const latestTools = new Map<string, typeof toolVersions[number]>();

  for (const tool of toolVersions) {
    if (!latestTools.has(tool.toolName)) {
      latestTools.set(tool.toolName, tool);
    }
  }

  const toolEntries = [...latestTools.values()].map((tool) => ({
    name: tool.toolName,
    version: tool.version,
    sha256: tool.sha256
  }));

  const manifest = {
    format: "agentsphere-release-manifest-v1",
    commitSha,
    prompts: promptEntries,
    toolSchemas: toolEntries
  };

  const manifestHash = hashJson(manifest);

  return prisma.releaseManifest.create({
    data: {
      workspaceId,
      commitSha,
      manifest: manifest as Prisma.InputJsonValue,
      sha256: manifestHash,
      createdById
    }
  });
}
