export class IncidentError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly statusCode: number,
  ) {
    super(message);
    this.name = "IncidentError";
  }
}

export interface TaskRecord {
  id: string;
  tenantId: string;
  title: string;
  version: number;
  updatedAt: string;
}

export interface TaskActivity {
  id: string;
  taskId: string;
  tenantId: string;
  previousVersion: number;
  newVersion: number;
  previousTitle: string;
  newTitle: string;
  createdAt: string;
}

export class VersionedTaskStore {
  private readonly tasks = new Map<string, TaskRecord>();
  private readonly activities: TaskActivity[] = [];

  createTask(input: {
    id: string;
    tenantId: string;
    title: string;
  }): TaskRecord {
    if (!input.id || !input.tenantId || !input.title.trim()) {
      throw new IncidentError("Invalid task input.", "INVALID_INPUT", 400);
    }

    if (this.tasks.has(input.id)) {
      throw new IncidentError("Task already exists.", "CONFLICT", 409);
    }

    const task: TaskRecord = {
      id: input.id,
      tenantId: input.tenantId,
      title: input.title.trim(),
      version: 1,
      updatedAt: new Date().toISOString(),
    };

    this.tasks.set(task.id, task);
    return { ...task };
  }

  getTask(taskId: string, tenantId: string): TaskRecord {
    const task = this.tasks.get(taskId);

    if (!task || task.tenantId !== tenantId) {
      throw new IncidentError("Task not found.", "NOT_FOUND", 404);
    }

    return { ...task };
  }

  updateTask(input: {
    taskId: string;
    tenantId: string;
    expectedVersion: number;
    title: string;
  }): TaskRecord {
    if (!input.title?.trim()) {
      throw new IncidentError("Task title is required.", "INVALID_INPUT", 400);
    }

    if (!Number.isInteger(input.expectedVersion) || input.expectedVersion < 1) {
      throw new IncidentError("Invalid task version.", "INVALID_VERSION", 400);
    }

    const current = this.getTask(input.taskId, input.tenantId);

    if (current.version !== input.expectedVersion) {
      throw new IncidentError(
        "Task was modified by another request.",
        "STALE_TASK_VERSION",
        409,
      );
    }

    const updated: TaskRecord = {
      ...current,
      title: input.title.trim(),
      version: current.version + 1,
      updatedAt: new Date().toISOString(),
    };

    this.tasks.set(updated.id, updated);

    this.activities.push({
      id: `${updated.id}:${updated.version}`,
      taskId: updated.id,
      tenantId: updated.tenantId,
      previousVersion: current.version,
      newVersion: updated.version,
      previousTitle: current.title,
      newTitle: updated.title,
      createdAt: updated.updatedAt,
    });

    return { ...updated };
  }

  getActivity(taskId: string, tenantId: string): TaskActivity[] {
    this.getTask(taskId, tenantId);

    return this.activities
      .filter(
        (activity) =>
          activity.taskId === taskId &&
          activity.tenantId === tenantId,
      )
      .map((activity) => ({ ...activity }));
  }
}

export class IdempotencyExecutor {
  private readonly completed = new Map<string, unknown>();
  private readonly inFlight = new Map<string, Promise<unknown>>();

  async execute<T>(
    key: string,
    operation: () => Promise<T>,
  ): Promise<T> {
    if (!key || key.length > 200) {
      throw new IncidentError(
        "Invalid idempotency key.",
        "INVALID_IDEMPOTENCY_KEY",
        400,
      );
    }

    if (this.completed.has(key)) {
      return this.completed.get(key) as T;
    }

    const existing = this.inFlight.get(key);

    if (existing) {
      return existing as Promise<T>;
    }

    const execution = Promise.resolve().then(operation);
    this.inFlight.set(key, execution);

    try {
      const result = await execution;
      this.completed.set(key, result);
      return result;
    } finally {
      this.inFlight.delete(key);
    }
  }
}

export async function readThroughCache<T>(
  cacheRead: () => Promise<T | null>,
  databaseRead: () => Promise<T>,
): Promise<{ value: T; source: "cache" | "database" }> {
  try {
    const cached = await cacheRead();

    if (cached !== null) {
      return { value: cached, source: "cache" };
    }
  } catch {
    // Fall back to the authoritative database.
  }

  return {
    value: await databaseRead(),
    source: "database",
  };
}

export async function withTimeout<T>(
  operation: Promise<T>,
  timeoutMs: number,
  dependency: string,
): Promise<T> {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new IncidentError("Invalid timeout.", "INVALID_TIMEOUT", 400);
  }

  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    return await Promise.race([
      operation,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(
            new IncidentError(
              `${dependency} request timed out.`,
              "DEPENDENCY_TIMEOUT",
              503,
            ),
          );
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export interface NotificationRecord {
  id: string;
  status: "pending" | "sent" | "failed";
  attempts: number;
  lastErrorCode?: string;
}

export class NotificationOutbox {
  private readonly records = new Map<string, NotificationRecord>();

  async dispatch(
    id: string,
    sender: (idempotencyKey: string) => Promise<void>,
  ): Promise<NotificationRecord> {
    if (!id) {
      throw new IncidentError("Notification ID required.", "INVALID_NOTIFICATION", 400);
    }

    const existing = this.records.get(id);

    if (existing?.status === "sent") {
      return { ...existing };
    }

    const record: NotificationRecord = existing ?? {
      id,
      status: "pending",
      attempts: 0,
    };

    record.attempts += 1;

    try {
      await sender(id);
      record.status = "sent";
      delete record.lastErrorCode;
    } catch {
      record.status = "failed";
      record.lastErrorCode = "EMAIL_PROVIDER_FAILURE";
    }

    this.records.set(id, record);
    return { ...record };
  }

  get(id: string): NotificationRecord | undefined {
    const record = this.records.get(id);
    return record ? { ...record } : undefined;
  }
}

export class CircuitBreaker {
  private failures = 0;
  private openedAt = 0;
  private state: "closed" | "open" | "half-open" = "closed";
  private probeInProgress = false;

  constructor(
    private readonly threshold = 3,
    private readonly resetAfterMs = 10000,
  ) {
    if (threshold < 1 || resetAfterMs < 1) {
      throw new Error("Invalid circuit breaker configuration.");
    }
  }

  getState(): "closed" | "open" | "half-open" {
    if (
      this.state === "open" &&
      Date.now() - this.openedAt >= this.resetAfterMs
    ) {
      this.state = "half-open";
    }

    return this.state;
  }

  async execute<T>(operation: () => Promise<T>): Promise<T> {
    const state = this.getState();

    if (state === "open") {
      throw new IncidentError(
        "Dependency temporarily unavailable.",
        "CIRCUIT_OPEN",
        503,
      );
    }

    if (state === "half-open") {
      if (this.probeInProgress) {
        throw new IncidentError(
          "Recovery probe already running.",
          "CIRCUIT_PROBE_IN_PROGRESS",
          503,
        );
      }

      this.probeInProgress = true;
    }

    try {
      const result = await operation();
      this.failures = 0;
      this.state = "closed";
      return result;
    } catch (error) {
      this.failures++;

      if (this.failures >= this.threshold) {
        this.state = "open";
        this.openedAt = Date.now();
      }

      throw error;
    } finally {
      this.probeInProgress = false;
    }
  }
}
