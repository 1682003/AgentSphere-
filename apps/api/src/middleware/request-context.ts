import { randomUUID } from "node:crypto";
import type { RequestHandler } from "express";

export const requestContext: RequestHandler = (req, res, next) => {
  const incoming = req.header("x-request-id");
  const validIncoming =
    typeof incoming === "string" &&
    incoming.length >= 8 &&
    incoming.length <= 128 &&
    /^[a-zA-Z0-9._-]+$/.test(incoming);

  const requestId = validIncoming ? incoming : randomUUID();

  res.locals.requestId = requestId;
  res.setHeader("x-request-id", requestId);

  next();
};
