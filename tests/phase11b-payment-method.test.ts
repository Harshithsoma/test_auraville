import assert from "node:assert/strict";
import { test } from "node:test";
import { getOrderPaymentMethod } from "../backend/src/modules/payments/payment-method";
import { getPaymentMethodDisplay } from "../lib/payment-method-display";

const payment = { razorpayOrderId: "order_local", razorpayPaymentId: "pay_local", status: "paid" };

function event(method: unknown, type = "payment.captured", id = "pay_local", orderId = "order_local") {
  return { event: type, payload: { payment: { entity: { id, order_id: orderId, method } } } };
}

test("known gateway methods have consistent labels", () => {
  for (const [code, label] of Object.entries({
    upi: "UPI", card: "Credit/Debit Card", netbanking: "Net Banking",
    wallet: "Wallet", emi: "EMI", paylater: "Pay Later"
  })) {
    const rawPayload = event(` ${code.toUpperCase()} `);
    const method = getOrderPaymentMethod({ ...payment, rawPayload });
    assert.equal(method, code);
    assert.deepEqual(getPaymentMethodDisplay(method, "paid"), { heading: "Payment method", label });
  }
});

test("only the matching attempt and payment state determine the method", () => {
  for (const rawPayload of [
    null, undefined, "", event(null), event("unknown"), event(""),
    event("card", "payment.captured", "pay_other"),
    event("card", "payment.captured", "pay_local", "order_other"),
    event("card", "payment.failed"),
    { source: "verify", method: "card" }
  ]) {
    assert.equal(getOrderPaymentMethod({ ...payment, rawPayload }), null);
  }
  const failed = { ...payment, status: "failed", razorpayPaymentId: null, rawPayload: event("upi", "payment.failed") };
  assert.equal(getOrderPaymentMethod(failed), "upi");
  assert.equal(getOrderPaymentMethod({ ...failed, razorpayPaymentId: "paid_attempt" }), null);
  assert.equal(getOrderPaymentMethod({ ...failed, status: "created" }), null);
  assert.deepEqual(getPaymentMethodDisplay("upi", "failed"), { heading: "Attempted payment method", label: "UPI" });
  for (const method of [null, undefined, "Online payment", "constructor", " ", "new-method"]) {
    assert.deepEqual(getPaymentMethodDisplay(method, "paid"), { heading: "Payment method", label: "Online payment" });
  }
});
