import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getSession = vi.hoisted(() => vi.fn());
vi.mock("@/lib/sync/supabase", () => ({
  syncConfigured: true,
  supabase: async () => ({ auth: { getSession } }),
}));

const endpoint = "https://fcm.googleapis.com/registration";
const keys = { p256dh: "test-key", auth: "test-auth" };
let device: typeof import("./device");
let fetcher: ReturnType<typeof vi.fn>;
let storage: Map<string, string>;
let unsubscribe: ReturnType<typeof vi.fn>;
let subscribe: ReturnType<typeof vi.fn>;
let registration: ServiceWorkerRegistration;

beforeEach(async () => {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_WEB_PUSH_VAPID_KEY", "a".repeat(87));
  vi.stubEnv("NEXT_PUBLIC_DISABLE_SW", "");
  vi.stubEnv("NEXT_PUBLIC_SW_BUILD", "push-build");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-03-02T12:00:00Z"));
  const events = new EventTarget();
  vi.stubGlobal("window", Object.assign(events, { isSecureContext: true, PushManager: class {}, Notification: class {} }));
  storage = new Map();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
  });
  unsubscribe = vi.fn(async () => true);
  const subscription = { endpoint, toJSON: () => ({ endpoint, keys, expirationTime: 24 }), unsubscribe };
  subscribe = vi.fn(async () => subscription);
  registration = {
    active: { scriptURL: "https://personal.example/sw.js?build=push-build", state: "activated" },
    pushManager: { subscribe, getSubscription: async () => subscription },
  } as unknown as ServiceWorkerRegistration;
  vi.stubGlobal("navigator", {
    serviceWorker: { getRegistration: async () => registration },
    locks: { request: (_key: string, callback: () => Promise<unknown>) => callback() },
  });
  fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  getSession.mockResolvedValue({ data: { session: { access_token: "test-session" } }, error: null });
  device = await import("./device");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
  getSession.mockReset();
});

describe("closed-app reminder consent", () => {
  const startsAt = "2026-03-03T00:00:00Z";
  const expiresAt = "2026-04-02T00:00:00Z";
  const confirmSchedule = () => fetcher.mockResolvedValueOnce(Response.json({ startsAt, expiresAt }));
  const saveSchedule = () => device.savePushFromClick(registration, "08:30");

  it("makes no subscription or server request by default", async () => {
    expect(await device.pushOwnsDaily(Date.now())).toBe(false);
    expect(await device.stopPush()).toBe(true);
    expect(subscribe).not.toHaveBeenCalled();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("subscribes in the click and sends only subscription data and the reminder time", async () => {
    confirmSchedule();
    const save = saveSchedule();
    expect(subscribe).toHaveBeenCalledExactlyOnceWith({ userVisibleOnly: true, applicationServerKey: "a".repeat(87) });
    await save;
    const request = fetcher.mock.calls[0][1];
    expect(JSON.parse(request.body)).toEqual({
      subscription: { endpoint, keys }, time: "08:30", zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    });
    expect(await device.pushOwnsDaily(Date.now())).toBe(false);
    expect(await device.pushOwnsDaily(Date.parse(startsAt))).toBe(true);
    expect(await device.pushOwnsDaily(Date.parse(expiresAt))).toBe(false);
    vi.spyOn(registration.pushManager, "getSubscription").mockResolvedValue(null);
    expect(await device.pushOwnsDaily(Date.parse(startsAt))).toBe(false);
  });

  it("does not enroll using a worker from an older release", async () => {
    const oldRegistration = { active: { scriptURL: "https://personal.example/sw.js?build=old", state: "activated" } };
    await expect(device.savePushFromClick(oldRegistration as ServiceWorkerRegistration, "08:30")).rejects.toThrow();
    expect(subscribe).not.toHaveBeenCalled();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("keeps an uncertain enrollment until the server explicitly confirms removal", async () => {
    fetcher.mockRejectedValueOnce(new Error("lost response"));
    await expect(saveSchedule()).rejects.toThrow();
    expect(device.parsePushState(device.pushSnapshot())?.status).toBe("pending");

    fetcher.mockRejectedValueOnce(new Error("offline"));
    expect(await device.stopPush()).toBe(false);
    expect(unsubscribe).toHaveBeenCalledOnce();
    expect(device.parsePushState(device.pushSnapshot())).toMatchObject({ status: "stopping", unsubscribed: true });
    expect(await device.pushOwnsDaily(Date.parse(startsAt))).toBe(false);

    fetcher.mockResolvedValueOnce(new Response(null, { status: 204 }));
    expect(await device.stopPush()).toBe(true);
    expect(device.pushSnapshot()).toBeNull();
  });

  it("clears a first subscription that was definitively rejected", async () => {
    fetcher.mockResolvedValueOnce(new Response(null, { status: 403 }));
    await expect(saveSchedule()).rejects.toThrow();
    expect(unsubscribe).toHaveBeenCalledOnce();
    expect(device.pushSnapshot()).toBeNull();
  });
});

describe("closed-app delivery preferences", () => {
  const digest = { day: "2026-03-02", tasks: 2, habits: 1, meetings: 0 };
  const activate = () => storage.set(device.PUSH_STATE_KEY, JSON.stringify({
    status: "active", endpoint, time: "08:30", startsAt: Date.parse("2026-03-03T00:00:00Z"), expiresAt: Date.parse("2026-04-02T00:00:00Z"),
  }));

  it("defaults to private and rejects malformed or half-set quiet hours", () => {
    expect(device.parsePushPrefs(null)).toEqual({ quietStart: null, quietEnd: null, privatePayload: true });
    expect(device.parsePushPrefs("{bad")).toMatchObject({ privatePayload: true });
    expect(device.parsePushPrefs(JSON.stringify({ quietStart: "22:00", quietEnd: null, privatePayload: false }))).toMatchObject({ privatePayload: true });
  });

  it("keeps preferences on the device until a subscription is active", async () => {
    device.savePushPrefs({ quietStart: "22:00", quietEnd: "07:00" });
    expect(await device.syncPushPrefs([digest])).toBe(false);
    expect(fetcher).not.toHaveBeenCalled();
    expect(device.parsePushPrefs(device.pushPrefsSnapshot())).toMatchObject({ quietStart: "22:00", quietEnd: "07:00" });
  });

  it("never sends counts from a private device and skips unchanged sends", async () => {
    activate();
    device.savePushPrefs({ quietStart: "22:00", quietEnd: "07:00" });
    fetcher.mockResolvedValue(new Response(null, { status: 204 }));
    expect(await device.syncPushPrefs([digest])).toBe(true);
    expect(JSON.parse(fetcher.mock.calls[0][1].body)).toEqual({ endpoint, quietStart: "22:00", quietEnd: "07:00", privatePayload: true, digests: [] });
    expect(await device.syncPushPrefs([digest])).toBe(true);
    expect(fetcher).toHaveBeenCalledOnce();

    device.savePushPrefs({ privatePayload: false });
    await device.syncPushPrefs([digest]);
    expect(fetcher.mock.calls[1][1].method).toBe("PATCH");
    expect(JSON.parse(fetcher.mock.calls[1][1].body)).toMatchObject({ privatePayload: false, digests: [digest] });
  });

  it("retries a send the server did not confirm", async () => {
    activate();
    fetcher.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(new Response(null, { status: 204 }));
    expect(await device.syncPushPrefs([])).toBe(false);
    expect(await device.syncPushPrefs([])).toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("sends a test push only to the active endpoint and reports rate limits", async () => {
    expect(await device.sendTestPush()).toBe("failed");
    activate();
    fetcher.mockResolvedValueOnce(new Response(null, { status: 202 })).mockResolvedValueOnce(Response.json({}, { status: 429 }));
    expect(await device.sendTestPush()).toBe("sent");
    expect(fetcher.mock.calls[0][0]).toBe("/api/web-push/test");
    expect(JSON.parse(fetcher.mock.calls[0][1].body)).toEqual({ endpoint });
    expect(await device.sendTestPush()).toBe("tryLater");
  });

  it("accepts only boolean server status", async () => {
    fetcher.mockResolvedValueOnce(Response.json({ publicKey: true, vapid: false, database: true, pilot: true, scheduler: false }));
    expect(await device.fetchPushStatus()).toMatchObject({ publicKey: true, vapid: false });
    fetcher.mockResolvedValueOnce(Response.json({ publicKey: "key" }));
    expect(await device.fetchPushStatus()).toBeNull();
    fetcher.mockRejectedValueOnce(new Error("offline"));
    expect(await device.fetchPushStatus()).toBeNull();
  });
});
