import { describe, expect, it } from "vitest";
import request from "supertest";
import app from "../src/app";

describe("AgentSphere API foundation", () => {
  it("returns a healthy status", async () => {
    const response = await request(app).get("/api/v1/health");
    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.service).toBe("agentsphere-api");
  });

  it("returns a consistent 404 response", async () => {
    const response = await request(app).get("/api/v1/does-not-exist");
    expect(response.status).toBe(404);
    expect(response.body.success).toBe(false);
    expect(response.body.error.code).toBe("NOT_FOUND");
  });
});
