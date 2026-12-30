import type { CorsOptions } from "cors";
import { env } from "./env";

function normalizeOrigin(origin: string): string | undefined {
  try {
    const url = new URL(origin.trim());
    if ((url.protocol === "https:" || url.protocol === "http:") &&
        !url.username && !url.password && url.pathname === "/" && !url.search && !url.hash) return url.origin;
  } catch {
    return;
  }
}

const configuredOrigins = env.CORS_ORIGINS.split(",")
  .map((origin) => origin.trim())
  .filter((origin) => origin.length > 0);

const allowedOrigins = new Set([env.FRONTEND_URL, ...configuredOrigins].map(normalizeOrigin).filter((origin): origin is string => Boolean(origin)));

export function isAllowedBrowserOrigin(origin: string): boolean {
  return allowedOrigins.has(origin);
}

export const corsOptions: CorsOptions = {
  origin: (origin, callback) => {
    if (!origin) {
      callback(null, true);
      return;
    }

    if (isAllowedBrowserOrigin(origin)) {
      callback(null, true);
      return;
    }

    // Block disallowed browser origins without throwing noisy 500s.
    callback(null, false);
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization", "X-CSRF-Token"],
  exposedHeaders: ["X-CSRF-Token", "X-Request-Id"],
  optionsSuccessStatus: 204
};
