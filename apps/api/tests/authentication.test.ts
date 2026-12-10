import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import bcrypt from "bcryptjs";
import app from "../src/app";
import { prisma } from "../src/lib/prisma";

const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
const password = "AgentSphere-Secure-Password-2026";

const emailA = `security_a_${suffix}@example.com`;
const emailB = `security_b_${suffix}@example.com`;

async function register(email: string) {
  return request(app)
    .post("/api/v1/auth/register")
    .send({
      name: "Security Tester",
      email,
      password
    });
}

afterAll(async () => {
  const users = await prisma.user.findMany({
    where: {
      email: { in: [emailA, emailB] }
    },
    select: {
      id: true,
      workspaceId: true
    }
  });

  await prisma.user.deleteMany({
    where: {
      email: { in: [emailA, emailB] }
    }
  });

  for (const user of users) {
    await prisma.workspace.deleteMany({
      where: { id: user.workspaceId }
    });
  }
});

describe("Assessment 04 - Authentication and security", () => {
  it("registers a user and creates an isolated workspace", async () => {
    const response = await register(emailA);

    expect(response.status).toBe(201);
    expect(response.body.data.user.email).toBe(emailA);
    expect(response.body.data.user.role).toBe("owner");
    expect(response.body.data.tokens.accessToken).toBeTruthy();
    expect(response.body.data.tokens.refreshToken).toBeTruthy();

    const stored = await prisma.user.findUnique({
      where: { email: emailA }
    });

    expect(stored).not.toBeNull();
    expect(stored?.passwordHash).not.toBe(password);
    expect(await bcrypt.compare(password, stored!.passwordHash)).toBe(true);

    const workspace = await prisma.workspace.findUnique({
      where: { id: stored!.workspaceId }
    });

    expect(workspace).not.toBeNull();
  });

  it("rejects duplicate email registration", async () => {
    const response = await register(emailA);

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("EMAIL_ALREADY_REGISTERED");
  });

  it("rejects weak registration passwords", async () => {
    const response = await request(app)
      .post("/api/v1/auth/register")
      .send({
        name: "Weak Password",
        email: `weak_${suffix}@example.com`,
        password: "short"
      });

    expect(response.status).toBe(400);
  });

  it("rejects invalid login credentials", async () => {
    const response = await request(app)
      .post("/api/v1/auth/login")
      .send({
        email: emailA,
        password: "Incorrect-Password-2026"
      });

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("INVALID_CREDENTIALS");
  });

  it("allows valid login and returns tokens", async () => {
    const response = await request(app)
      .post("/api/v1/auth/login")
      .send({
        email: emailA,
        password
      });

    expect(response.status).toBe(200);
    expect(response.body.data.tokens.accessToken).toBeTruthy();
    expect(response.body.data.tokens.refreshToken).toBeTruthy();
  });

  it("protects /me and returns the authenticated account", async () => {
    const unauthorized = await request(app)
      .get("/api/v1/auth/me");

    expect(unauthorized.status).toBe(401);

    const login = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: emailA, password });

    const token = login.body.data.tokens.accessToken;

    const authorized = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${token}`);

    expect(authorized.status).toBe(200);
    expect(authorized.body.data.email).toBe(emailA);
    expect(authorized.body.data).not.toHaveProperty("passwordHash");
  });

  it("rejects unauthenticated access to protected API routes", async () => {
    const response = await request(app)
      .get("/api/v1/agents");

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("AUTHENTICATION_REQUIRED");
  });

  it("prevents one authenticated workspace from reading another workspace's agents", async () => {
    const firstLogin = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: emailA, password });

    const secondRegistration = await register(emailB);

    expect(secondRegistration.status).toBe(201);

    const firstToken = firstLogin.body.data.tokens.accessToken;
    const secondToken = secondRegistration.body.data.tokens.accessToken;

    const created = await request(app)
      .post("/api/v1/agents")
      .set("Authorization", `Bearer ${firstToken}`)
      .send({
        name: "Private Security Agent",
        instructions: "Belongs only to workspace A."
      });

    expect(created.status).toBe(201);

    const otherWorkspace = await request(app)
      .get("/api/v1/agents")
      .set("Authorization", `Bearer ${secondToken}`);

    expect(otherWorkspace.status).toBe(200);
    expect(otherWorkspace.body.data).toHaveLength(0);
  });

  it("rotates refresh tokens and rejects reuse of the old token", async () => {
    const login = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: emailA, password });

    const oldRefreshToken = login.body.data.tokens.refreshToken;

    const rotated = await request(app)
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: oldRefreshToken });

    expect(rotated.status).toBe(200);
    expect(rotated.body.data.accessToken).toBeTruthy();
    expect(rotated.body.data.refreshToken).toBeTruthy();
    expect(rotated.body.data.refreshToken).not.toBe(oldRefreshToken);

    const reuse = await request(app)
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: oldRefreshToken });

    expect(reuse.status).toBe(401);
  });

  it("revokes refresh tokens on logout", async () => {
    const login = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: emailA, password });

    const refreshToken = login.body.data.tokens.refreshToken;

    const logout = await request(app)
      .post("/api/v1/auth/logout")
      .send({ refreshToken });

    expect(logout.status).toBe(200);

    const reuse = await request(app)
      .post("/api/v1/auth/refresh")
      .send({ refreshToken });

    expect(reuse.status).toBe(401);
  });
});