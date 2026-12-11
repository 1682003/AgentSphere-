import { z } from "zod";

export type ToolExecutionContext = {
  workspaceId: string;
  runId: string;
  stepPosition: number;
  idempotencyKey: string;
};

export type RegisteredTool = {
  name: string;
  description: string;
  inputSchema: z.ZodType;
  timeoutMs: number;
  execute: (
    input: Record<string, unknown>,
    context: ToolExecutionContext
  ) => Promise<unknown>;
};

const textInput = z.object({
  text: z.string().min(1).max(10000)
}).strict();

const concatInput = z.object({
  values: z.array(z.string().max(10000)).min(1).max(50)
}).strict();

const sumInput = z.object({
  numbers: z.array(z.number().finite()).min(1).max(100)
}).strict();

const registry = new Map<string, RegisteredTool>();

function register(tool: RegisteredTool): void {
  if (registry.has(tool.name)) {
    throw new Error(`Duplicate tool registration: ${tool.name}`);
  }

  registry.set(tool.name, tool);
}

register({
  name: "text.uppercase",
  description: "Convert text to uppercase.",
  inputSchema: textInput,
  timeoutMs: 3000,
  execute: async input => ({
    text: String(input.text).toUpperCase()
  })
});

register({
  name: "text.concat",
  description: "Concatenate an array of strings.",
  inputSchema: concatInput,
  timeoutMs: 3000,
  execute: async input => ({
    text: (input.values as string[]).join("")
  })
});

register({
  name: "math.sum",
  description: "Calculate the sum of finite numbers.",
  inputSchema: sumInput,
  timeoutMs: 3000,
  execute: async input => ({
    result: (input.numbers as number[]).reduce(
      (total, value) => total + value,
      0
    )
  })
});

export function getRegisteredTool(name: string): RegisteredTool | undefined {
  return registry.get(name);
}

export function listRegisteredTools() {
  return Array.from(registry.values()).map(tool => ({
    name: tool.name,
    description: tool.description,
    timeoutMs: tool.timeoutMs
  }));
}

export function assertToolInput(
  tool: RegisteredTool,
  input: Record<string, unknown>
): Record<string, unknown> {
  const result = tool.inputSchema.safeParse(input);

  if (!result.success) {
    throw new Error(
      `TOOL_INPUT_INVALID: ${result.error.issues
        .map(issue => `${issue.path.join(".")}: ${issue.message}`)
        .join("; ")}`
    );
  }

  return result.data as Record<string, unknown>;
}
