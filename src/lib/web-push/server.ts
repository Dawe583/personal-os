import { createECDH, createHash, ECDH, timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import webPush from "web-push";
import { isClockTime } from "@/lib/dates";
import { SYNC_KEY, SYNC_URL } from "@/lib/sync/supabase";

export const PUSH_WINDOW_MS = 15 * 60_000;
export const TEST_COOLDOWN_MS = 30_000;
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

export type Digest = { day: string; tasks: number; habits: number; meetings: number };
const count = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 999;
const validDay = (day: unknown): day is string => typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day)
  && !Number.isNaN(Date.parse(`${day}T00:00:00Z`)) && new Date(`${day}T00:00:00Z`).toISOString().startsWith(day);

/** Device preferences plus up to two daily digests of bare counts; a private device may not send any. */
export function parsePreferences(value: unknown) {
  if (!object(value, ["endpoint", "quietStart", "quietEnd", "privatePayload", "digests"]) || !validEndpoint(value.endpoint)) return null;
  const { endpoint, quietStart, quietEnd, privatePayload, digests } = value;
  const quiet = quietStart === null && quietEnd === null ? null
    : isClockTime(quietStart) && isClockTime(quietEnd) && quietStart !== quietEnd ? { start: quietStart, end: quietEnd } : undefined;
  if (quiet === undefined || typeof privatePayload !== "boolean" || !Array.isArray(digests) || digests.length > 2
    || (privatePayload && digests.length > 0)) return null;
  const parsed: Digest[] = [];
  for (const digest of digests) {
    if (!object(digest, ["day", "tasks", "habits", "meetings"]) || !validDay(digest.day)
      || !count(digest.tasks) || !count(digest.habits) || !count(digest.meetings)
      || parsed.some((item) => item.day === digest.day)) return null;
    parsed.push({ day: digest.day, tasks: digest.tasks, habits: digest.habits, meetings: digest.meetings });
  }
  return { endpoint, quiet, privatePayload, digests: parsed };
}

/** Wall-clock day and time of an instant in a named zone. */
export function localClock(at: Date, zone: string) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  }).formatToParts(at).map((part) => [part.type, part.value]));
  return { day: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

export type PushPayload = { type: "test" } | { type: "daily" } | ({ type: "daily" } & Omit<Digest, "day">);

/** The only shapes a push may carry: a message type and, when the device opted out of private mode, three counts. */
export function dailyPayload(privatePayload: boolean, digest?: Digest): PushPayload {
  return privatePayload || !digest ? { type: "daily" }
    : { type: "daily", tasks: digest.tasks, habits: digest.habits, meetings: digest.meetings };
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

/** Which server pieces are configured, as booleans only, for the Settings status panel. */
export function pushStatus() {
  return {
    publicKey: /^[A-Za-z0-9_-]{87}$/.test(process.env.NEXT_PUBLIC_WEB_PUSH_VAPID_KEY ?? ""),
    vapid: vapidDetails() !== null,
    database: !!SYNC_URL && !!process.env.WEB_PUSH_SUPABASE_SECRET,
    pilot: pilotOwner() !== null,
    scheduler: dispatchConfigured(),
  };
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

export async function sendPush(
  subscription: { endpoint: string; p256dh: string; auth_key: string },
  payload: PushPayload,
  ttl: number,
  vapid: NonNullable<ReturnType<typeof vapidDetails>>,
): Promise<"accepted" | "gone" | "failed"> {
  if (!validEndpoint(subscription.endpoint) || ttl <= 0) return "failed";
  try {
    await webPush.sendNotification({
      endpoint: subscription.endpoint,
      keys: { p256dh: subscription.p256dh, auth: subscription.auth_key },
    }, JSON.stringify(payload), {
      TTL: ttl, timeout: 5000, vapidDetails: vapid, topic: `personal-os-${payload.type}`,
    });
    return "accepted";
  } catch (error) {
    return error instanceof webPush.WebPushError && [404, 410].includes(error.statusCode) ? "gone" : "failed";
  }
}
