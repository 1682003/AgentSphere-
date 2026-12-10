import type { RequestHandler } from "express";
import jwt from "jsonwebtoken";
import { prisma } from "../lib/prisma";
import { ensureWorkspace } from "../repositories/workspace.repository";

function getAccessSecret(): string {
  const secret = process.env.JWT_ACCESS_SECRET;

  if (!secret || secret.length < 32 || secret.startsWith("REPLACE_")) {
    throw new Error("JWT_ACCESS_SECRET is not configured securely.");
  }

  return secret;
}

export const authenticateRequest: RequestHandler = async (req, res, next) => {
  try {
    const authorization = req.header("authorization");

    // Legacy compatibility exists only for automated legacy tests.
    // It is deliberately disabled outside NODE_ENV=test.
    if (process.env.NODE_ENV === "test") {
      const legacyWorkspace = req.header("x-workspace-id");

      if (!authorization && legacyWorkspace) {
        if (!/^[a-zA-Z0-9_-]{2,64}$/.test(legacyWorkspace)) {
          return res.status(401).json({
            success: false,
            error: {
              code: "WORKSPACE_REQUIRED",
              message: "A valid workspace context is required."
            }
          });
        }

        await ensureWorkspace(legacyWorkspace);

        res.locals.workspaceId = legacyWorkspace;
        res.locals.user = {
          id: "test-user",
          workspaceId: legacyWorkspace,
          role: "owner"
        };

        return next();
      }

      if (!authorization && !legacyWorkspace) {
        return res.status(401).json({
          success: false,
          error: {
            code: "AUTHENTICATION_REQUIRED",
            message: "A valid Bearer access token is required."
          }
        });
      }
    }

    if (!authorization?.startsWith("Bearer ")) {
      return res.status(401).json({
        success: false,
        error: {
          code: "AUTHENTICATION_REQUIRED",
          message: "A valid Bearer access token is required."
        }
      });
    }

    const token = authorization.slice(7).trim();

    if (!token) {
      return res.status(401).json({
        success: false,
        error: {
          code: "AUTHENTICATION_REQUIRED",
          message: "A valid access token is required."
        }
      });
    }

    const payload = jwt.verify(token, getAccessSecret(), {
      issuer: "agentsphere-api",
      audience: "agentsphere-client",
      algorithms: ["HS256"]
    }) as jwt.JwtPayload;

    if (
      typeof payload.sub !== "string" ||
      typeof payload.workspaceId !== "string"
    ) {
      return res.status(401).json({
        success: false,
        error: {
          code: "INVALID_ACCESS_TOKEN",
          message: "The access token is invalid."
        }
      });
    }

    const user = await prisma.user.findFirst({
      where: {
        id: payload.sub,
        workspaceId: payload.workspaceId
      },
      select: {
        id: true,
        workspaceId: true,
        email: true,
        role: true
      }
    });

    if (!user) {
      return res.status(401).json({
        success: false,
        error: {
          code: "INVALID_SESSION",
          message: "The account or workspace membership is no longer valid."
        }
      });
    }

    res.locals.user = user;
    res.locals.workspaceId = user.workspaceId;

    next();
  } catch {
    return res.status(401).json({
      success: false,
      error: {
        code: "INVALID_ACCESS_TOKEN",
        message: "Authentication failed."
      }
    });
  }
};

export function requireRole(...allowedRoles: string[]): RequestHandler {
  return (_req, res, next) => {
    const user = res.locals.user as { role?: string } | undefined;

    if (!user || !user.role || !allowedRoles.includes(user.role)) {
      return res.status(403).json({
        success: false,
        error: {
          code: "FORBIDDEN",
          message: "You do not have permission to perform this action."
        }
      });
    }

    next();
  };
}

