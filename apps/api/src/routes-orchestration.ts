import express from "express";
import { z } from "zod";
import { requireRole } from "./middleware/auth";
import {
  orchestrationStartSchema,
  orchestrationApprovalSchema
} from "./validation/orchestration.schemas";
import {
  startOrchestration,
  listOrchestrations,
  getOrchestration,
  approveOrchestration,
  cancelOrchestration
} from "./services/orchestration.service";
import { listRegisteredTools } from "./services/orchestration-tools";

const router = express.Router();

function asyncRoute(
  handler: (
    req: express.Request,
    res: express.Response
  ) => Promise<unknown>
): express.RequestHandler {
  return (req, res, next) => {
    Promise.resolve(handler(req, res)).catch(next);
  };
}

function workspace(res: express.Response): string {
  return res.locals.workspaceId as string;
}

function validId(value: string): boolean {
  return z.string().uuid().safeParse(value).success;
}

router.get("/tools", (_req, res) => {
  res.json({
    success: true,
    data: listRegisteredTools()
  });
});

router.get("/", asyncRoute(async (_req, res) => {
  const data = await listOrchestrations(workspace(res));

  res.json({ success: true, data });
}));

router.post(
  "/",
  requireRole("owner", "admin"),
  asyncRoute(async (req, res) => {
    const parsed = orchestrationStartSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid orchestration request.",
          details: parsed.error.issues
        }
      });
    }

    const key = req.header("idempotency-key");

    if (
      key !== undefined &&
      !/^[a-zA-Z0-9._:-]{8,128}$/.test(key)
    ) {
      return res.status(400).json({
        success: false,
        error: {
          code: "INVALID_IDEMPOTENCY_KEY",
          message: "Idempotency-Key must contain 8-128 safe characters."
        }
      });
    }

    try {
      const data = await startOrchestration(
        workspace(res),
        parsed.data,
        key
      );

      if (!data) {
        return res.status(500).json({
          success: false,
          error: {
            code: "ORCHESTRATION_NOT_CREATED",
            message: "Orchestration could not be created."
          }
        });
      }

      return res.status(201).json({
        success: true,
        data
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "ORCHESTRATION_FAILED";

      const knownErrors: Record<string, number> = {
        AGENT_NOT_FOUND: 404,
        WORKFLOW_NOT_FOUND: 404,
        WORKFLOW_STEPS_INVALID: 400,
        STEP_LIMIT_EXCEEDED: 400,
        PROMPT_TOO_LARGE: 400
      };

      if (message.startsWith("TOOL_NOT_REGISTERED:")) {
        return res.status(400).json({
          success: false,
          error: { code: "TOOL_NOT_REGISTERED", message }
        });
      }

      return res.status(knownErrors[message] ?? 500).json({
        success: false,
        error: {
          code: knownErrors[message] ? message : "ORCHESTRATION_FAILED",
          message: knownErrors[message]
            ? message
            : "Orchestration could not be started."
        }
      });
    }
  })
);

router.get("/:id", asyncRoute(async (req, res) => {
  const id = String(req.params.id);

  if (!validId(id)) {
    return res.status(400).json({
      success: false,
      error: { code: "INVALID_RUN_ID", message: "Run ID must be a UUID." }
    });
  }

  const data = await getOrchestration(workspace(res), id);

  if (!data) {
    return res.status(404).json({
      success: false,
      error: { code: "RUN_NOT_FOUND", message: "Run not found." }
    });
  }

  res.json({ success: true, data });
}));

router.post(
  "/:id/approval",
  requireRole("owner", "admin"),
  asyncRoute(async (req, res) => {
    const id = String(req.params.id);

    if (!validId(id)) {
      return res.status(400).json({
        success: false,
        error: { code: "INVALID_RUN_ID", message: "Run ID must be a UUID." }
      });
    }

    const parsed = orchestrationApprovalSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Approval payload is invalid."
        }
      });
    }

    const data = await approveOrchestration(
      workspace(res),
      id,
      parsed.data.approved,
      parsed.data.comment
    );

    if (!data) {
      return res.status(409).json({
        success: false,
        error: {
          code: "RUN_NOT_AWAITING_APPROVAL",
          message: "Run is not waiting for approval."
        }
      });
    }

    res.json({ success: true, data });
  })
);

router.post(
  "/:id/cancel",
  requireRole("owner", "admin"),
  asyncRoute(async (req, res) => {
    const id = String(req.params.id);

    if (!validId(id)) {
      return res.status(400).json({
        success: false,
        error: { code: "INVALID_RUN_ID", message: "Run ID must be a UUID." }
      });
    }

    const data = await cancelOrchestration(workspace(res), id);

    if (!data) {
      return res.status(409).json({
        success: false,
        error: {
          code: "RUN_NOT_CANCELLABLE",
          message: "Run does not exist or is already terminal."
        }
      });
    }

    res.json({ success: true, data });
  })
);

export default router;
