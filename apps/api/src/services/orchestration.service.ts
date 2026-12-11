import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma";
import {
  getRegisteredTool,
  assertToolInput
} from "./orchestration-tools";
import type {
  OrchestrationStepInput,
  OrchestrationStartInput
} from "../validation/orchestration.schemas";

const MAX_STEPS = 20;
const MAX_PROMPT_LENGTH = 10000;
const MAX_OUTPUT_LENGTH = 50000;
const DEFAULT_TOOL_TIMEOUT_MS = 3000;

type TraceEntry = {
  event: string;
  timestamp: string;
  position?: number;
  detail?: string;
};

function now(): Date {
  return new Date();
}

function safeJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

function appendTrace(
  current: Prisma.JsonValue,
  entry: TraceEntry
): Prisma.InputJsonValue {
  const previous = Array.isArray(current) ? current : [];

  return safeJson([
    ...previous,
    entry
  ]);
}

function resolveTemplates(
  input: Record<string, unknown>,
  prompt: string,
  previous: unknown
): Record<string, unknown> {
  const previousText =
    typeof previous === "string"
      ? previous
      : JSON.stringify(previous ?? "");

  const replacements: Record<string, string> = {
    "{{prompt}}": prompt,
    "{{previous}}": previousText
  };

  function replace(value: unknown): unknown {
    if (typeof value === "string") {
      let output = value;

      for (const [token, replacement] of Object.entries(replacements)) {
        output = output.split(token).join(replacement);
      }

      return output;
    }

    if (Array.isArray(value)) {
      return value.map(replace);
    }

    if (value && typeof value === "object") {
      return Object.fromEntries(
        Object.entries(value as Record<string, unknown>)
          .map(([key, child]) => [key, replace(child)])
      );
    }

    return value;
  }

  return replace(input) as Record<string, unknown>;
}

function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number
): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;

  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error("TOOL_TIMEOUT")),
      timeoutMs
    );
  });

  return Promise.race([promise, timeout]).finally(() => {
    clearTimeout(timer);
  });
}

function toStepInput(value: Prisma.JsonValue): OrchestrationStepInput {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("INVALID_STORED_STEP");
  }

  const type = (value as Record<string, unknown>).type;

  if (type === "approval") {
    return {
      type: "approval",
      input: (
        (value as Record<string, unknown>).input ?? {}
      ) as Record<string, unknown>
    };
  }

  if (type === "tool") {
    return {
      type: "tool",
      toolName: String(
        (value as Record<string, unknown>).toolName ?? ""
      ),
      input: (
        (value as Record<string, unknown>).input ?? {}
      ) as Record<string, unknown>
    };
  }

  throw new Error("INVALID_STORED_STEP_TYPE");
}

async function updateTrace(
  runId: string,
  workspaceId: string,
  event: string,
  position?: number,
  detail?: string
): Promise<void> {
  const run = await prisma.orchestrationRun.findFirst({
    where: { id: runId, workspaceId },
    select: { trace: true }
  });

  if (!run) return;

  await prisma.orchestrationRun.updateMany({
    where: {
      id: runId,
      workspaceId,
      status: { in: ["queued", "running", "paused"] }
    },
    data: {
      trace: appendTrace(run.trace, {
        event,
        timestamp: now().toISOString(),
        ...(position !== undefined ? { position } : {}),
        ...(detail ? { detail: detail.slice(0, 500) } : {})
      })
    }
  });
}

async function getRun(
  workspaceId: string,
  runId: string
) {
  return prisma.orchestrationRun.findFirst({
    where: { id: runId, workspaceId },
    include: {
      steps: { orderBy: { position: "asc" } }
    }
  });
}

async function isCancelled(
  workspaceId: string,
  runId: string
): Promise<boolean> {
  const run = await prisma.orchestrationRun.findFirst({
    where: { id: runId, workspaceId },
    select: { status: true }
  });

  return !run || run.status === "cancelled";
}

async function failRun(
  workspaceId: string,
  runId: string,
  message: string
): Promise<void> {
  const finishedAt = now();

  await prisma.$transaction([
    prisma.orchestrationRun.updateMany({
      where: {
        id: runId,
        workspaceId,
        status: { in: ["queued", "running"] }
      },
      data: {
        status: "failed",
        error: message.slice(0, 2000),
        finishedAt
      }
    }),
    prisma.orchestrationStep.updateMany({
      where: {
        runId,
        status: { in: ["pending", "running"] }
      },
      data: {
        status: "failed",
        error: message.slice(0, 2000),
        finishedAt
      }
    })
  ]);

  await updateTrace(
    runId,
    workspaceId,
    "run_failed",
    undefined,
    message
  );
}

async function executeRun(
  workspaceId: string,
  runId: string
): Promise<void> {
  const claimed = await prisma.orchestrationRun.updateMany({
    where: {
      id: runId,
      workspaceId,
      status: "queued"
    },
    data: {
      status: "running",
      startedAt: now(),
      error: null
    }
  });

  if (claimed.count === 0) {
    return;
  }

  await updateTrace(runId, workspaceId, "run_started");

  try {
    const run = await getRun(workspaceId, runId);

    if (!run) {
      throw new Error("RUN_NOT_FOUND");
    }

    let previousOutput: unknown = null;

    for (const storedStep of run.steps) {
      if (await isCancelled(workspaceId, runId)) {
        return;
      }

      // Critical resume behavior: never execute completed steps again.
      if (
        storedStep.status === "completed" ||
        storedStep.status === "approved"
      ) {
        if (storedStep.output !== null) {
          previousOutput = storedStep.output;
        }
        continue;
      }

      if (storedStep.status !== "pending") {
        throw new Error(
          `STEP_NOT_RECOVERABLE: ${storedStep.position}`
        );
      }

      const step = toStepInput(storedStep.input);

      if (step.type === "approval") {
        await prisma.orchestrationStep.updateMany({
          where: {
            id: storedStep.id,
            runId,
            status: "pending"
          },
          data: {
            status: "waiting_approval",
            startedAt: now()
          }
        });

        await prisma.orchestrationRun.updateMany({
          where: {
            id: runId,
            workspaceId,
            status: "running"
          },
          data: {
            status: "paused",
            currentStep: storedStep.position
          }
        });

        await updateTrace(
          runId,
          workspaceId,
          "approval_required",
          storedStep.position
        );

        return;
      }

      const tool = getRegisteredTool(step.toolName);

      if (!tool) {
        throw new Error(`TOOL_NOT_REGISTERED: ${step.toolName}`);
      }

      // Workspace-level registration is an additional authorization layer.
      const registered = await prisma.tool.findFirst({
        where: {
          workspaceId,
          name: step.toolName,
          enabled: true
        },
        select: { id: true }
      });

      if (!registered) {
        throw new Error(`TOOL_NOT_AUTHORIZED: ${step.toolName}`);
      }

      const input = resolveTemplates(
        step.input,
        run.prompt,
        previousOutput
      );

      const validatedInput = assertToolInput(tool, input);

      const claimedStep = await prisma.orchestrationStep.updateMany({
        where: {
          id: storedStep.id,
          runId,
          status: "pending"
        },
        data: {
          status: "running",
          startedAt: now(),
          error: null
        }
      });

      if (claimedStep.count !== 1) {
        throw new Error(
          `STEP_CLAIM_FAILED: ${storedStep.position}`
        );
      }

      await updateTrace(
        runId,
        workspaceId,
        "tool_started",
        storedStep.position,
        step.toolName
      );

      const output = await withTimeout(
        tool.execute(validatedInput, {
          workspaceId,
          runId,
          stepPosition: storedStep.position,
          idempotencyKey: `${runId}:${storedStep.position}`
        }),
        Math.min(tool.timeoutMs, DEFAULT_TOOL_TIMEOUT_MS)
      );

      if (await isCancelled(workspaceId, runId)) {
        return;
      }

      const serialized = JSON.stringify(output);

      if (serialized.length > MAX_OUTPUT_LENGTH) {
        throw new Error("TOOL_OUTPUT_TOO_LARGE");
      }

      const saved = await prisma.orchestrationStep.updateMany({
        where: {
          id: storedStep.id,
          runId,
          status: "running"
        },
        data: {
          status: "completed",
          output: safeJson(output),
          finishedAt: now()
        }
      });

      if (saved.count !== 1) {
        throw new Error("STEP_COMPLETION_CONFLICT");
      }

      previousOutput = output;

      await prisma.orchestrationRun.updateMany({
        where: {
          id: runId,
          workspaceId,
          status: "running"
        },
        data: {
          currentStep: storedStep.position + 1,
          output: safeJson(output)
        }
      });

      await updateTrace(
        runId,
        workspaceId,
        "tool_completed",
        storedStep.position,
        step.toolName
      );

      // Yield so cancellation requests can be processed between steps.
      await new Promise(resolve => setTimeout(resolve, 0));
    }

    if (await isCancelled(workspaceId, runId)) {
      return;
    }

    await prisma.orchestrationRun.updateMany({
      where: {
        id: runId,
        workspaceId,
        status: "running"
      },
      data: {
        status: "completed",
        finishedAt: now()
      }
    });

    await updateTrace(runId, workspaceId, "run_completed");
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "ORCHESTRATION_FAILED";

    await failRun(workspaceId, runId, message);
  }
}

export async function startOrchestration(
  workspaceId: string,
  input: OrchestrationStartInput,
  idempotencyKey?: string
) {
  if (input.prompt.length > MAX_PROMPT_LENGTH) {
    throw new Error("PROMPT_TOO_LARGE");
  }

  if (idempotencyKey) {
    const existing = await prisma.orchestrationRun.findFirst({
      where: { workspaceId, idempotencyKey },
      include: {
        steps: { orderBy: { position: "asc" } }
      }
    });

    if (existing) return existing;
  }

  if (input.agentId) {
    const agent = await prisma.agent.findFirst({
      where: {
        id: input.agentId,
        workspaceId,
        status: "active"
      },
      select: { id: true }
    });

    if (!agent) throw new Error("AGENT_NOT_FOUND");
  }

  let steps: OrchestrationStepInput[];

  if (input.workflowId) {
    const workflow = await prisma.workflow.findFirst({
      where: {
        id: input.workflowId,
        workspaceId,
        status: { not: "archived" }
      },
      select: { steps: true }
    });

    if (!workflow) throw new Error("WORKFLOW_NOT_FOUND");

    if (!Array.isArray(workflow.steps)) {
      throw new Error("WORKFLOW_STEPS_INVALID");
    }

    steps = workflow.steps.map(value => {
      if (!value || typeof value !== "object" || Array.isArray(value)) {
        throw new Error("WORKFLOW_STEPS_INVALID");
      }

      const object = value as Record<string, unknown>;
      const parsed = object.type === "approval"
        ? {
            type: "approval" as const,
            input: (
              object.input && typeof object.input === "object"
                ? object.input
                : {}
            ) as Record<string, unknown>
          }
        : {
            type: "tool" as const,
            toolName: String(object.toolName ?? ""),
            input: (
              object.input && typeof object.input === "object"
                ? object.input
                : {}
            ) as Record<string, unknown>
          };

      return parsed;
    });
  } else {
    steps = input.steps ?? [];
  }

  if (steps.length < 1 || steps.length > MAX_STEPS) {
    throw new Error("STEP_LIMIT_EXCEEDED");
  }

  for (const step of steps) {
    if (step.type === "tool" && !getRegisteredTool(step.toolName)) {
      throw new Error(`TOOL_NOT_REGISTERED: ${step.toolName}`);
    }
  }

  try {
    const run = await prisma.orchestrationRun.create({
      data: {
        workspaceId,
        agentId: input.agentId,
        workflowId: input.workflowId,
        idempotencyKey,
        prompt: input.prompt,
        status: "queued",
        trace: safeJson([{
          event: "run_created",
          timestamp: now().toISOString()
        }]),
        steps: {
          create: steps.map((step, position) => ({
            position,
            type: step.type,
            toolName: step.type === "tool" ? step.toolName : null,
            input: safeJson(step)
          }))
        }
      },
      include: {
        steps: { orderBy: { position: "asc" } }
      }
    });

    await executeRun(workspaceId, run.id);

    return getRun(workspaceId, run.id);
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002" &&
      idempotencyKey
    ) {
      return getRunByIdempotencyKey(workspaceId, idempotencyKey);
    }

    throw error;
  }
}

async function getRunByIdempotencyKey(
  workspaceId: string,
  idempotencyKey: string
) {
  return prisma.orchestrationRun.findFirst({
    where: { workspaceId, idempotencyKey },
    include: {
      steps: { orderBy: { position: "asc" } }
    }
  });
}

export async function listOrchestrations(workspaceId: string) {
  return prisma.orchestrationRun.findMany({
    where: { workspaceId },
    orderBy: { createdAt: "desc" },
    take: 100,
    include: {
      steps: { orderBy: { position: "asc" } }
    }
  });
}

export async function getOrchestration(
  workspaceId: string,
  runId: string
) {
  return getRun(workspaceId, runId);
}

export async function approveOrchestration(
  workspaceId: string,
  runId: string,
  approved: boolean,
  comment?: string
) {
  const run = await getRun(workspaceId, runId);

  if (!run || run.status !== "paused") {
    return null;
  }

  const waitingStep = run.steps.find(
    step => step.status === "waiting_approval"
  );

  if (!waitingStep) return null;

  if (!approved) {
    await prisma.$transaction([
      prisma.orchestrationStep.updateMany({
        where: {
          id: waitingStep.id,
          runId,
          status: "waiting_approval"
        },
        data: {
          status: "rejected",
          error: (comment || "Approval rejected.").slice(0, 2000),
          finishedAt: now()
        }
      }),
      prisma.orchestrationRun.updateMany({
        where: {
          id: runId,
          workspaceId,
          status: "paused"
        },
        data: {
          status: "failed",
          error: "HUMAN_APPROVAL_REJECTED",
          finishedAt: now()
        }
      })
    ]);

    await updateTrace(
      runId,
      workspaceId,
      "approval_rejected",
      waitingStep.position
    );

    return getRun(workspaceId, runId);
  }

  const result = await prisma.$transaction(async tx => {
    const claimed = await tx.orchestrationRun.updateMany({
      where: {
        id: runId,
        workspaceId,
        status: "paused"
      },
      data: {
        status: "queued",
        error: null
      }
    });

    if (claimed.count !== 1) return false;

    const approvedStep = await tx.orchestrationStep.updateMany({
      where: {
        id: waitingStep.id,
        runId,
        status: "waiting_approval"
      },
      data: {
        status: "approved",
        output: safeJson({
          approved: true,
          comment: comment ?? null
        }),
        finishedAt: now()
      }
    });

    return approvedStep.count === 1;
  });

  if (!result) return null;

  await updateTrace(
    runId,
    workspaceId,
    "approval_granted",
    waitingStep.position
  );

  await executeRun(workspaceId, runId);

  return getRun(workspaceId, runId);
}

export async function cancelOrchestration(
  workspaceId: string,
  runId: string
) {
  const result = await prisma.orchestrationRun.updateMany({
    where: {
      id: runId,
      workspaceId,
      status: { in: ["queued", "running", "paused"] }
    },
    data: {
      status: "cancelled",
      error: "Cancelled by user.",
      finishedAt: now()
    }
  });

  if (result.count === 0) return null;

  await prisma.orchestrationStep.updateMany({
    where: {
      runId,
      status: { in: ["pending", "running", "waiting_approval"] }
    },
    data: {
      status: "cancelled",
      error: "Parent run cancelled.",
      finishedAt: now()
    }
  });

  await updateTrace(runId, workspaceId, "run_cancelled");

  return getRun(workspaceId, runId);
}
