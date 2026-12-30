import type { RequestHandler } from "express";
import type { ZodType } from "zod";

type RequestFields = { body: unknown; query: Record<string, unknown>; params: Record<string, unknown> };

export function validateRequest(schema: ZodType<RequestFields>): RequestHandler {
  return (req, _res, next) => {
    const result = schema.safeParse({
      body: req.body,
      query: req.query,
      params: req.params
    });

    if (!result.success) {
      next(result.error);
      return;
    }

    req.body = result.data.body;
    req.query = result.data.query as typeof req.query;
    req.params = result.data.params as typeof req.params;
    next();
  };
}
