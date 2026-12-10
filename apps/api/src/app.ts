import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import pinoHttp from "pino-http";
import { randomUUID } from "node:crypto";

const app = express();

app.disable("x-powered-by");
app.use(helmet());
app.use(cors({
  origin: process.env.WEB_ORIGIN || "http://localhost:3300",
  credentials: true
}));
app.use(express.json({ limit: "1mb" }));
app.use(pinoHttp({
  genReqId: (req) => req.headers["x-request-id"]?.toString() || randomUUID()
}));

app.get("/api/v1/health", (_req, res) => {
  res.status(200).json({
    success: true,
    service: "agentsphere-api",
    status: "healthy",
    timestamp: new Date().toISOString()
  });
});

app.get("/api/v1", (_req, res) => {
  res.json({
    success: true,
    name: "AgentSphere API",
    version: "1.0.0"
  });
});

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
  res.status(500).json({
    success: false,
    error: {
      code: "INTERNAL_SERVER_ERROR",
      message: "An unexpected server error occurred."
    }
  });
});

export default app;
