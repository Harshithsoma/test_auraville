import type { RequestHandler } from "express";
import { prisma } from "../prisma/prisma.service";
import { verifyAccessToken } from "../utils/jwt";
import { HttpError } from "../utils/http-error";

export type AuthenticatedUser = {
  id: string;
  email: string;
  role: "USER" | "ADMIN";
  name: string | null;
  phone: string | null;
};

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthenticatedUser;
    }
  }
}

function authenticate(optional: boolean): RequestHandler {
  return async (req, _res, next) => {
    const header = req.headers.authorization;
    if (!header && optional) return next();
    let payload: ReturnType<typeof verifyAccessToken>;
    try {
      if (!header?.startsWith("Bearer ")) throw new Error();
      payload = verifyAccessToken(header.slice("Bearer ".length).trim());
    } catch {
      return next(new HttpError(401, "Unauthorized"));
    }

    try {
      // Keep identity and revocation in one query on protected requests only.
      const user = await prisma.user.findFirst({
        where: {
          id: payload.sub,
          isActive: true,
          role: payload.role,
          refreshTokens: { some: { familyId: payload.familyId, revokedAt: null, expiresAt: { gt: new Date() } } }
        },
        select: { id: true, email: true, role: true, name: true, phone: true }
      });
      if (!user) return next(new HttpError(401, "Unauthorized"));
      req.authUser = user;
      return next();
    } catch {
      return next(new HttpError(503, "Authentication temporarily unavailable", undefined, "AUTH_UNAVAILABLE"));
    }
  };
}

export const requireAuth = authenticate(false);
export const attachOptionalAuth = authenticate(true);

export const requireAdmin: RequestHandler = (req, _res, next) => {
  if (!req.authUser) return next(new HttpError(401, "Unauthorized"));
  if (req.authUser.role !== "ADMIN") return next(new HttpError(403, "Forbidden", undefined, "FORBIDDEN"));
  return next();
};
