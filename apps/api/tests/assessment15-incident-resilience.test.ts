import { describe, expect, it, vi } from "vitest";

import {
  CircuitBreaker,
  IdempotencyExecutor,
  IncidentError,
  NotificationOutbox,
  VersionedTaskStore,
  readThroughCache,
  withTimeout,
} from "../src/services/incident-resilience";

describe("Assessment 15 incident resilience", () => {
  it("records task updates and activity history", () => {
    const store = new VersionedTaskStore();

    store.createTask({
      id: "task-1",
      tenantId: "tenant-a",
      title: "Original",
    });

    const result = store.updateTask({
      taskId: "task-1",
      tenantId: "tenant-a",
      expectedVersion: 1,
      title: "Updated",
    });

    expect(result.version).toBe(2);
    expect(store.getActivity("task-1", "tenant-a")).toHaveLength(1);
  });

  it("rejects stale concurrent task updates", async () => {
    const store = new VersionedTaskStore();

    store.createTask({
      id: "task-2",
      tenantId: "tenant-a",
      title: "Original",
    });

    const results = await Promise.allSettled([
      Promise.resolve().then(() =>
        store.updateTask({
          taskId: "task-2",
          tenantId: "tenant-a",
          expectedVersion: 1,
          title: "Writer one",
        }),
      ),
      Promise.resolve().then(() =>
        store.updateTask({
          taskId: "task-2",
          tenantId: "tenant-a",
          expectedVersion: 1,
          title: "Writer two",
        }),
      ),
    ]);

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((r) => r.status === "rejected")).toHaveLength(1);
    expect(store.getTask("task-2", "tenant-a").version).toBe(2);
  });

  it("rejects invalid task input", () => {
    const store = new VersionedTaskStore();

    expect(() =>
      store.createTask({
        id: "",
        tenantId: "tenant-a",
        title: "",
      }),
    ).toThrow(IncidentError);
  });

  it("blocks cross-tenant task access", () => {
    const store = new VersionedTaskStore();

    store.createTask({
      id: "private-task",
      tenantId: "tenant-a",
      title: "Private",
    });

    expect(() => store.getTask("private-task", "tenant-b"))
      .toThrowError(
        expect.objectContaining({
          code: "NOT_FOUND",
          statusCode: 404,
        }),
      );
  });

  it("executes duplicate jobs once", async () => {
    const executor = new IdempotencyExecutor();
    const operation = vi.fn(async () => "processed");

    const results = await Promise.all([
      executor.execute("job-1", operation),
      executor.execute("job-1", operation),
      executor.execute("job-1", operation),
    ]);

    expect(results).toEqual(["processed", "processed", "processed"]);
    expect(operation).toHaveBeenCalledTimes(1);
  });

  it("allows retry after a failed job", async () => {
    const executor = new IdempotencyExecutor();

    const operation = vi.fn()
      .mockRejectedValueOnce(new Error("Temporary failure"))
      .mockResolvedValueOnce("recovered");

    await expect(executor.execute("job-2", operation))
      .rejects.toThrow("Temporary failure");

    await expect(executor.execute("job-2", operation))
      .resolves.toBe("recovered");
  });

  it("falls back to database when Redis fails", async () => {
    const databaseRead = vi.fn(async () => "database-value");

    const result = await readThroughCache(
      async () => {
        throw new Error("Redis unavailable");
      },
      databaseRead,
    );

    expect(result.value).toBe("database-value");
    expect(result.source).toBe("database");
    expect(databaseRead).toHaveBeenCalledTimes(1);
  });

  it("uses cache without database access", async () => {
    const databaseRead = vi.fn(async () => "database");

    const result = await readThroughCache(
      async () => "cached-value",
      databaseRead,
    );

    expect(result.value).toBe("cached-value");
    expect(result.source).toBe("cache");
    expect(databaseRead).not.toHaveBeenCalled();
  });

  it("detects database latency", async () => {
    await expect(
      withTimeout(
        new Promise<string>((resolve) =>
          setTimeout(() => resolve("late"), 100),
        ),
        10,
        "PostgreSQL",
      ),
    ).rejects.toMatchObject({
      code: "DEPENDENCY_TIMEOUT",
      statusCode: 503,
    });
  });

  it("retries failed email delivery", async () => {
    const outbox = new NotificationOutbox();

    const sender = vi.fn()
      .mockRejectedValueOnce(new Error("Provider unavailable"))
      .mockResolvedValueOnce(undefined);

    const first = await outbox.dispatch("notification-1", sender);
    const second = await outbox.dispatch("notification-1", sender);

    expect(first.status).toBe("failed");
    expect(second.status).toBe("sent");
    expect(second.attempts).toBe(2);
  });

  it("does not resend an already delivered notification", async () => {
    const outbox = new NotificationOutbox();
    const sender = vi.fn(async () => undefined);

    await outbox.dispatch("notification-2", sender);
    await outbox.dispatch("notification-2", sender);

    expect(sender).toHaveBeenCalledTimes(1);
  });

  it("opens circuit after repeated failures", async () => {
    const breaker = new CircuitBreaker(2, 1000);

    const failure = async () => {
      throw new Error("Dependency failure");
    };

    await expect(breaker.execute(failure)).rejects.toThrow();
    await expect(breaker.execute(failure)).rejects.toThrow();

    expect(breaker.getState()).toBe("open");

    await expect(
      breaker.execute(async () => "healthy"),
    ).rejects.toMatchObject({
      code: "CIRCUIT_OPEN",
    });
  });

  it("keeps circuit closed after a successful operation", async () => {
    const breaker = new CircuitBreaker();

    await expect(
      breaker.execute(async () => "healthy"),
    ).resolves.toBe("healthy");

    expect(breaker.getState()).toBe("closed");
  });
});
