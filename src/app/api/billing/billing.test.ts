import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as checkoutPOST } from "./checkout/route";
import { POST as portalPOST } from "./portal/route";
import { POST as webhookPOST } from "./webhook/route";

const createClientMock = vi.hoisted(() => vi.fn());
vi.mock("@supabase/supabase-js", () => ({ createClient: createClientMock }));

const user = { id: "user-123", email: "expert@example.com" };
const token = "supabase-access-token";
const origin = "https://personal-os.example";

function sign(payload: string, secret = "whsec_test") {
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = createHmac("sha256", secret).update(`${timestamp}.${payload}`, "utf8").digest("hex");
  return `t=${timestamp},v1=${signature}`;
}

function authRequest(path: string) {
  return new Request(`${origin}${path}`, { method: "POST", headers: { authorization: `Bearer ${token}` } });
}

function selectOnce(result: { data: unknown; error?: unknown }) {
  return { eq: vi.fn(() => ({ maybeSingle: vi.fn().mockResolvedValue(result) })) };
}

function database() {
  const builders: Record<string, {
    select: ReturnType<typeof vi.fn>;
    upsert: ReturnType<typeof vi.fn>;
    insert: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
  }> = {};
  const db = {
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user }, error: null }) },
    from: vi.fn((table: string) => {
      builders[table] ??= {
        select: vi.fn(() => selectOnce({ data: null })),
        upsert: vi.fn().mockResolvedValue({ error: null }),
        insert: vi.fn().mockResolvedValue({ error: null }),
        update: vi.fn(() => ({ eq: vi.fn().mockResolvedValue({ error: null }) })),
      };
      return builders[table];
    }),
  };
  return { db, builders };
}

describe("billing routes", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_123");
    vi.stubEnv("STRIPE_PRICE_EXPERT_MONTHLY", "price_expert");
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", "whsec_test");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://sync.example.supabase.co");
    vi.stubEnv("BILLING_SUPABASE_SECRET", "service-secret");
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    createClientMock.mockReset();
  });

  it("creates checkout only for the authenticated sync user", async () => {
    const { db } = database();
    createClientMock.mockReturnValue(db);
    fetchMock.mockResolvedValue(Response.json({ url: "https://checkout.stripe.com/session" }));
    const response = await checkoutPOST(authRequest("/api/billing/checkout"));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ url: "https://checkout.stripe.com/session" });
    expect(db.auth.getUser).toHaveBeenCalledWith(token);
    const body = String(fetchMock.mock.calls[0][1].body);
    expect(body).toContain("client_reference_id=user-123");
    expect(body).toContain("subscription_data%5Bmetadata%5D%5Buser_id%5D=user-123");
  });

  it("refuses a duplicate checkout while a subscription is usable", async () => {
    const { db, builders } = database();
    builders.billing_accounts = {
      select: vi.fn(() => selectOnce({ data: { stripe_customer_id: "cus_123", status: "active" } })),
      upsert: vi.fn(),
      insert: vi.fn(),
      update: vi.fn(),
    };
    createClientMock.mockReturnValue(db);
    const response = await checkoutPOST(authRequest("/api/billing/checkout"));
    expect(response.status).toBe(409);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("opens the customer portal for the stored customer", async () => {
    const { db, builders } = database();
    builders.billing_accounts = {
      select: vi.fn(() => selectOnce({ data: { stripe_customer_id: "cus_123" } })),
      upsert: vi.fn(),
      insert: vi.fn(),
      update: vi.fn(),
    };
    createClientMock.mockReturnValue(db);
    fetchMock.mockResolvedValue(Response.json({ url: "https://billing.stripe.com/portal" }));
    const response = await portalPOST(authRequest("/api/billing/portal"));
    expect(response.status).toBe(200);
    expect(String(fetchMock.mock.calls[0][1].body)).toContain("customer=cus_123");
  });

  it("verifies the webhook, retrieves the subscription and writes lifecycle state", async () => {
    const { db, builders } = database();
    builders.billing_accounts = {
      select: vi.fn(() => selectOnce({ data: { user_id: user.id } })),
      upsert: vi.fn().mockResolvedValue({ error: null }),
      insert: vi.fn(),
      update: vi.fn(() => ({ eq: vi.fn().mockResolvedValue({ error: null }) })),
    };
    builders.billing_events = {
      select: vi.fn(),
      upsert: vi.fn(),
      insert: vi.fn().mockResolvedValue({ error: null }),
      update: vi.fn(),
    };
    createClientMock.mockReturnValue(db);
    fetchMock.mockResolvedValue(Response.json({
      object: "subscription",
      id: "sub_123",
      customer: "cus_123",
      status: "active",
      cancel_at_period_end: false,
      metadata: { user_id: user.id },
      items: { data: [{ price: { id: "price_expert" }, current_period_end: 1_800_000_000 }] },
    }));
    const payload = JSON.stringify({
      type: "checkout.session.completed",
      data: { object: { object: "checkout.session", mode: "subscription", customer: "cus_123", subscription: "sub_123", client_reference_id: user.id } },
    });
    const response = await webhookPOST(new Request(`${origin}/api/billing/webhook`, {
      method: "POST",
      headers: { "stripe-signature": sign(payload) },
      body: payload,
    }));
    expect(response.status).toBe(200);
    expect(builders.billing_accounts.upsert).toHaveBeenCalledWith(expect.objectContaining({
      user_id: user.id,
      stripe_customer_id: "cus_123",
      stripe_subscription_id: "sub_123",
      status: "active",
      price_id: "price_expert",
    }), { onConflict: "user_id" });
    expect(builders.billing_events.insert).toHaveBeenCalledWith({ user_id: user.id, event: "checkout_completed" });
  });

  it("rejects an invalid webhook signature before any database or Stripe work", async () => {
    const { db } = database();
    createClientMock.mockReturnValue(db);
    const payload = JSON.stringify({ type: "checkout.session.completed", data: { object: {} } });
    const response = await webhookPOST(new Request(`${origin}/api/billing/webhook`, {
      method: "POST",
      headers: { "stripe-signature": "t=1,v1=bad" },
      body: payload,
    }));
    expect(response.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(db.from).not.toHaveBeenCalled();
  });
});
