import jwt from "jsonwebtoken";
import { randomBytes } from "crypto";
import { env } from "../config/env";
import { parseTtlToMs } from "./time";

type Role = "USER" | "ADMIN";
type BaseClaims = { sub: string; familyId: string };
export type AccessTokenPayload = BaseClaims & { role: Role; type: "access" };
export type RefreshTokenPayload = BaseClaims & { role?: Role; type: "refresh" };
type JwtExpiresIn = NonNullable<Parameters<typeof jwt.sign>[2]>["expiresIn"];
const issuer = "auraville-api";
const accessAudience = "auraville-access";
const refreshAudience = "auraville-refresh";

export function signAccessToken(payload: Omit<AccessTokenPayload, "type">): string {
  return jwt.sign({ ...payload, type: "access" }, env.JWT_ACCESS_SECRET, {
    algorithm: "HS256", issuer, audience: accessAudience, expiresIn: env.ACCESS_TOKEN_TTL as JwtExpiresIn
  });
}

export function signRefreshToken(payload: Omit<RefreshTokenPayload, "type">): { token: string; expiresAt: Date } {
  return {
    token: jwt.sign({ ...payload, type: "refresh", nonce: randomBytes(64).toString("base64url") }, env.JWT_REFRESH_SECRET, {
      algorithm: "HS256", issuer, audience: refreshAudience, expiresIn: env.REFRESH_TOKEN_TTL as JwtExpiresIn
    }),
    expiresAt: new Date(Date.now() + parseTtlToMs(env.REFRESH_TOKEN_TTL))
  };
}

function hasSessionClaims(decoded: string | jwt.JwtPayload): decoded is jwt.JwtPayload & BaseClaims {
  return typeof decoded === "object" && typeof decoded.sub === "string" && decoded.sub.length > 0 &&
    typeof decoded.familyId === "string" && decoded.familyId.length > 0 && typeof decoded.exp === "number";
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET, { algorithms: ["HS256"], issuer, audience: accessAudience });
  if (!hasSessionClaims(decoded) || decoded.type !== "access" || (decoded.role !== "USER" && decoded.role !== "ADMIN")) {
    throw new Error("Invalid access token");
  }
  return { sub: decoded.sub, familyId: decoded.familyId, role: decoded.role, type: "access" };
}

export function verifyRefreshToken(token: string): RefreshTokenPayload {
  const decoded = jwt.verify(token, env.JWT_REFRESH_SECRET, { algorithms: ["HS256"] });
  if (!hasSessionClaims(decoded) || decoded.type !== "refresh") throw new Error("Invalid refresh token");

  // Old customer cookies may rotate through the persisted family once; they cannot grant admin access.
  if (decoded.iss === undefined && decoded.aud === undefined && decoded.role === undefined) {
    return { sub: decoded.sub, familyId: decoded.familyId, type: "refresh" };
  }
  if (decoded.iss !== issuer || decoded.aud !== refreshAudience ||
      (decoded.role !== "USER" && decoded.role !== "ADMIN")) {
    throw new Error("Invalid refresh token");
  }
  return { sub: decoded.sub, familyId: decoded.familyId, role: decoded.role, type: "refresh" };
}
