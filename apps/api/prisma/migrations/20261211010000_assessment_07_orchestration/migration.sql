CREATE TABLE "orchestration_runs" (
    "id" UUID NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "agentId" UUID,
    "workflowId" UUID,
    "idempotencyKey" VARCHAR(128),
    "prompt" TEXT NOT NULL,
    "status" VARCHAR(30) NOT NULL DEFAULT 'queued',
    "output" JSONB,
    "trace" JSONB NOT NULL,
    "currentStep" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "orchestration_runs_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "orchestration_steps" (
    "id" UUID NOT NULL,
    "runId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "type" VARCHAR(30) NOT NULL,
    "toolName" VARCHAR(100),
    "input" JSONB NOT NULL,
    "output" JSONB,
    "status" VARCHAR(30) NOT NULL DEFAULT 'pending',
    "error" TEXT,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "orchestration_steps_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "orchestration_runs_workspaceId_idempotencyKey_key"
ON "orchestration_runs"("workspaceId", "idempotencyKey");

CREATE INDEX "orchestration_runs_workspaceId_status_createdAt_idx"
ON "orchestration_runs"("workspaceId", "status", "createdAt");

CREATE INDEX "orchestration_runs_agentId_idx"
ON "orchestration_runs"("agentId");

CREATE INDEX "orchestration_runs_workflowId_idx"
ON "orchestration_runs"("workflowId");

CREATE UNIQUE INDEX "orchestration_steps_runId_position_key"
ON "orchestration_steps"("runId", "position");

CREATE INDEX "orchestration_steps_runId_status_idx"
ON "orchestration_steps"("runId", "status");

ALTER TABLE "orchestration_runs"
ADD CONSTRAINT "orchestration_runs_workspaceId_fkey"
FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "orchestration_runs"
ADD CONSTRAINT "orchestration_runs_agentId_fkey"
FOREIGN KEY ("agentId") REFERENCES "agents"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "orchestration_runs"
ADD CONSTRAINT "orchestration_runs_workflowId_fkey"
FOREIGN KEY ("workflowId") REFERENCES "workflows"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "orchestration_steps"
ADD CONSTRAINT "orchestration_steps_runId_fkey"
FOREIGN KEY ("runId") REFERENCES "orchestration_runs"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
