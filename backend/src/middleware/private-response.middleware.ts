import type { RequestHandler } from "express";

const publicReads = /^\/(?:products(?:\/[^/]+)?|catalog\/search|categories|homepage|coupons|reviews|health(?:\/ready)?)\/?$/i;

export const privateResponse: RequestHandler = (req, res, next) => {
  // Deny reuse by default, including parser errors and responses sent before auth.
  if (!["GET", "HEAD"].includes(req.method) || !publicReads.test(req.path)) {
    res.set("Cache-Control", "private, no-store, max-age=0, must-revalidate");
    res.vary("Authorization");
    res.vary("Cookie");
  }
  res.vary("Origin");
  next();
};
