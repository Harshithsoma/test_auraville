import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import test from "node:test";
import { flattenError, z } from "zod";
import { boundedArray } from "../src/utils/input-schema";
import { createAccountAddressSchema, patchAccountAddressSchema } from "../src/modules/account/account.validation";
import {
  adminCreateProductSchema, adminPatchProductSchema, adminPatchVariantSchema, adminCreateCouponSchema, adminPatchHomepageSchema
} from "../src/modules/admin/admin.validation";
import { signupOtpSendSchema, signupOtpVerifySchema, loginPasswordSchema, forgotPasswordResetSchema } from "../src/modules/auth/auth.validation";
import { cartPriceSchema } from "../src/modules/cart/cart.validation";
import { checkoutCreateOrderSchema } from "../src/modules/checkout/checkout.validation";
import { validateCouponSchema } from "../src/modules/coupons/coupons.validation";
import { getOrderByIdSchema } from "../src/modules/orders/orders.validation";
import { paymentVerifySchema } from "../src/modules/payments/payments.validation";
import { listProductsSchema, catalogSearchSchema } from "../src/modules/products/products.validation";
import { verifiedRateSchema, verifiedFromLinkTextSchema } from "../src/modules/reviews/reviews.validation";
import { deleteImageSchema } from "../src/modules/uploads/uploads.validation";

const req = (body: unknown = {}, query: Record<string, unknown> = {}, params: Record<string, string> = {}) => ({ body, query, params });
const patch = { id: "fixture-id" };
const items = [{ productId: "product", variantId: "variant", quantity: "2", price: 1 }];

test("installed backend Zod and actual validator errors use the patched v4 engine", () => {
  const load = createRequire(__filename);
  const { version } = load("zod/package.json") as { version: string };
  assert.equal(version, "4.6.7");
  const invalid = paymentVerifySchema.safeParse(req({ orderId: "fixture" }));
  assert.equal(invalid.success, false);
  if (invalid.success) return;
  assert.ok(invalid.error instanceof z.ZodError);
  const flattened = flattenError(invalid.error);
  assert.deepEqual(Object.keys(flattened), ["formErrors", "fieldErrors"]);
  assert.ok(flattened.fieldErrors.body?.length);
});

test("creation defaults are preserved and partial updates never inject them", () => {
  const address = { fullName: "Fixture", phone: "9876543210", addressLine1: "1 Fixture Road", city: "Mumbai", state: "Maharashtra", pincode: "400001" };
  assert.equal(createAccountAddressSchema.parse(req(address)).body.country, "India");
  assert.deepEqual(patchAccountAddressSchema.parse(req({ city: "Pune" }, {}, patch)).body, { city: "Pune" });
  assert.equal(patchAccountAddressSchema.safeParse(req({ userId: "ignored" }, {}, patch)).success, false);
  const product = { slug: "fixture", name: "Fixture", tagline: "Fixture", description: "Fixture", longDescription: "Fixture", image: "/sample.png", categoryId: "fixture" };
  assert.equal(adminCreateProductSchema.parse(req(product)).body.availability, "available");
  assert.deepEqual(adminPatchProductSchema.parse(req({ name: "Updated" }, {}, patch)).body, { name: "Updated" });
  assert.equal(adminPatchProductSchema.safeParse(req({ id: "ignored" }, {}, patch)).success, false);
  assert.equal(adminPatchVariantSchema.safeParse(req({ stock: -1 }, {}, { id: "fixture", variantId: "variant" })).success, false);
});

test("auth accepts normalized contact input but keeps OTP, passwords and refinements strict", () => {
  const pass = randomUUID();
  const form = { name: "Fixture", email: " FIXTURE@EXAMPLE.INVALID ", phone: "9876543210", password: pass, confirmPassword: pass };
  assert.equal(signupOtpSendSchema.parse(req(form)).body.email, "fixture@example.invalid");
  assert.equal(signupOtpSendSchema.safeParse(req({ ...form, confirmPassword: pass + "-different" })).success, false);
  assert.equal(signupOtpVerifySchema.safeParse(req({ email: form.email, otp: 123456 })).success, false);
  assert.equal(loginPasswordSchema.safeParse(req({ identifier: form.email, password: pass })).success, true);
  assert.equal(forgotPasswordResetSchema.safeParse(req({ identifier: form.email, otp: "123456", newPassword: pass, confirmPassword: pass })).success, true);
});

test("checkout, cart and coupons retain coercion, stripping and bounded item validation", () => {
  const expected = [{ productId: "product", variantId: "variant", quantity: 2 }];
  assert.deepEqual(cartPriceSchema.parse(req({ items, total: 0 })).body, { items: expected });
  assert.equal(cartPriceSchema.safeParse(req({ items: [{ ...items[0], quantity: true }] })).success, false);
  assert.equal(cartPriceSchema.safeParse(req({ items: Array.from({ length: 51 }, () => items[0]) })).success, false);
  const contact = { name: "Fixture", email: "fixture@example.invalid", phone: "9876543210" };
  const address = { addressLine1: "1 Fixture Road", city: "Mumbai", state: "Maharashtra", pincode: "400001" };
  const checkout = checkoutCreateOrderSchema.parse(req({ items, customer: contact, shippingAddress: address, shippingFee: 1 }));
  assert.equal("shippingFee" in checkout.body, false);
  assert.deepEqual(checkout.body.items, expected);
  assert.equal(validateCouponSchema.parse(req({ code: " fixture ", items })).body.code, "fixture");
});

test("search, orders and moderation DTOs keep defaults, enums, and protected fields", () => {
  assert.deepEqual(listProductsSchema.parse(req()).query, { page: 1, limit: 12, sort: "popular" });
  assert.deepEqual(catalogSearchSchema.parse(req({}, { search: " Palmyra   sprout " })).query, { search: "Palmyra sprout", view: "suggestions" });
  assert.equal(catalogSearchSchema.safeParse(req({}, { search: "Palmyra", extra: "no" })).success, false);
  assert.equal(getOrderByIdSchema.safeParse(req({}, {}, patch)).success, true);
  assert.equal(verifiedRateSchema.safeParse(req({ orderId: "order", orderItemId: "item", productId: "product", rating: 6 })).success, false);
  assert.deepEqual(verifiedRateSchema.parse(req({ orderId: "order", orderItemId: "item", productId: "product", rating: "5", userId: "unknown" })).body,
    { orderId: "order", orderItemId: "item", productId: "product", rating: 5 });
  assert.equal(verifiedFromLinkTextSchema.safeParse(req({ token: "token", reviewId: "review", body: " " })).success, false);
});

test("CMS and admin coupon preserve date coercion, nulls, refinements and upload bounds", () => {
  const coupon = { code: "FIXTURE", type: "PERCENT", discountValue: "30", startsAt: "2026-01-01", expiresAt: null };
  const dto = adminCreateCouponSchema.parse(req(coupon)).body;
  assert.equal(dto.startsAt?.toISOString(), "2026-01-01T00:00:00.000Z");
  assert.equal(dto.expiresAt, null);
  assert.equal(adminCreateCouponSchema.safeParse(req({ ...coupon, discountValue: 101 })).success, false);
  const entries = { slides: [{ imageUrl: "/sample.png", linkUrl: "/products", isActive: true, unknown: 1 }] };
  const cms = adminPatchHomepageSchema.parse(req({ metadata: entries }, {}, { key: "hero" }));
  assert.deepEqual(cms.body.metadata?.slides, [{ imageUrl: "/sample.png", linkUrl: "/products", isActive: true }]);
  assert.equal(deleteImageSchema.safeParse(req({ publicId: "x".repeat(256) })).success, false);
});

test("bounded arrays reject over-limit input before processing any item", () => {
  let calls = 0;
  const schema = boundedArray(z.string().transform(value => { calls++; return value.trim(); }), 3, 1);
  assert.equal(schema.safeParse(["a", "b", "c", "d"]).success, false);
  assert.equal(calls, 0);
  assert.deepEqual(schema.parse([" a "]), ["a"]);
  assert.equal(calls, 1);
});
