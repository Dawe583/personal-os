import { createHmac, timingSafeEqual } from "node:crypto";
import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import { billingStatus, type BillingStatus } from "./billing";

const STRIPE_API = "https://api.stripe.com/v1";
const SIGNATURE_TOLERANCE_SECONDS = 300;

export interface BillingConfig {
  stripeSecret: string;
  expertPriceId: string;
  webhookSecret?: string;
  supabaseUrl: string;
  supabaseSecret: string;
}

function httpsUrl(value: string | undefined): string | undefined {
  try {
    const url = new URL(value ?? "");
    return url.protocol === "https:" && !url.username && !url.password ? url.href.replace(/\/$/, "") : undefined;
  } catch {
    return undefined;
  }
}

export function billingConfig({ webhook = false }: { webhook?: boolean } = {}): BillingConfig | undefined {
  const stripeSecret = process.env.STRIPE_SECRET_KEY;
  const expertPriceId = process.env.STRIPE_PRICE_EXPERT_MONTHLY;
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  const supabaseUrl = httpsUrl(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const supabaseSecret = process.env.BILLING_SUPABASE_SECRET ?? process.env.WEB_PUSH_SUPABASE_SECRET;
  if (!stripeSecret?.startsWith("sk_") || !expertPriceId?.startsWith("price_") || !supabaseUrl || !supabaseSecret) return undefined;
  if (webhook && !webhookSecret?.startsWith("whsec_")) return undefined;
  return { stripeSecret, expertPriceId, webhookSecret, supabaseUrl, supabaseSecret };
}

export function billingDatabase(config: BillingConfig): SupabaseClient {
  return createClient(config.supabaseUrl, config.supabaseSecret, { auth: { persistSession: false, autoRefreshToken: false } });
}

function bearer(request: Request): string | undefined {
  const value = request.headers.get("authorization");
  return value?.startsWith("Bearer ") ? value.slice(7) : undefined;
}

export async function authenticatedBillingUser(request: Request, db: SupabaseClient): Promise<User | undefined> {
  const token = bearer(request);
  if (!token) return undefined;
  const { data, error } = await db.auth.getUser(token);
  return error ? undefined : data.user ?? undefined;
}

interface StripeResponse {
  id?: string;
  url?: string;
  error?: { message?: string };
}

/** Small Stripe REST client. The API is form-encoded and stable; keeping it here avoids a server dependency in the local-first bundle. */
export async function stripeRequest(path: string, secret: string, params: Record<string, string | boolean | undefined>): Promise<StripeResponse> {
  const body = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) body.set(key, String(value));
  }
  const response = await fetch(`${STRIPE_API}${path}`, {
    method: "POST",
    headers: { authorization: `Bearer ${secret}`, "content-type": "application/x-www-form-urlencoded" },
    body,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  const json = await response.json().catch(() => ({})) as StripeResponse;
  if (!response.ok) throw new Error(json.error?.message ?? "Stripe request failed");
  return json;
}

export async function stripeRetrieve(path: string, secret: string): Promise<unknown> {
  const response = await fetch(`${STRIPE_API}${path}`, {
    headers: { authorization: `Bearer ${secret}` },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  const json = await response.json().catch(() => ({})) as StripeResponse;
  if (!response.ok) throw new Error(json.error?.message ?? "Stripe request failed");
  return json;
}

export function verifyStripeSignature(payload: string, header: string | null, secret: string, nowMs = Date.now()): boolean {
  if (!header || !secret) return false;
  const parts = new Map<string, string[]>();
  for (const item of header.split(",")) {
    const [key, value] = item.split("=", 2);
    if (!key || !value) continue;
    parts.set(key, [...parts.get(key) ?? [], value]);
  }
  const timestamp = Number(parts.get("t")?.[0]);
  if (!Number.isSafeInteger(timestamp) || Math.abs(nowMs / 1000 - timestamp) > SIGNATURE_TOLERANCE_SECONDS) return false;
  const expected = createHmac("sha256", secret).update(`${timestamp}.${payload}`, "utf8").digest();
  return (parts.get("v1") ?? []).some((signature) => {
    if (!/^[a-f0-9]{64}$/i.test(signature)) return false;
    const received = Buffer.from(signature, "hex");
    return received.length === expected.length && timingSafeEqual(received, expected);
  });
}

export interface BillingWrite {
  userId?: string;
  customerId: string;
  subscriptionId?: string;
  status?: BillingStatus;
  priceId?: string;
  currentPeriodEnd?: string;
  cancelAtPeriodEnd?: boolean;
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value ? value : undefined;
}

function object(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

function unixTime(value: unknown): string | undefined {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? new Date(value * 1000).toISOString() : undefined;
}

export function checkoutBillingWrite(session: unknown): BillingWrite | undefined {
  const data = object(session);
  if (!data || data.object !== "checkout.session" || data.mode !== "subscription") return undefined;
  const metadata = object(data.metadata);
  const userId = text(data.client_reference_id) ?? text(metadata?.user_id);
  const customerId = text(data.customer);
  if (!userId || !customerId) return undefined;
  return {
    userId,
    customerId,
    subscriptionId: text(data.subscription),
  };
}

export function subscriptionBillingWrite(subscription: unknown): BillingWrite | undefined {
  const data = object(subscription);
  if (!data || data.object !== "subscription") return undefined;
  const customerId = text(data.customer);
  if (!customerId) return undefined;
  const metadata = object(data.metadata);
  const items = object(data.items);
  const firstItem = Array.isArray(items?.data) ? object(items.data[0]) : undefined;
  const price = object(firstItem?.price);
  return {
    userId: text(metadata?.user_id),
    customerId,
    subscriptionId: text(data.id),
    status: billingStatus(data.status),
    priceId: text(price?.id),
    currentPeriodEnd: unixTime(firstItem?.current_period_end) ?? unixTime(data.current_period_end),
    cancelAtPeriodEnd: data.cancel_at_period_end === true,
  };
}

/** First-party conversion events stay minimal and server-owned; they are for activation/cancellation analysis, not ad tracking. */
export async function recordBillingEvent(db: SupabaseClient, userId: string | undefined, event: string): Promise<void> {
  if (!userId) return;
  const { error } = await db.from("billing_events").insert({ user_id: userId, event });
  if (error) throw error;
}

/** Webhook writes are service-role only. User-owned rows are inserted by checkout metadata; later subscription events can update by customer id. */
export async function writeBillingAccount(db: SupabaseClient, write: BillingWrite): Promise<void> {
  const row: Record<string, string | boolean | null> = {
    stripe_customer_id: write.customerId,
    updated_at: new Date().toISOString(),
  };
  if (write.subscriptionId !== undefined) row.stripe_subscription_id = write.subscriptionId;
  if (write.status !== undefined) row.status = write.status;
  if (write.priceId !== undefined) row.price_id = write.priceId;
  if (write.currentPeriodEnd !== undefined) row.current_period_end = write.currentPeriodEnd;
  if (write.cancelAtPeriodEnd !== undefined) row.cancel_at_period_end = write.cancelAtPeriodEnd;
  if (write.userId) {
    const { error } = await db.from("billing_accounts").upsert({ user_id: write.userId, ...row }, { onConflict: "user_id" });
    if (error) throw error;
    return;
  }
  const { error } = await db.from("billing_accounts").update(row).eq("stripe_customer_id", write.customerId);
  if (error) throw error;
}
