import express from "express";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { requireRole } from "./middleware/auth";
import {
  listPromptVersions,
  createPromptVersion,
  approvePromptVersion,
  listToolSchemaVersions,
  createToolSchemaVersion,
  listReleaseManifests,
  createReleaseManifest
} from "./services/governance.service";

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

function actor(res: express.Response): string {
  return (res.locals.user as { id: string }).id;
}

function sendError(res: express.Response, error: unknown) {
  const message = error instanceof Error ? error.message : "";

  if (message === "PROMPT_VERSION_NOT_FOUND") {
    return res.status(404).json({
      success: false,
      error: { code: message, message: "Prompt version not found." }
    });
  }

  if (message === "SELF_APPROVAL_NOT_ALLOWED") {
    return res.status(403).json({
      success: false,
      error: {
        code: message,
        message: "A prompt author cannot approve their own version."
      }
    });
  }

  if (message.startsWith("PROMPT_APPROVAL_REQUIRED:")) {
    return res.status(409).json({
      success: false,
      error: {
        code: "PROMPT_APPROVAL_REQUIRED",
        message: "Every latest prompt version must be approved before release."
      }
    });
  }

  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  ) {
    return res.status(409).json({
      success: false,
      error: {
        code: "DUPLICATE_VERSION_OR_RECORD",
        message: "A conflicting governance record already exists. Retry if appropriate."
      }
    });
  }

  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2003"
  ) {
    return res.status(400).json({
      success: false,
      error: {
        code: "INVALID_REFERENCE",
        message: "A referenced governance record is invalid."
      }
    });
  }

  return res.status(500).json({
    success: false,
    error: {
      code: "GOVERNANCE_OPERATION_FAILED",
      message: "The governance operation could not be completed."
    }
  });
}

function validToolSchema(value: unknown): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }

  const schema = value as Record<string, unknown>;

  if (schema.type !== "object") return false;

  if (
    schema.properties !== undefined &&
    (!schema.properties ||
      typeof schema.properties !== "object" ||
      Array.isArray(schema.properties))
  ) {
    return false;
  }

  if (
    schema.required !== undefined &&
    (!Array.isArray(schema.required) ||
      !schema.required.every((item) => typeof item === "string"))
  ) {
    return false;
  }

  if (
    schema.additionalProperties !== undefined &&
    typeof schema.additionalProperties !== "boolean"
  ) {
    return false;
  }

  return true;
}

router.get("/prompts", asyncRoute(async (_req, res) => {
  const data = await listPromptVersions(workspace(res));
  res.json({ success: true, data });
}));

router.post(
  "/prompts/:key/versions",
  requireRole("owner", "admin"),
  asyncRoute(async (req, res) => {
    const key = z.string().min(1).max(120).regex(/^[a-zA-Z0-9._-]+$/)
      .safeParse(String(req.params.key));

    const body = z.object({
      content: z.string().min(1).max(50000)
    }).safeParse(req.body);

    if (!key.success || !body.success) {
      return res.status(400).json({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Prompt key or content is invalid."
        }
      });
    }

    try {
      const data = await createPromptVersion(
        workspace(res),
        key.data,
        body.data.content,
        actor(res)
      );

      return res.status(201).json({ success: true, data });
    } catch (error) {
      return sendError(res, error);
    }
  })
);

router.post(
  "/prompts/:key/versions/:version/approval",
  requireRole("owner", "admin"),
  asyncRoute(async (req, res) => {
    const key = z.string().min(1).max(120).regex(/^[a-zA-Z0-9._-]+$/)
      .safeParse(String(req.params.key));

    const version = z.coerce.number().int().positive()
      .safeParse(req.params.version);

    const body = z.object({
      decision: z.enum(["approved", "rejected"]),
      comment: z.string().max(2000).optional()
    }).safeParse(req.body);

    if (!key.success || !version.success || !body.success) {
      return res.status(400).json({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Approval request is invalid."
        }
      });
    }

    try {
      const data = await approvePromptVersion(
        workspace(res),
        key.data,
        version.data,
        actor(res),
        body.data.decision,
        body.data.comment
      );

      return res.status(201).json({ success: true, data });
    } catch (error) {
      return sendError(res, error);
    }
  })
);

router.get("/tool-schemas", asyncRoute(async (_req, res) => {
  const data = await listToolSchemaVersions(workspace(res));
  res.json({ success: true, data });
}));

router.post(
  "/tool-schemas",
  requireRole("owner", "admin"),
  asyncRoute(async (req, res) => {
    const body = z.object({
      toolName: z.string().min(1).max(120)
        .regex(/^[a-zA-Z0-9._-]+$/),
      schema: z.unknown()
    }).safeParse(req.body);

    if (!body.success || !validToolSchema(body.data.schema)) {
      return res.status(400).json({
        success: false,
        error: {
          code: "INVALID_TOOL_SCHEMA",
          message: "A valid JSON object schema is required."
        }
      });
    }

    try {
      const data = await createToolSchemaVersion(
        workspace(res),
        body.data.toolName,
        body.data.schema as Prisma.InputJsonValue,
        actor(res)
      );

      return res.status(201).json({ success: true, data });
    } catch (error) {
      return sendError(res, error);
    }
  })
);

router.get("/releases", asyncRoute(async (_req, res) => {
  const data = await listReleaseManifests(workspace(res));
  res.json({ success: true, data });
}));

router.post(
  "/releases",
  requireRole("owner", "admin"),
  asyncRoute(async (req, res) => {
    const body = z.object({
      commitSha: z.string().regex(/^[a-fA-F0-9]{40}$/)
    }).safeParse(req.body);

    if (!body.success) {
      return res.status(400).json({
        success: false,
        error: {
          code: "INVALID_COMMIT_SHA",
          message: "A full 40-character Git commit SHA is required."
        }
      });
    }

    try {
      const data = await createReleaseManifest(
        workspace(res),
        body.data.commitSha.toLowerCase(),
        actor(res)
      );

      return res.status(201).json({ success: true, data });
    } catch (error) {
      return sendError(res, error);
    }
  })
);

export default router;
