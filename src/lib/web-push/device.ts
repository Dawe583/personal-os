"use client";

import { dayKey, isClockTime } from "@/lib/dates";
import { supabase, syncConfigured } from "@/lib/sync/supabase";

const vapidKey = process.env.NEXT_PUBLIC_WEB_PUSH_VAPID_KEY ?? "";
export const pushConfigured = syncConfigured && /^[A-Za-z0-9_-]{87}$/.test(vapidKey)
  && process.env.NEXT_PUBLIC_DISABLE_SW !== "1";
export const PUSH_STATE_KEY = "personal-os:web-push:v1";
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

export function subscribePushState(listener: () => void) {
  function onStorage(event: StorageEvent) {
    if (event.key === PUSH_STATE_KEY || event.key === null) listener();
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

async function api(method: "PUT" | "DELETE", body: object) {
  const { data, error } = await (await supabase()).auth.getSession();
  if (error || !data.session) throw new Error("Sign-in is required");
  return fetch("/api/web-push", {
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
  }));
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
