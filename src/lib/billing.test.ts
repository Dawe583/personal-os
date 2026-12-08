import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { billingAccountFromRow, billingStatus, expertAccess, expertEntitlement } from "./billing";
import { checkoutBillingWrite, subscriptionBillingWrite, verifyStripeSignature } from "./billing-server";

const secret = "whsec_test_secret";
const payload = JSON.stringify({ id: "evt_1", type: "checkout.session.completed" });

function sign(body = payload, timestamp = Math.floor(Date.now() / 1000), key = secret) {
  const signature = createHmac("sha256", key).update(`${timestamp}.${body}`, "utf8").digest("hex");
  return `t=${timestamp},v1=${signature}`;
}

describe("billing entitlements", () => {
  it("keeps access only while a subscription is valid or recoverable", () => {
    expect(expertEntitlement(undefined)).toBe("free");
    expect(expertEntitlement({ status: "active" })).toBe("active");
    expect(expertEntitlement({ status: "trialing" })).toBe("trialing");
    expect(expertEntitlement({ status: "past_due" })).toBe("past_due");
    expect(expertAccess("active")).toBe(true);
    expect(expertAccess("trialing")).toBe(true);
    expect(expertAccess("past_due")).toBe(true);
    expect(expertAccess("free")).toBe(false);
    expect(billingStatus("canceled")).toBe("canceled");
    expect(billingStatus(" bogus ")).toBeUndefined();
  });

  it("normalizes the account row read through row-level security", () => {
    expect(billingAccountFromRow({
      user_id: "user-1",
      stripe_customer_id: "cus_1",
      stripe_subscription_id: "sub_1",
      status: "active",
      price_id: "price_1",
      current_period_end: "2027-01-01T00:00:00.000Z",
      cancel_at_period_end: false,
    })).toMatchObject({ userId: "user-1", customerId: "cus_1", subscriptionId: "sub_1", status: "active", priceId: "price_1" });
  });
});

describe("stripe webhook security and extraction", () => {
  it("accepts a correctly signed payload and rejects tampering", () => {
    expect(verifyStripeSignature(payload, sign(), secret)).toBe(true);
    expect(verifyStripeSignature(`${payload} `, sign(), secret)).toBe(false);
    expect(verifyStripeSignature(payload, sign(payload, Math.floor(Date.now() / 1000), "whsec_wrong"), secret)).toBe(false);
    expect(verifyStripeSignature(payload, null, secret)).toBe(false);
  });

  it("rejects signatures outside the replay tolerance", () => {
    const timestamp = Math.floor(Date.now() / 1000) - 400;
    expect(verifyStripeSignature(payload, sign(payload, timestamp), secret)).toBe(false);
  });

  it("extracts the account identity from checkout completion", () => {
    expect(checkoutBillingWrite({
      object: "checkout.session",
      mode: "subscription",
      customer: "cus_123",
      subscription: "sub_123",
      client_reference_id: "user-123",
    })).toEqual({ userId: "user-123", customerId: "cus_123", subscriptionId: "sub_123" });
    expect(checkoutBillingWrite({ object: "checkout.session", mode: "payment" })).toBeUndefined();
  });

  it("extracts subscription state and period metadata", () => {
    expect(subscriptionBillingWrite({
      object: "subscription",
      id: "sub_123",
      customer: "cus_123",
      status: "active",
      cancel_at_period_end: true,
      metadata: { user_id: "user-123" },
      items: { data: [{ price: { id: "price_expert" }, current_period_end: 1_800_000_000 }] },
    })).toEqual({
      userId: "user-123",
      customerId: "cus_123",
      subscriptionId: "sub_123",
      status: "active",
      priceId: "price_expert",
      currentPeriodEnd: new Date(1_800_000_000_000).toISOString(),
      cancelAtPeriodEnd: true,
    });
  });
});
