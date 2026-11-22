import { createECDH, createHash, ECDH, timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import webPush from "web-push";
import { SYNC_KEY, SYNC_URL } from "@/lib/sync/supabase";

export const PUSH_WINDOW_MS = 15 * 60_000;
const MAX_BODY_BYTES = 4096;

export function validEndpoint(endpoint: unknown): endpoint is string {
  if (typeof endpoint !== "string" || endpoint.length > 2048) return false;
  try {
    const url = new URL(endpoint);
    const host = url.hostname;
    return endpoint === url.href && url.protocol === "https:" && !url.port && !url.username && !url.password
      && !url.hash && url.pathname.length > 1 && (host === "fcm.googleapis.com"
        || host === "updates.push.services.mozilla.com"
        || host === "web.push.apple.com" || host === "webpush.push.apple.com");
  } catch {
    return false;
  }
}

function object(value: unknown, fields: string[]): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value)
    && Object.keys(value).length === fields.length && fields.every((key) => Object.hasOwn(value, key));
}

export function parseSchedule(value: unknown) {
  if (!object(value, ["subscription", "time", "zone"])) return null;
  const { subscription, time, zone } = value;
  if (!object(subscription, ["endpoint", "keys"]) || !validEndpoint(subscription.endpoint)
    || !object(subscription.keys, ["p256dh", "auth"])) return null;
  const { p256dh, auth } = subscription.keys;
  if (typeof p256dh !== "string" || !/^[A-Za-z0-9_-]{87}$/.test(p256dh)
    || typeof auth !== "string" || !/^[A-Za-z0-9_-]{22}$/.test(auth)
    || typeof time !== "string" || !/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(time)
    || typeof zone !== "string" || zone.length > 80 || !/^[A-Za-z][A-Za-z0-9_+/-]*$/.test(zone)) return null;
  try {
    const key = Buffer.from(p256dh, "base64url");
    if (key[0] !== 4 || key.toString("base64url") !== p256dh
      || Buffer.from(auth, "base64url").toString("base64url") !== auth) return null;
    ECDH.convertKey(key, "prime256v1");
    const canonicalZone = new Intl.DateTimeFormat("en", { timeZone: zone }).resolvedOptions().timeZone;
    return { endpoint: subscription.endpoint, p256dh, auth, time, zone: canonicalZone };
  } catch {
    return null;
  }
}

export function parseRemove(value: unknown) {
  return object(value, ["endpoint"]) && validEndpoint(value.endpoint) ? value.endpoint : null;
}

export async function readPushBody(request: Request): Promise<unknown> {
  if (Number(request.headers.get("content-length")) > MAX_BODY_BYTES) return null;
  const reader = request.body?.getReader();
  if (!reader) return null;
  try {
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let size = 0;
    let body = "";
    while (true) {
      const part = await reader.read();
      if (part.done) return JSON.parse(body + decoder.decode());
      size += part.value.byteLength;
      if (size > MAX_BODY_BYTES) return null;
      body += decoder.decode(part.value, { stream: true });
    }
  } catch {
    return null;
  } finally {
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

const authOptions = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
export function database() {
  const secret = process.env.WEB_PUSH_SUPABASE_SECRET;
  return SYNC_URL && secret ? createClient(SYNC_URL, secret, authOptions) : null;
}

export function pilotOwner() {
  const id = process.env.WEB_PUSH_PILOT_USER_ID;
  return id && /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id) ? id.toLowerCase() : null;
}

export async function authenticatedOwner(request: Request) {
  const token = request.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token || !SYNC_URL || !SYNC_KEY) return null;
  const { data, error } = await createClient(SYNC_URL, SYNC_KEY, authOptions).auth.getUser(token);
  return error ? null : data.user?.id ?? null;
}

function cronSecret() {
  const secret = process.env.WEB_PUSH_CRON_SECRET;
  return secret && secret.length >= 32 ? secret : null;
}

export function dispatchConfigured() {
  return cronSecret() !== null;
}

export function dispatchAuthorized(request: Request) {
  const secret = cronSecret();
  const auth = request.headers.get("authorization");
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return !!secret && !!auth && timingSafeEqual(digest(auth), digest(`Bearer ${secret}`));
}

export function vapidDetails() {
  const publicKey = process.env.NEXT_PUBLIC_WEB_PUSH_VAPID_KEY;
  const privateKey = process.env.WEB_PUSH_VAPID_PRIVATE_KEY;
  const subject = process.env.WEB_PUSH_VAPID_SUBJECT;
  if (!publicKey || !privateKey || !subject) return null;
  try {
    const key = createECDH("prime256v1");
    key.setPrivateKey(Buffer.from(privateKey, "base64url"));
    if (key.getPublicKey().toString("base64url") !== publicKey) return null;
    // Safari rejects https://localhost as a VAPID subject.
    if (!/^mailto:[^@\s]+@[^@\s]+\.[^@\s]+$/.test(subject)) return null;
    return { publicKey, privateKey, subject };
  } catch {
    return null;
  }
}

export async function sendDaily(
  subscription: { endpoint: string; p256dh: string; auth_key: string },
  ttl: number,
  vapid: NonNullable<ReturnType<typeof vapidDetails>>,
): Promise<"accepted" | "gone" | "failed"> {
  if (!validEndpoint(subscription.endpoint) || ttl <= 0) return "failed";
  try {
    await webPush.sendNotification({
      endpoint: subscription.endpoint,
      keys: { p256dh: subscription.p256dh, auth: subscription.auth_key },
    }, JSON.stringify({ type: "daily" }), {
      TTL: ttl, timeout: 5000, vapidDetails: vapid, topic: "personal-os-daily",
    });
    return "accepted";
  } catch (error) {
    return error instanceof webPush.WebPushError && [404, 410].includes(error.statusCode) ? "gone" : "failed";
  }
}
