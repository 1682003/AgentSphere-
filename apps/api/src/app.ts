import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import pinoHttp from "pino-http";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import multer from "multer";
import { requestContext } from "./middleware/request-context";
import { apiRateLimit } from "./middleware/rate-limit";
import {
  agentCreateSchema,
  agentUpdateSchema,
  workflowCreateSchema,
  toolCreateSchema,
  executionCreateSchema,
  validateBody
} from "./validation/schemas";

const app = express();

app.disable("x-powered-by");
app.use(requestContext);
app.use(apiRateLimit);
app.use(helmet());
app.use(cors({
  origin: process.env.WEB_ORIGIN || "http://localhost:3300",
  credentials: true
}));
app.use(express.json({ limit: "2mb" }));
app.use(pinoHttp());

type Entity = Record<string, any>;

type Store = {
  agents: Entity[];
  workflows: Entity[];
  tools: Entity[];
  knowledge: Entity[];
  executions: Entity[];
};

const dataDirectory = path.resolve(process.cwd(), "../../data");
const uploadDirectory = path.resolve(process.cwd(), "../../storage/knowledge");
const storePath = path.join(dataDirectory, "agentsphere.json");

fs.mkdirSync(dataDirectory, { recursive: true });
fs.mkdirSync(uploadDirectory, { recursive: true });

const emptyStore = (): Store => ({
  agents: [],
  workflows: [],
  tools: [],
  knowledge: [],
  executions: []
});

function readStore(): Store {
  try {
    if (!fs.existsSync(storePath)) {
      fs.writeFileSync(storePath, JSON.stringify(emptyStore(), null, 2));
    }
    return {
      ...emptyStore(),
      ...JSON.parse(fs.readFileSync(storePath, "utf8"))
    };
  } catch {
    throw new Error("Unable to read application data store.");
  }
}

function writeStore(store: Store): void {
  const temporaryPath = `${storePath}.tmp`;
  fs.writeFileSync(temporaryPath, JSON.stringify(store, null, 2));
  fs.renameSync(temporaryPath, storePath);
}

function workspaceId(req: express.Request): string | null {
  const value = req.header("x-workspace-id");
  if (!value || !/^[a-zA-Z0-9_-]{2,64}$/.test(value)) return null;
  return value;
}

app.use("/api/v1", (req, res, next) => {
  if (req.path === "/health" || req.path === "/") return next();

  const workspace = workspaceId(req);
  if (!workspace) {
    return res.status(401).json({
      success: false,
      error: {
        code: "WORKSPACE_REQUIRED",
        message: "A valid x-workspace-id header is required."
      }
    });
  }

  res.locals.workspaceId = workspace;
  next();
});

function scoped(item: Entity, workspace: string): boolean {
  return item.workspaceId === workspace;
}

function createRouter() {
  const router = express.Router();

  router.get("/health", (_req, res) => {
    res.json({
      success: true,
      service: "agentsphere-api",
      status: "healthy",
      timestamp: new Date().toISOString()
    });
  });

  router.get("/", (_req, res) => {
    res.json({ success: true, name: "AgentSphere API", version: "1.0.0" });
  });

  router.get("/dashboard", (_req, res) => {
    const workspace = res.locals.workspaceId as string;
    const store = readStore();

    const agents = store.agents.filter(x => scoped(x, workspace));
    const workflows = store.workflows.filter(x => scoped(x, workspace));
    const knowledge = store.knowledge.filter(x => scoped(x, workspace));
    const executions = store.executions.filter(x => scoped(x, workspace));

    res.json({
      success: true,
      data: {
        totalAgents: agents.length,
        activeAgents: agents.filter(x => x.status === "active").length,
        workflows: workflows.length,
        knowledgeSources: knowledge.length,
        executions: executions.length,
        successfulExecutions: executions.filter(x => x.status === "completed").length,
        failedExecutions: executions.filter(x => x.status === "failed").length,
        recentExecutions: executions.slice(-10).reverse()
      }
    });
  });

  const resources = [
    "agents",
    "workflows",
    "tools",
    "knowledge",
    "executions"
  ] as const;

  for (const resource of resources) {
    router.get(`/${resource}`, (req, res) => {
      const workspace = res.locals.workspaceId as string;
      const store = readStore();
      const items = store[resource].filter(x => scoped(x, workspace));
      res.json({ success: true, data: items });
    });
  }

  router.post("/agents", validateBody(agentCreateSchema), (req, res) => {
    const name = typeof req.body.name === "string" ? req.body.name.trim() : "";
    const instructions = typeof req.body.instructions === "string"
      ? req.body.instructions.trim()
      : "";

    if (!name || name.length > 100 || !instructions || instructions.length > 10000) {
      return res.status(400).json({
        success: false,
        error: { code: "INVALID_AGENT", message: "Valid name and instructions are required." }
      });
    }

    const store = readStore();
    const agent = {
      id: randomUUID(),
      workspaceId: res.locals.workspaceId,
      name,
      instructions,
      model: typeof req.body.model === "string" ? req.body.model.slice(0, 100) : "mock-model",
      status: "active",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    store.agents.push(agent);
    writeStore(store);
    res.status(201).json({ success: true, data: agent });
  });

  router.patch("/agents/:id", validateBody(agentUpdateSchema), (req, res) => {
    const store = readStore();
    const workspace = res.locals.workspaceId as string;
    const agent = store.agents.find(x => x.id === req.params.id && scoped(x, workspace));

    if (!agent) {
      return res.status(404).json({
        success: false,
        error: { code: "AGENT_NOT_FOUND", message: "Agent not found." }
      });
    }

    if (req.body.name !== undefined) {
      if (typeof req.body.name !== "string" || !req.body.name.trim() || req.body.name.length > 100) {
        return res.status(400).json({ success: false, error: { code: "INVALID_NAME", message: "Invalid agent name." } });
      }
      agent.name = req.body.name.trim();
    }

    if (req.body.instructions !== undefined) {
      if (typeof req.body.instructions !== "string" || !req.body.instructions.trim() || req.body.instructions.length > 10000) {
        return res.status(400).json({ success: false, error: { code: "INVALID_INSTRUCTIONS", message: "Invalid instructions." } });
      }
      agent.instructions = req.body.instructions.trim();
    }

    if (req.body.status !== undefined) {
      if (!["active", "paused"].includes(req.body.status)) {
        return res.status(400).json({ success: false, error: { code: "INVALID_STATUS", message: "Status must be active or paused." } });
      }
      agent.status = req.body.status;
    }

    agent.updatedAt = new Date().toISOString();
    writeStore(store);
    res.json({ success: true, data: agent });
  });

  router.delete("/agents/:id", (req, res) => {
    const store = readStore();
    const workspace = res.locals.workspaceId as string;
    const index = store.agents.findIndex(x => x.id === req.params.id && scoped(x, workspace));

    if (index < 0) {
      return res.status(404).json({ success: false, error: { code: "AGENT_NOT_FOUND", message: "Agent not found." } });
    }

    store.agents.splice(index, 1);
    writeStore(store);
    res.json({ success: true });
  });

  router.post("/workflows", validateBody(workflowCreateSchema), (req, res) => {
    const name = typeof req.body.name === "string" ? req.body.name.trim() : "";
    const steps = Array.isArray(req.body.steps) ? req.body.steps : [];

    if (!name || name.length > 100 || steps.length > 50) {
      return res.status(400).json({ success: false, error: { code: "INVALID_WORKFLOW", message: "Valid workflow name and up to 50 steps are required." } });
    }

    const store = readStore();
    const workflow = {
      id: randomUUID(),
      workspaceId: res.locals.workspaceId,
      name,
      steps,
      status: "draft",
      createdAt: new Date().toISOString()
    };

    store.workflows.push(workflow);
    writeStore(store);
    res.status(201).json({ success: true, data: workflow });
  });

  router.post("/tools", validateBody(toolCreateSchema), (req, res) => {
    const name = typeof req.body.name === "string" ? req.body.name.trim() : "";
    const description = typeof req.body.description === "string" ? req.body.description.trim() : "";

    if (!name || name.length > 100 || description.length > 500) {
      return res.status(400).json({ success: false, error: { code: "INVALID_TOOL", message: "Valid tool name and description are required." } });
    }

    const store = readStore();
    const tool = {
      id: randomUUID(),
      workspaceId: res.locals.workspaceId,
      name,
      description,
      enabled: req.body.enabled !== false,
      createdAt: new Date().toISOString()
    };

    store.tools.push(tool);
    writeStore(store);
    res.status(201).json({ success: true, data: tool });
  });

  router.post("/executions", validateBody(executionCreateSchema), async (req, res) => {
    const workspace = res.locals.workspaceId as string;
    const prompt = typeof req.body.prompt === "string" ? req.body.prompt.trim() : "";
    const agentId = typeof req.body.agentId === "string" ? req.body.agentId : "";

    if (!prompt || prompt.length > 10000) {
      return res.status(400).json({ success: false, error: { code: "INVALID_PROMPT", message: "Prompt must contain 1–10000 characters." } });
    }

    const store = readStore();
    const agent = store.agents.find(x => x.id === agentId && scoped(x, workspace));

    if (!agent) {
      return res.status(404).json({ success: false, error: { code: "AGENT_NOT_FOUND", message: "A valid workspace agent is required." } });
    }

    const execution = {
      id: randomUUID(),
      workspaceId: workspace,
      agentId,
      agentName: agent.name,
      prompt,
      output: `Mock execution completed for ${agent.name}: ${prompt}`,
      status: "completed",
      trace: [
        { step: 1, event: "request_received", timestamp: new Date().toISOString() },
        { step: 2, event: "agent_resolved", timestamp: new Date().toISOString() },
        { step: 3, event: "mock_inference_completed", timestamp: new Date().toISOString() }
      ],
      createdAt: new Date().toISOString()
    };

    store.executions.push(execution);
    writeStore(store);
    res.status(201).json({ success: true, data: execution });
  });

  return router;
}

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, callback) => callback(null, uploadDirectory),
    filename: (_req, file, callback) => {
      const extension = path.extname(file.originalname).slice(0, 12);
      callback(null, `${randomUUID()}${extension}`);
    }
  }),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => {
    const allowed = [".txt", ".md", ".pdf", ".csv", ".json"];
    const extension = path.extname(file.originalname).toLowerCase();
    if (!allowed.includes(extension)) {
      return callback(new Error("Unsupported file type. Allowed: TXT, MD, PDF, CSV, JSON."));
    }
    callback(null, true);
  }
});

const router = createRouter();

router.post("/knowledge/upload", (req, res) => {
  upload.single("file")(req, res, (error: unknown) => {
    if (error) {
      const message = error instanceof Error ? error.message : "Upload failed.";
      return res.status(400).json({
        success: false,
        error: { code: "UPLOAD_FAILED", message }
      });
    }

    if (!req.file) {
      return res.status(400).json({
        success: false,
        error: { code: "FILE_REQUIRED", message: "Select a supported file." }
      });
    }

    const store = readStore();
    const item = {
      id: randomUUID(),
      workspaceId: res.locals.workspaceId,
      originalName: req.file.originalname,
      storedName: req.file.filename,
      mimeType: req.file.mimetype,
      size: req.file.size,
      status: "uploaded",
      createdAt: new Date().toISOString()
    };

    store.knowledge.push(item);
    writeStore(store);
    res.status(201).json({ success: true, data: item });
  });
});

router.get("/knowledge/:id/download", (req, res) => {
  const store = readStore();
  const item = store.knowledge.find(
    x => x.id === req.params.id && scoped(x, res.locals.workspaceId)
  );

  if (!item) {
    return res.status(404).json({ success: false, error: { code: "SOURCE_NOT_FOUND", message: "Knowledge source not found." } });
  }

  const filePath = path.resolve(uploadDirectory, item.storedName);
  if (!filePath.startsWith(uploadDirectory + path.sep) || !fs.existsSync(filePath)) {
    return res.status(404).json({ success: false, error: { code: "FILE_NOT_FOUND", message: "Stored file not found." } });
  }

  res.download(filePath, item.originalName);
});

app.use("/api/v1", router);

app.use((_req, res) => {
  res.status(404).json({
    success: false,
    error: { code: "NOT_FOUND", message: "The requested resource was not found." }
  });
});

app.use((
  error: unknown,
  _req: express.Request,
  res: express.Response,
  _next: express.NextFunction
) => {
  console.error("Unhandled API error:", error);
  res.status(500).json({
    success: false,
    error: { code: "INTERNAL_SERVER_ERROR", message: "An unexpected server error occurred." }
  });
});

export default app;
