import app from "./app";

const PORT = Number(process.env.API_PORT || 4401);
const server = app.listen(PORT, () => {
  console.log(`AgentSphere API running on port ${PORT}`);
});

const shutdown = (signal: string) => {
  console.log(`${signal} received. Shutting down API...`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10000).unref();
};

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
