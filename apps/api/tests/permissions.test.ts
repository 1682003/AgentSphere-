import { describe, expect, it, vi } from "vitest";
import type { Request, Response, NextFunction } from "express";
import { requireRole } from "../src/middleware/auth";

function executePermissionCheck(
  role: string | undefined,
  allowedRoles: string[],
) {
  const next: NextFunction = vi.fn();

  const req = {} as Request;

  const res = {
    locals: {
      user: role ? { id: "test-user", role } : undefined,
    },
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  } as unknown as Response;

  requireRole(...allowedRoles)(req, res, next);

  return { res, next };
}

describe("Assessment 12 authorization tests", () => {
  it("allows an owner to perform owner-only operations", () => {
    const { next, res } = executePermissionCheck(
      "owner",
      ["owner", "admin"],
    );

    expect(next).toHaveBeenCalledOnce();
    expect(res.status).not.toHaveBeenCalled();
  });

  it("allows an admin to perform admin operations", () => {
    const { next } = executePermissionCheck(
      "admin",
      ["owner", "admin"],
    );

    expect(next).toHaveBeenCalledOnce();
  });

  it("rejects members from owner-only operations", () => {
    const { next, res } = executePermissionCheck(
      "member",
      ["owner", "admin"],
    );

    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(403);
  });

  it("rejects requests without an authenticated user", () => {
    const { next, res } = executePermissionCheck(
      undefined,
      ["owner", "admin"],
    );

    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(403);
  });

  it("rejects unknown roles", () => {
    const { next, res } = executePermissionCheck(
      "unknown",
      ["owner", "admin"],
    );

    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(403);
  });
});
