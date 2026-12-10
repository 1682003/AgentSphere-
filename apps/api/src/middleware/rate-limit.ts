import type { RequestHandler } from "express";

type RateLimitEntry = {
  count: number;
  resetAt: number;
};

const requests = new Map<string, RateLimitEntry>();

const WINDOW_MS = 60_000;
const MAX_REQUESTS = 120;

export const apiRateLimit: RequestHandler = (req, res, next) => {
  if (req.path === "/health") {
    return next();
  }

  const now = Date.now();
  const key = req.ip || req.socket.remoteAddress || "unknown";

  let entry = requests.get(key);

  if (!entry || now >= entry.resetAt) {
    entry = {
      count: 0,
      resetAt: now + WINDOW_MS
    };
  }

  entry.count += 1;
  requests.set(key, entry);

  if (requests.size > 10_000) {
    for (const [storedKey, storedValue] of requests.entries()) {
      if (now >= storedValue.resetAt) {
        requests.delete(storedKey);
      }
    }
  }

  const remaining = Math.max(0, MAX_REQUESTS - entry.count);

  res.setHeader("X-RateLimit-Limit", String(MAX_REQUESTS));
  res.setHeader("X-RateLimit-Remaining", String(remaining));
  res.setHeader("X-RateLimit-Reset", String(Math.ceil(entry.resetAt / 1000)));

  if (entry.count > MAX_REQUESTS) {
    res.setHeader("Retry-After", String(Math.ceil((entry.resetAt - now) / 1000)));

    return res.status(429).json({
      success: false,
      error: {
        code: "RATE_LIMIT_EXCEEDED",
        message: "Too many requests. Please retry later."
      },
      requestId: res.locals.requestId
    });
  }

  next();
};
