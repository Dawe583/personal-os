"use client";

import { dayKey, isClockTime } from "@/lib/dates";
import { supabase, syncConfigured } from "@/lib/sync/supabase";

const vapidKey = process.env.NEXT_PUBLIC_WEB_PUSH_VAPID_KEY ?? "";
/** Which build-time pieces this client has, shown in the Settings status panel. */
export const pushClientStatus = {
  publicKey: /^[A-Za-z0-9_-]{87}$/.test(vapidKey), sync: syncConfigured, worker: process.env.NEXT_PUBLIC_DISABLE_SW !== "1",
};
export const pushConfigured = pushClientStatus.publicKey && pushClientStatus.sync && pushClientStatus.worker;
export const PUSH_STATE_KEY = "personal-os:web-push:v1";
export const PUSH_PREFS_KEY = "personal-os:web-push-prefs:v1";
const CHANGE = "personal-os:web-push";
const LEASE_MS = 30 * 86_400_000;

type PushState = {
  status: "pending" | "active" | "stopping";
  endpoint: string;
  time: string;
  startsAt: number;
  expiresAt: number;
  unsubscribed?: boolean;
};

export type PushPrefs = { quietStart: string | null; quietEnd: string | null; privatePayload: boolean; synced?: string };
export type PushDigest = { day: string; tasks: number; habits: number; meetings: number };
export type PushStatus = { publicKey: boolean; vapid: boolean; database: boolean; pilot: boolean; scheduler: boolean };
const DEFAULT_PREFS: PushPrefs = { quietStart: null, quietEnd: null, privatePayload: true };
const plainPrefs = ({ quietStart, quietEnd, privatePayload }: PushPrefs) => ({ quietStart, quietEnd, privatePayload });

export function pushSupported() {
  return typeof window !== "undefined" && window.isSecureContext && "serviceWorker" in navigator
    && "PushManager" in window && "Notification" in window && !!navigator.locks;
}

export function pushSnapshot() {
  try { return localStorage.getItem(PUSH_STATE_KEY); } catch { return null; }
}

export function parsePushState(raw: string | null): PushState | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as PushState;
    return value && ["pending", "active", "stopping"].includes(value.status)
      && typeof value.endpoint === "string" && value.endpoint.startsWith("https://") && isClockTime(value.time)
      && Number.isFinite(value.startsAt) && Number.isFinite(value.expiresAt) && value.expiresAt > value.startsAt ? value : null;
  } catch {
    return null;
  }
}

export function pushPrefsSnapshot() {
  try { return localStorage.getItem(PUSH_PREFS_KEY); } catch { return null; }
}

/** Device-only delivery preferences; anything malformed falls back to private with no quiet hours. */
export function parsePushPrefs(raw: string | null): PushPrefs {
  try {
    const value = raw ? JSON.parse(raw) as PushPrefs : null;
    const quiet = value && ((value.quietStart === null && value.quietEnd === null)
      || (isClockTime(value.quietStart) && isClockTime(value.quietEnd) && value.quietStart !== value.quietEnd));
    return quiet && typeof value.privatePayload === "boolean" ? value : DEFAULT_PREFS;
  } catch {
    return DEFAULT_PREFS;
  }
}

export function savePushPrefs(patch: Omit<Partial<PushPrefs>, "synced">) {
  localStorage.setItem(PUSH_PREFS_KEY, JSON.stringify(plainPrefs({ ...parsePushPrefs(pushPrefsSnapshot()), ...patch })));
  window.dispatchEvent(new Event(CHANGE));
}

export function subscribePushState(listener: () => void) {
  function onStorage(event: StorageEvent) {
    if (event.key === PUSH_STATE_KEY || event.key === PUSH_PREFS_KEY || event.key === null) listener();
  }
  window.addEventListener(CHANGE, listener);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(CHANGE, listener);
    window.removeEventListener("storage", onStorage);
  };
}

function save(state: PushState | null) {
  if (state) localStorage.setItem(PUSH_STATE_KEY, JSON.stringify(state));
  else localStorage.removeItem(PUSH_STATE_KEY);
  window.dispatchEvent(new Event(CHANGE));
}

export function pushWorkerReady(registration: ServiceWorkerRegistration) {
  return !!registration.active && registration.active.state === "activated"
    && new URL(registration.active.scriptURL).searchParams.get("build") === process.env.NEXT_PUBLIC_SW_BUILD;
}

export async function pushOwnsDaily(now: number): Promise<boolean> {
  if (!pushConfigured) return false;
  const state = parsePushState(pushSnapshot());
  if (!state || state.unsubscribed || now < state.startsAt || now >= state.expiresAt) return false;
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    return (await registration?.pushManager.getSubscription())?.endpoint === state.endpoint;
  } catch {
    return false;
  }
}

export async function pushDeliveredToday(today: string) {
  try {
    const receipt = await caches.match("/daily-push-receipt", { cacheName: "pos-reminder-receipts" });
    if (!receipt) return false;
    const deliveredAt = Number(await receipt.text());
    return Number.isFinite(deliveredAt) && dayKey(new Date(deliveredAt)) === today;
  } catch {
    return false;
  }
}

async function api(method: "PUT" | "PATCH" | "POST" | "DELETE", body: object, path = "/api/web-push") {
  const { data, error } = await (await supabase()).auth.getSession();
  if (error || !data.session) throw new Error("Sign-in is required");
  return fetch(path, {
    method, body: JSON.stringify(body), signal: AbortSignal.timeout(8000),
    credentials: "omit", cache: "no-store",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session.access_token}` },
  });
}

function lock<T>(task: () => Promise<T>): Promise<T> {
  return navigator.locks.request(PUSH_STATE_KEY, task) as Promise<T>;
}

export function savePushFromClick(registration: ServiceWorkerRegistration, time: string): Promise<void> {
  if (!pushConfigured || !pushSupported() || !pushWorkerReady(registration) || !isClockTime(time)) return Promise.reject(new Error("Push unavailable"));
  if (parsePushState(pushSnapshot())?.status === "stopping") return Promise.reject(new Error("Push removal pending"));

  // Safari requires subscribe() in the click handler, before any awaited work.
  const attempt = registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: vapidKey });
  void attempt.catch(() => {});
  return attempt.then((subscription) => lock(async () => {
    const previous = parsePushState(pushSnapshot());
    if (previous?.status === "stopping") throw new Error("Push removal pending");
    const { p256dh, auth } = subscription.toJSON().keys ?? {};
    if (!p256dh || !auth) throw new Error("Incomplete push subscription");
    const { endpoint } = subscription;

    if (previous && previous.endpoint !== endpoint) {
      if (!(await api("DELETE", { endpoint: previous.endpoint })).ok) throw new Error("Could not remove old subscription");
      save(null);
    }

    const now = new Date();
    const tomorrow = new Date(now.getTime()).setHours(24, 0, 0, 0);
    const same = previous?.endpoint === endpoint && previous.expiresAt > now.getTime() ? previous : null;
    const pending: PushState = {
      status: "pending", endpoint, time, startsAt: same?.startsAt ?? tomorrow, expiresAt: now.getTime() + LEASE_MS,
    };
    save(pending);
    const result = await api("PUT", {
      subscription: { endpoint, keys: { p256dh, auth } },
      time, zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    });
    if (!result.ok) {
      // These statuses are definitive rejections. An ambiguous failure keeps the pending state,
      // since the server may have committed before the response was lost.
      if ([400, 403, 404, 409].includes(result.status)) {
        save(same);
        if (!same) await subscription.unsubscribe().catch(() => false);
      }
      throw new Error("Could not save push schedule");
    }
    const { startsAt, expiresAt } = await result.json();
    const first = Date.parse(startsAt);
    const expiry = Date.parse(expiresAt);
    if (!Number.isFinite(first) || !Number.isFinite(expiry) || expiry <= first) throw new Error("Invalid push schedule");
    save({ ...pending, status: "active", startsAt: first, expiresAt: expiry });
    // A re-created server row starts private with no quiet hours, so the preferences must be sent again.
    localStorage.setItem(PUSH_PREFS_KEY, JSON.stringify(plainPrefs(parsePushPrefs(pushPrefsSnapshot()))));
  }));
}

/** Sends preferences, plus count-only digests when the device is not private, if they changed since the last confirmed send. */
export async function syncPushPrefs(digests: PushDigest[]): Promise<boolean> {
  const state = parsePushState(pushSnapshot());
  if (!pushConfigured || state?.status !== "active" || !navigator.locks) return false;
  return lock(async () => {
    const stored = parsePushPrefs(pushPrefsSnapshot());
    const prefs = plainPrefs(stored);
    const body = { endpoint: state.endpoint, ...prefs, digests: prefs.privatePayload ? [] : digests };
    const key = JSON.stringify(body);
    if (stored.synced === key) return true;
    const result = await api("PATCH", body).catch(() => null);
    if (!result?.ok) return false;
    // Another tab may have edited the preferences mid-request; only then is the send stale.
    if (JSON.stringify(plainPrefs(parsePushPrefs(pushPrefsSnapshot()))) === JSON.stringify(prefs)) {
      localStorage.setItem(PUSH_PREFS_KEY, JSON.stringify({ ...prefs, synced: key }));
    }
    return true;
  });
}

export async function sendTestPush(): Promise<"sent" | "tryLater" | "failed"> {
  const state = parsePushState(pushSnapshot());
  if (state?.status !== "active") return "failed";
  const result = await api("POST", { endpoint: state.endpoint }, "/api/web-push/test").catch(() => null);
  return result?.status === 202 ? "sent" : result?.status === 429 ? "tryLater" : "failed";
}

/** Server configuration as booleans; null when offline or the server cannot answer. */
export async function fetchPushStatus(): Promise<PushStatus | null> {
  try {
    const result = await fetch("/api/web-push", { credentials: "omit", cache: "no-store", signal: AbortSignal.timeout(8000) });
    const value = result.ok ? await result.json() as PushStatus : null;
    return value && ["publicKey", "vapid", "database", "pilot", "scheduler"].every((key) => typeof value[key as keyof PushStatus] === "boolean") ? value : null;
  } catch {
    return null;
  }
}

export async function stopPush(): Promise<boolean> {
  if (!parsePushState(pushSnapshot()) || !navigator.locks) return !parsePushState(pushSnapshot());
  return lock(async () => {
    const state = parsePushState(pushSnapshot());
    if (!state) return true;
    const stopping = { ...state, status: "stopping" } as const;
    save(stopping);
    const unsubscribe = async () => {
      if (state.unsubscribed) return true;
      const registration = await navigator.serviceWorker.getRegistration();
      if (!registration?.active) return false;
      const current = await registration.pushManager.getSubscription();
      return current?.endpoint !== state.endpoint || await current.unsubscribe();
    };
    const [removed, unsubscribed] = await Promise.all([
      api("DELETE", { endpoint: state.endpoint }).then((result) => result.ok, () => false),
      unsubscribe().catch(() => false),
    ]);
    if (removed) save(null);
    else save({ ...stopping, unsubscribed });
    return removed;
  });
}
