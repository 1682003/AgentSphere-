import { z } from "zod";
import type { RequestHandler } from "express";

export const agentCreateSchema = z.object({
  name: z.string().trim().min(1).max(100),
  instructions: z.string().trim().min(1).max(10000),
  model: z.string().trim().min(1).max(100).optional()
});

export const agentUpdateSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  instructions: z.string().trim().min(1).max(10000).optional(),
  status: z.enum(["active", "paused"]).optional()
}).refine(
  value => Object.keys(value).length > 0,
  { message: "At least one field must be provided." }
);

export const workflowCreateSchema = z.object({
  name: z.string().trim().min(1).max(100),
  steps: z.array(z.record(z.string(), z.unknown())).max(50)
});

export const toolCreateSchema = z.object({
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(500).optional().default(""),
  enabled: z.boolean().optional().default(true)
});

export const executionCreateSchema = z.object({
  agentId: z.string().uuid(),
  prompt: z.string().trim().min(1).max(10000)
});

export function validateBody(schema: z.ZodType): RequestHandler {
  return (req, res, next) => {
    const result = schema.safeParse(req.body);

    if (!result.success) {
      return res.status(400).json({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Request body validation failed.",
          details: result.error.issues.map(issue => ({
            field: issue.path.join("."),
            message: issue.message
          }))
        },
        requestId: res.locals.requestId
      });
    }

    req.body = result.data;
    next();
  };
}
