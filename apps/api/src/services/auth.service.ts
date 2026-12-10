import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import {
  createHash,
  randomBytes,
  randomUUID
} from "node:crypto";
import { prisma } from "../lib/prisma";

const ACCESS_TTL_SECONDS = 15 * 60;
const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function accessSecret(): string {
  const secret = process.env.JWT_ACCESS_SECRET;

  if (!secret || secret.length < 32 || secret.startsWith("REPLACE_")) {
    throw new Error("JWT_ACCESS_SECRET must contain at least 32 characters.");
  }

  return secret;
}

function refreshSecret(): string {
  const secret = process.env.JWT_REFRESH_SECRET;

  if (!secret || secret.length < 32 || secret.startsWith("REPLACE_")) {
    throw new Error("JWT_REFRESH_SECRET must contain at least 32 characters.");
  }

  return secret;
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function createAccessToken(user: {
  id: string;
  workspaceId: string;
  email: string;
  role: string;
}): string {
  return jwt.sign(
    {
      workspaceId: user.workspaceId,
      email: user.email,
      role: user.role
    },
    accessSecret(),
    {
      subject: user.id,
      expiresIn: ACCESS_TTL_SECONDS,
      issuer: "agentsphere-api",
      audience: "agentsphere-client"
    }
  );
}

async function createRefreshToken(userId: string) {
  const token = randomBytes(48).toString("base64url");
  const expiresAt = new Date(Date.now() + REFRESH_TTL_MS);

  await prisma.refreshToken.create({
    data: {
      userId,
      tokenHash: hashToken(token),
      expiresAt
    }
  });

  return token;
}

export async function createTokenPair(user: {
  id: string;
  workspaceId: string;
  email: string;
  role: string;
}) {
  return {
    accessToken: createAccessToken(user),
    refreshToken: await createRefreshToken(user.id),
    tokenType: "Bearer",
    expiresIn: ACCESS_TTL_SECONDS
  };
}

export async function registerUser(input: {
  name: string;
  email: string;
  password: string;
}) {
  const email = input.email.trim().toLowerCase();

  const existing = await prisma.user.findUnique({
    where: { email }
  });

  if (existing) {
    throw new Error("EMAIL_ALREADY_REGISTERED");
  }

  const passwordHash = await bcrypt.hash(input.password, 12);
  const workspaceId = `ws_${randomUUID()}`;

  const user = await prisma.$transaction(async (tx) => {
    await tx.workspace.create({
      data: {
        id: workspaceId,
        name: `${input.name.trim()}'s Workspace`
      }
    });

    return tx.user.create({
      data: {
        workspaceId,
        email,
        name: input.name.trim(),
        passwordHash,
        role: "owner"
      },
      select: {
        id: true,
        workspaceId: true,
        email: true,
        name: true,
        role: true,
        createdAt: true
      }
    });
  });

  const tokens = await createTokenPair(user);

  return { user, tokens };
}

export async function loginUser(input: {
  email: string;
  password: string;
}) {
  const email = input.email.trim().toLowerCase();

  const user = await prisma.user.findUnique({
    where: { email }
  });

  if (!user) {
    throw new Error("INVALID_CREDENTIALS");
  }

  const valid = await bcrypt.compare(input.password, user.passwordHash);

  if (!valid) {
    throw new Error("INVALID_CREDENTIALS");
  }

  const safeUser = {
    id: user.id,
    workspaceId: user.workspaceId,
    email: user.email,
    name: user.name,
    role: user.role
  };

  const tokens = await createTokenPair(safeUser);

  return { user: safeUser, tokens };
}

export async function rotateRefreshToken(token: string) {
  const tokenHash = hashToken(token);

  return prisma.$transaction(async (tx) => {
    const existing = await tx.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: true }
    });

    if (
      !existing ||
      existing.revokedAt ||
      existing.expiresAt.getTime() <= Date.now()
    ) {
      throw new Error("INVALID_REFRESH_TOKEN");
    }

    const revoked = await tx.refreshToken.updateMany({
      where: {
        id: existing.id,
        revokedAt: null
      },
      data: {
        revokedAt: new Date()
      }
    });

    if (revoked.count !== 1) {
      throw new Error("INVALID_REFRESH_TOKEN");
    }

    const user = {
      id: existing.user.id,
      workspaceId: existing.user.workspaceId,
      email: existing.user.email,
      role: existing.user.role
    };

    const newRefreshToken = randomBytes(48).toString("base64url");

    await tx.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(newRefreshToken),
        expiresAt: new Date(Date.now() + REFRESH_TTL_MS)
      }
    });

    return {
      accessToken: createAccessToken(user),
      refreshToken: newRefreshToken,
      tokenType: "Bearer",
      expiresIn: ACCESS_TTL_SECONDS
    };
  });
}

export async function revokeRefreshToken(token: string) {
  return prisma.refreshToken.updateMany({
    where: {
      tokenHash: hashToken(token),
      revokedAt: null
    },
    data: {
      revokedAt: new Date()
    }
  });
}
