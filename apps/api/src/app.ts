import dotenv from "dotenv";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import pinoHttp from "pino-http";
import swaggerUi from "swagger-ui-express";
import YAML from "yaml";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import multer from "multer";
import { Prisma } from "@prisma/client";
import { requestContext } from "./middleware/request-context";
import { apiRateLimit } from "./middleware/rate-limit";
import { authenticateRequest, requireRole } from "./middleware/auth";
import authRouter from "./routes-auth";
import orchestrationRouter from "./routes-orchestration";
import governanceRouter from "./routes-governance";
import { ensureWorkspace } from "./repositories/workspace.repository";
import { invokeModel, InferenceServiceError } from "./services/inference.client";
import {
  listAgents,
  createAgent,
  findAgent,
  updateAgent,
  deleteAgent,
  listWorkflows,
  createWorkflow,
  listTools,
  createTool,
  listKnowledge,
  createKnowledge,
  findKnowledge,
  listExecutions,
  createExecution,
  getDashboard,
  databaseHealth
} from "./repositories/platform.repository";
import {
  agentCreateSchema,
  agentUpdateSchema,
  workflowCreateSchema,
  toolCreateSchema,
  executionCreateSchema,
  validateBody
} from "./validation/schemas";

dotenv.config({ path: path.resolve(__dirname, "../../../.env") });
const app = express();

app.disable("x-powered-by");
app.use(requestContext);
app.use(apiRateLimit);
app.use(helmet());
app.use(cors({
  origin: process.env.WEB_ORIGIN || "http://localhost:13300",
  credentials: true
}));
app.use(express.json({ limit: "2mb" }));
app.use(pinoHttp());

const uploadDirectory = path.resolve(process.cwd(), "../../storage/knowledge");
fs.mkdirSync(uploadDirectory, { recursive: true });

function workspaceId(req: express.Request): string | null {
  const value = req.header("x-workspace-id");
  if (!value || !/^[a-zA-Z0-9_-]{2,64}$/.test(value)) return null;
  return value;
}

const openApiCandidates = [
  path.resolve(process.cwd(), "docs/openapi.yaml"),
  path.resolve(process.cwd(), "apps/api/docs/openapi.yaml"),
  path.resolve(__dirname, "../docs/openapi.yaml"),
  path.resolve(__dirname, "../../docs/openapi.yaml"),
];

const openApiPath = openApiCandidates.find((candidate) =>
  fs.existsSync(candidate)
);

if (!openApiPath) {
  throw new Error("OpenAPI specification file was not found.");
}

const openApiDocument = YAML.parse(
  fs.readFileSync(openApiPath, "utf8")
);
app.get("/openapi.json", (_req, res) => {
  res.json(openApiDocument);
});

app.use(
  "/docs",
  swaggerUi.serve,
  swaggerUi.setup(openApiDocument, {
    explorer: true,
    customSiteTitle: "AgentSphere API Documentation"
  })
);
app.use("/api/v1/auth", authRouter);

// Authenticated identity determines tenant access.
app.use("/api/v1", (req, res, next) => {
  if (req.path === "/health" || req.path === "/") return next();
  return authenticateRequest(req, res, next);
});
function asyncRoute(
  handler: (
    req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ) => Promise<unknown>
): express.RequestHandler {
  return (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

const router = express.Router();

router.get("/health", asyncRoute(async (_req, res) => {
  await databaseHealth();

  res.json({
    success: true,
    service: "agentsphere-api",
    status: "healthy",
    database: "connected",
    timestamp: new Date().toISOString()
  });
}));

router.get("/", (_req, res) => {
  res.json({
    success: true,
    name: "AgentSphere API",
    version: "1.0.0"
  });
});

router.get("/dashboard", asyncRoute(async (_req, res) => {
  const workspace = res.locals.workspaceId as string;
  const data = await getDashboard(workspace);
  res.json({ success: true, data });
}));

router.get("/agents", asyncRoute(async (_req, res) => {
  const data = await listAgents(res.locals.workspaceId as string);
  res.json({ success: true, data });
}));

router.post("/agents", requireRole("owner", "admin"), validateBody(agentCreateSchema), asyncRoute(async (req, res) => {
  const data = await createAgent({
    workspaceId: res.locals.workspaceId as string,
    name: req.body.name,
    instructions: req.body.instructions,
    model: req.body.model || "mock-model"
  });

  res.status(201).json({ success: true, data });
}));

router.patch("/agents/:id", requireRole("owner", "admin"), validateBody(agentUpdateSchema), asyncRoute(async (req, res) => {
  const workspace = res.locals.workspaceId as string;

  const data = await updateAgent(workspace, String(req.params.id), {
    ...(req.body.name !== undefined ? { name: req.body.name } : {}),
    ...(req.body.instructions !== undefined ? { instructions: req.body.instructions } : {}),
    ...(req.body.status !== undefined ? { status: req.body.status } : {})
  });

  if (!data) {
    return res.status(404).json({
      success: false,
      error: { code: "AGENT_NOT_FOUND", message: "Agent not found." }
    });
  }

  res.json({ success: true, data });
}));

router.delete("/agents/:id", requireRole("owner", "admin"), asyncRoute(async (req, res) => {
  const result = await deleteAgent(
    res.locals.workspaceId as string,
    String(req.params.id)
  );

  if (result.count === 0) {
    return res.status(404).json({
      success: false,
      error: { code: "AGENT_NOT_FOUND", message: "Agent not found." }
    });
  }

  res.json({ success: true });
}));

router.get("/workflows", asyncRoute(async (_req, res) => {
  const data = await listWorkflows(res.locals.workspaceId as string);
  res.json({ success: true, data });
}));

router.post("/workflows", requireRole("owner", "admin"), validateBody(workflowCreateSchema), asyncRoute(async (req, res) => {
  const data = await createWorkflow({
    workspaceId: res.locals.workspaceId as string,
    name: req.body.name,
    steps: req.body.steps as Prisma.InputJsonValue
  });

  res.status(201).json({ success: true, data });
}));

router.get("/tools", asyncRoute(async (_req, res) => {
  const data = await listTools(res.locals.workspaceId as string);
  res.json({ success: true, data });
}));

router.post("/tools", requireRole("owner", "admin"), validateBody(toolCreateSchema), asyncRoute(async (req, res) => {
  const data = await createTool({
    workspaceId: res.locals.workspaceId as string,
    name: req.body.name,
    description: req.body.description || "",
    enabled: req.body.enabled !== false
  });

  res.status(201).json({ success: true, data });
}));

router.get("/knowledge", asyncRoute(async (_req, res) => {
  const data = await listKnowledge(res.locals.workspaceId as string);
  res.json({ success: true, data });
}));

router.get("/executions", asyncRoute(async (_req, res) => {
  const data = await listExecutions(res.locals.workspaceId as string);
  res.json({ success: true, data });
}));

router.post("/executions", requireRole("owner", "admin"), validateBody(executionCreateSchema), asyncRoute(async (req, res) => {
  const workspace = res.locals.workspaceId as string;
  const prompt = req.body.prompt.trim();
  const agentId = req.body.agentId;

  const agent = await findAgent(workspace, agentId);

  if (!agent) {
    return res.status(404).json({
      success: false,
      error: {
        code: "AGENT_NOT_FOUND",
        message: "A valid workspace agent is required."
      }
    });
  }

  const startedAt = new Date().toISOString();

  const trace: Prisma.InputJsonObject[] = [
    {
      step: 1,
      event: "request_received",
      timestamp: startedAt
    },
    {
      step: 2,
      event: "agent_resolved",
      timestamp: new Date().toISOString(),
      agentId: agent.id
    },
    {
      step: 3,
      event: "inference_started",
      timestamp: new Date().toISOString()
    }
  ];

  try {
    const result = await invokeModel({
      model: agent.model,
      instructions: agent.instructions,
      prompt
    });

    trace.push({
      step: 4,
      event: "inference_completed",
      timestamp: new Date().toISOString(),
      provider: result.provider,
      model: result.model,
      fallbackUsed: result.fallback_used,
      usage: result.usage
    });

    const data = await createExecution({
      workspaceId: workspace,
      agentId,
      agentName: agent.name,
      prompt,
      output: result.content,
      status: "completed",
      trace
    });

    return res.status(201).json({
      success: true,
      data
    });
  } catch (error) {
    const failureCode =
      error instanceof InferenceServiceError
        ? error.code
        : "INFERENCE_FAILED";

    trace.push({
      step: 4,
      event: "inference_failed",
      timestamp: new Date().toISOString(),
      code: failureCode
    });

    const failedExecution = await createExecution({
      workspaceId: workspace,
      agentId,
      agentName: agent.name,
      prompt,
      output: "AI execution failed. Please retry later.",
      status: "failed",
      trace
    });

    const statusCode =
      error instanceof InferenceServiceError
        ? error.statusCode
        : 503;

    return res.status(statusCode).json({
      success: false,
      error: {
        code: failureCode,
        message: "AI execution could not be completed."
      },
      data: failedExecution
    });
  }
}));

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

router.post("/knowledge/upload", requireRole("owner", "admin"), (req, res, next) => {
  upload.single("file")(req, res, async (error: unknown) => {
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

    try {
      const data = await createKnowledge({
        workspaceId: res.locals.workspaceId as string,
        originalName: req.file.originalname,
        storedName: req.file.filename,
        mimeType: req.file.mimetype,
        size: req.file.size
      });

      return res.status(201).json({ success: true, data });
    } catch (dbError) {
      fs.promises.unlink(req.file.path).catch(() => undefined);
      return next(dbError);
    }
  });
});

router.get("/knowledge/:id/download", asyncRoute(async (req, res) => {
  const item = await findKnowledge(
    res.locals.workspaceId as string,
    String(req.params.id)
  );

  if (!item) {
    return res.status(404).json({
      success: false,
      error: { code: "SOURCE_NOT_FOUND", message: "Knowledge source not found." }
    });
  }

  const filePath = path.resolve(uploadDirectory, item.storedName);

  if (
    !filePath.startsWith(uploadDirectory + path.sep) ||
    !fs.existsSync(filePath)
  ) {
    return res.status(404).json({
      success: false,
      error: { code: "FILE_NOT_FOUND", message: "Stored file not found." }
    });
  }

  res.download(filePath, item.originalName);
}));

app.use("/api/v1/orchestrations", orchestrationRouter);
app.use("/api/v1/governance", governanceRouter);
app.use("/api/v1", router);

app.use((_req, res) => {
  res.status(404).json({
    success: false,
    error: {
      code: "NOT_FOUND",
      message: "The requested resource was not found."
    }
  });
});

app.use((
  error: unknown,
  _req: express.Request,
  res: express.Response,
  _next: express.NextFunction
) => {
  console.error("Unhandled API error:", error);

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    console.error("Prisma error code:", error.code);
  }

  res.status(500).json({
    success: false,
    error: {
      code: "INTERNAL_SERVER_ERROR",
      message: "An unexpected API or database error occurred."
    }
  });
});

export default app;
