CREATE TABLE "prompt_versions" (
    "id" UUID NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "promptKey" VARCHAR(120) NOT NULL,
    "version" INTEGER NOT NULL,
    "content" TEXT NOT NULL,
    "sha256" VARCHAR(64) NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "prompt_versions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "prompt_approvals" (
    "id" UUID NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "promptVersionId" UUID NOT NULL,
    "reviewerId" TEXT NOT NULL,
    "decision" VARCHAR(20) NOT NULL,
    "comment" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "prompt_approvals_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "tool_schema_versions" (
    "id" UUID NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "toolName" VARCHAR(120) NOT NULL,
    "version" INTEGER NOT NULL,
    "schema" JSONB NOT NULL,
    "sha256" VARCHAR(64) NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "tool_schema_versions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "release_manifests" (
    "id" UUID NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "commitSha" VARCHAR(40) NOT NULL,
    "manifest" JSONB NOT NULL,
    "sha256" VARCHAR(64) NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "release_manifests_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "prompt_versions_workspaceId_promptKey_version_key"
ON "prompt_versions"("workspaceId", "promptKey", "version");

CREATE INDEX "prompt_versions_workspaceId_promptKey_createdAt_idx"
ON "prompt_versions"("workspaceId", "promptKey", "createdAt");

CREATE UNIQUE INDEX "prompt_approvals_workspaceId_promptVersionId_reviewerId_key"
ON "prompt_approvals"("workspaceId", "promptVersionId", "reviewerId");

CREATE INDEX "prompt_approvals_workspaceId_decision_createdAt_idx"
ON "prompt_approvals"("workspaceId", "decision", "createdAt");

CREATE UNIQUE INDEX "tool_schema_versions_workspaceId_toolName_version_key"
ON "tool_schema_versions"("workspaceId", "toolName", "version");

CREATE INDEX "tool_schema_versions_workspaceId_toolName_createdAt_idx"
ON "tool_schema_versions"("workspaceId", "toolName", "createdAt");

CREATE UNIQUE INDEX "release_manifests_workspaceId_commitSha_key"
ON "release_manifests"("workspaceId", "commitSha");

CREATE INDEX "release_manifests_workspaceId_createdAt_idx"
ON "release_manifests"("workspaceId", "createdAt");

ALTER TABLE "prompt_versions"
ADD CONSTRAINT "prompt_versions_workspaceId_fkey"
FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "prompt_approvals"
ADD CONSTRAINT "prompt_approvals_workspaceId_fkey"
FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "prompt_approvals"
ADD CONSTRAINT "prompt_approvals_promptVersionId_fkey"
FOREIGN KEY ("promptVersionId") REFERENCES "prompt_versions"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "tool_schema_versions"
ADD CONSTRAINT "tool_schema_versions_workspaceId_fkey"
FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "release_manifests"
ADD CONSTRAINT "release_manifests_workspaceId_fkey"
FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id")
ON DELETE CASCADE ON UPDATE CASCADE;