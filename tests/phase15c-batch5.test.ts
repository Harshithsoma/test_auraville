import assert from "node:assert/strict";
import test from "node:test";
import { isValidRedirect } from "../lib/internal-redirect";
import { browserHeaders } from "../lib/browser-security";
import { clearReceipt, receiptFor, rememberReceipt } from "../lib/checkout-receipt";

test("browser policy enforces document restrictions and stages script CSP without affecting development", () => {
  const headers = new Map(browserHeaders(true, "https://api.example.invalid/path").map(entry => [entry.key, entry.value]));
  assert.match(headers.get("Content-Security-Policy") ?? "", /frame-ancestors 'none'/);
  const staged = headers.get("Content-Security-Policy-Report-Only") ?? "";
  assert.match(staged, /script-src 'self' https:\/\/checkout\.razorpay\.com/);
  assert.match(staged, /connect-src 'self' https:\/\/api\.example\.invalid /);
  assert.doesNotMatch(staged.split("; ").find(value => value.startsWith("script-src ")) ?? "", /unsafe-/);
  assert.doesNotMatch(headers.get("Strict-Transport-Security") ?? "", /preload|includeSubDomains/);
  assert.equal(browserHeaders(false).some(entry => entry.key === "Content-Security-Policy-Report-Only"), false);
});

test("receipt fallback is memory-only and scoped to the exact order and identity", () => {
  rememberReceipt({ id: "A", total: 200, ownerId: "owner" });
  assert.equal(receiptFor("A", "owner")?.total, 200);
  assert.equal(receiptFor("A", null), null);
  assert.equal(receiptFor("A", "another"), null);
  assert.equal(receiptFor("B", "owner"), null);
  clearReceipt(false, "owner");
  assert.ok(receiptFor("A", "owner"));
  clearReceipt(true);
  assert.equal(receiptFor("A", "owner"), null);
});

test("post-login navigation accepts local paths and rejects external or sensitive targets", () => {
  for (const value of ["/orders/fixture", "/admin/orders?status=confirmed", "/account"]) assert.equal(isValidRedirect(value), true);
  for (const value of [null, "https://example.invalid", "//example.invalid", "/\\example.invalid",
    "/auth?redirect=/orders", "/review?token=synthetic"]) assert.equal(isValidRedirect(value), false);
});
