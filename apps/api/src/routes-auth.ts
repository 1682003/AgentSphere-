import { Router } from "express";
import { z } from "zod";
import {
  loginUser,
  registerUser,
  revokeRefreshToken,
  rotateRefreshToken
} from "./services/auth.service";
import { prisma } from "./lib/prisma";
import { authenticateRequest } from "./middleware/auth";

const router = Router();

const registerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(254),
  password: z.string().min(12).max(128)
});

const loginSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(128)
});

router.post("/register", async (req, res) => {
  try {
    const parsed = registerSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Provide a valid name, email and password of at least 12 characters."
        }
      });
    }

    const result = await registerUser(parsed.data);

    return res.status(201).json({
      success: true,
      data: result
    });
  } catch (error) {
    const isDuplicate =
      error instanceof Error &&
      (
        error.message === "EMAIL_ALREADY_REGISTERED" ||
        ("code" in error && error.code === "P2002")
      );

    if (isDuplicate) {
      return res.status(409).json({
        success: false,
        error: {
          code: "EMAIL_ALREADY_REGISTERED",
          message: "An account with this email already exists."
        }
      });
    }

    return res.status(500).json({
      success: false,
      error: {
        code: "REGISTRATION_FAILED",
        message: "Account registration could not be completed."
      }
    });
  }
});

router.post("/login", async (req, res) => {
  try {
    const parsed = loginSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Provide a valid email and password."
        }
      });
    }

    const result = await loginUser(parsed.data);

    return res.json({
      success: true,
      data: result
    });
  } catch {
    return res.status(401).json({
      success: false,
      error: {
        code: "INVALID_CREDENTIALS",
        message: "Email or password is incorrect."
      }
    });
  }
});

router.post("/refresh", async (req, res) => {
  try {
    const token = req.body?.refreshToken;

    if (typeof token !== "string" || token.length < 40 || token.length > 512) {
      return res.status(401).json({
        success: false,
        error: {
          code: "INVALID_REFRESH_TOKEN",
          message: "A valid refresh token is required."
        }
      });
    }

    const tokens = await rotateRefreshToken(token);

    return res.json({
      success: true,
      data: tokens
    });
  } catch {
    return res.status(401).json({
      success: false,
      error: {
        code: "INVALID_REFRESH_TOKEN",
        message: "The refresh token is invalid, expired or already revoked."
      }
    });
  }
});

router.post("/logout", async (req, res) => {
  try {
    const token = req.body?.refreshToken;

    if (
      typeof token !== "string" ||
      token.length < 40 ||
      token.length > 512
    ) {
      return res.status(400).json({
        success: false,
        error: {
          code: "REFRESH_TOKEN_REQUIRED",
          message: "A valid refresh token is required."
        }
      });
    }

    await revokeRefreshToken(token);

    return res.json({
      success: true,
      message: "Session revoked successfully."
    });
  } catch {
    return res.status(500).json({
      success: false,
      error: {
        code: "LOGOUT_FAILED",
        message: "The session could not be revoked."
      }
    });
  }
});

// This router is mounted before the general /api/v1 middleware.
// Therefore, /me must authenticate explicitly.
router.get("/me", authenticateRequest, async (_req, res) => {
  try {
    const user = res.locals.user as { id: string } | undefined;

    if (!user) {
      return res.status(401).json({
        success: false,
        error: {
          code: "AUTHENTICATION_REQUIRED",
          message: "Authentication is required."
        }
      });
    }

    const account = await prisma.user.findUnique({
      where: { id: user.id },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        workspaceId: true,
        createdAt: true
      }
    });

    if (!account) {
      return res.status(401).json({
        success: false,
        error: {
          code: "INVALID_SESSION",
          message: "The account no longer exists."
        }
      });
    }

    return res.json({
      success: true,
      data: account
    });
  } catch {
    return res.status(500).json({
      success: false,
      error: {
        code: "ACCOUNT_LOOKUP_FAILED",
        message: "Account information could not be retrieved."
      }
    });
  }
});

export default router;