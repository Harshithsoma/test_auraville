import type { ErrorRequestHandler } from "express";
import { ZodError, flattenError } from "zod";
import { env } from "../config/env";
import { logFailure } from "../utils/diagnostics";
import { HttpError } from "../utils/http-error";

const PRODUCTION_SAFE_ERROR_CODES = new Set(["PAYMENT_PROVIDER_UNAVAILABLE"]);

export const errorMiddleware: ErrorRequestHandler = (error, _req, res, _next) => {
  const parserErrors: Record<string, { status: number; message: string; code: string }> = {
    "entity.too.large": { status: 413, message: "Request body is too large", code: "REQUEST_TOO_LARGE" },
    "parameters.too.many": { status: 413, message: "Too many form fields", code: "REQUEST_TOO_LARGE" },
    "entity.parse.failed": { status: 400, message: "Malformed request body", code: "INVALID_BODY" },
    "request.size.invalid": { status: 400, message: "Invalid request body size", code: "INVALID_BODY" },
    "request.aborted": { status: 400, message: "Incomplete request body", code: "INVALID_BODY" },
    "charset.unsupported": { status: 415, message: "Unsupported request charset", code: "UNSUPPORTED_BODY" },
    "encoding.unsupported": { status: 415, message: "Unsupported request encoding", code: "UNSUPPORTED_BODY" }
  };
  if (typeof error?.type === "string" && Object.hasOwn(parserErrors, error.type)) {
    const { status, message, code } = parserErrors[error.type]!;
    res.status(status).json({ error: { code, message } });
    return;
  }

  if (error instanceof URIError && error.message.startsWith("Failed to decode param")) {
    res.status(400).json({ error: { code: "INVALID_PATH", message: "Invalid request path" } });
    return;
  }

  if (error instanceof ZodError) {
    res.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "Request validation failed",
        details: flattenError(error)
      }
    });
    return;
  }

  if (error instanceof HttpError) {
    const shouldExposeDetails = error.statusCode < 500;

    if (env.NODE_ENV !== "test" && error.statusCode >= 500) {
      logFailure("request_failed", { status: error.statusCode, requestId: res.locals.requestId });
    }

    res.status(error.statusCode).json({
      error: {
        code: error.errorCode,
        message:
          error.statusCode >= 500 &&
          !PRODUCTION_SAFE_ERROR_CODES.has(error.errorCode)
            ? "Internal server error"
            : error.message,
        ...(shouldExposeDetails ? { details: error.details } : {})
      }
    });
    return;
  }

  if (env.NODE_ENV !== "test") {
    logFailure("request_failed", { status: 500, requestId: res.locals.requestId });
  }

  const genericMessage = "Internal server error";

  res.status(500).json({
    error: {
      code: "INTERNAL_SERVER_ERROR",
      message: genericMessage
    }
  });
};
