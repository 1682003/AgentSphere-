import { z } from "zod";

const jsonObjectSchema = z.record(z.string(), z.unknown());

export const orchestrationStepSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("tool"),
    toolName: z.string().trim().min(1).max(100),
    input: jsonObjectSchema.default({})
  }).strict(),

  z.object({
    type: z.literal("approval"),
    input: jsonObjectSchema.default({})
  }).strict()
]);

export const orchestrationStartSchema = z.object({
  agentId: z.string().uuid().optional(),
  workflowId: z.string().uuid().optional(),
  prompt: z.string().trim().min(1).max(10000),
  steps: z.array(orchestrationStepSchema).min(1).max(20).optional()
}).strict().refine(
  value => Boolean(value.workflowId) !== Boolean(value.steps),
  {
    message: "Provide exactly one of workflowId or steps.",
    path: ["steps"]
  }
);

export const orchestrationIdSchema = z.object({
  id: z.string().uuid()
});

export const orchestrationApprovalSchema = z.object({
  approved: z.boolean(),
  comment: z.string().trim().max(1000).optional()
}).strict();

export const orchestrationToolInputSchema = z.object({
  text: z.string().max(10000).optional(),
  values: z.array(z.string().max(10000)).max(50).optional(),
  numbers: z.array(z.number().finite()).max(100).optional()
}).passthrough();

export type OrchestrationStepInput = z.infer<typeof orchestrationStepSchema>;
export type OrchestrationStartInput = z.infer<typeof orchestrationStartSchema>;
