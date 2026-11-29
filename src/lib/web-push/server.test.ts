import { describe, expect, it, vi } from "vitest";
import webPush from "web-push";
import { inClockRange } from "@/lib/dates";
import { dailyPayload, dispatchAuthorized, dispatchConfigured, localClock, parsePreferences, parseRemove, parseSchedule, pushStatus, readPushBody, sendPush, validEndpoint, vapidDetails } from "./server";

const key = webPush.generateVAPIDKeys().publicKey;
const endpoint = "https://fcm.googleapis.com/fcm/send/sample";
const schedule = {
  subscription: { endpoint, keys: { p256dh: key, auth: "AAAAAAAAAAAAAAAAAAAAAA" } },
  time: "08:30", zone: "Europe/Prague",
};

describe("Web Push request privacy and validation", () => {
  it("accepts only subscription credentials and the reminder time with a named zone", () => {
    expect(parseSchedule(schedule)).toMatchObject({ endpoint, time: "08:30", zone: "Europe/Prague" });
    expect(parseSchedule({ ...schedule, locale: "cs" })).toBeNull();
    expect(parseSchedule({ ...schedule, task: "Private task" })).toBeNull();
    expect(parseSchedule({ ...schedule, zone: "+03:00" })).toBeNull();
    expect(parseSchedule({ ...schedule, zone: "Not/AZone" })).toBeNull();
    expect(parseSchedule({ ...schedule, time: "24:00" })).toBeNull();
    expect(parseSchedule({ ...schedule, subscription: { ...schedule.subscription, keys: { ...schedule.subscription.keys, p256dh: "A".repeat(87) } } })).toBeNull();
    expect(parseRemove({ endpoint, other: true })).toBeNull();
  });

  it("accepts only canonical HTTPS endpoints on the supported browser push services", () => {
    for (const url of [endpoint, "https://updates.push.services.mozilla.com/wpush/v2/example", "https://web.push.apple.com/example"]) {
      expect(validEndpoint(url)).toBe(true);
    }
    for (const url of ["http://fcm.googleapis.com/example", "https://fcm.googleapis.com:444/example",
      "https://fcm.googleapis.com@example.com/example", "https://fcm.googleapis.com.example.com/example",
      "https://example.com/example", "https://fcm.googleapis.com/example#fragment", " https://fcm.googleapis.com/example"]) {
      expect(validEndpoint(url)).toBe(false);
    }
  });

  it("bounds streaming bodies and caps decoded protocol fields", async () => {
    expect(await readPushBody(new Request("https://app.test", { method: "PUT", body: "{}" }))).toEqual({});
    expect(await readPushBody(new Request("https://app.test", { method: "PUT", body: "X".repeat(4097) }))).toBeNull();
    expect(await readPushBody(new Request("https://app.test", { method: "PUT", body: "not json" }))).toBeNull();
  });
});

describe("dispatch", () => {
  it("requires a configured secret and matches it exactly", () => {
    const request = (token: string) => new Request("https://app.test", { headers: { authorization: `Bearer ${token}` } });
    const secret = "a".repeat(32);
    vi.stubEnv("WEB_PUSH_CRON_SECRET", "");
    expect(dispatchConfigured()).toBe(false);
    expect(dispatchAuthorized(request(secret))).toBe(false);
    vi.stubEnv("WEB_PUSH_CRON_SECRET", secret);
    try {
      expect(dispatchConfigured()).toBe(true);
      expect(dispatchAuthorized(request(secret))).toBe(true);
      expect(dispatchAuthorized(request(secret + "a"))).toBe(false);
    } finally { vi.unstubAllEnvs(); }
  });

  it("checks that the VAPID keys match before allowing enrollment", () => {
    const pair = webPush.generateVAPIDKeys();
    vi.stubEnv("NEXT_PUBLIC_WEB_PUSH_VAPID_KEY", pair.publicKey);
    vi.stubEnv("WEB_PUSH_VAPID_PRIVATE_KEY", pair.privateKey);
    vi.stubEnv("WEB_PUSH_VAPID_SUBJECT", "mailto:example@example.test");
    try {
      expect(vapidDetails()).toMatchObject(pair);
      vi.stubEnv("NEXT_PUBLIC_WEB_PUSH_VAPID_KEY", key);
      expect(vapidDetails()).toBeNull();
    } finally { vi.unstubAllEnvs(); }
  });

  it("sends only a generic encrypted Web Push message and discards gone subscriptions", async () => {
    const spy = vi.spyOn(webPush, "sendNotification");
    const vapid = { ...webPush.generateVAPIDKeys(), subject: "mailto:example@example.test" };
    const subscription = { endpoint, p256dh: key, auth_key: schedule.subscription.keys.auth };
    try {
      spy.mockResolvedValue({ statusCode: 201, headers: {}, body: "" });
      expect(await sendPush(subscription, { type: "daily" }, 60, vapid)).toBe("accepted");
      expect(spy).toHaveBeenCalledWith(
        { endpoint, keys: schedule.subscription.keys }, '{"type":"daily"}',
        expect.objectContaining({ TTL: 60, vapidDetails: vapid }),
      );
      spy.mockRejectedValue(new webPush.WebPushError("gone", 410, {}, "", endpoint));
      expect(await sendPush(subscription, { type: "daily" }, 60, vapid)).toBe("gone");
      spy.mockClear();
      expect(await sendPush({ ...subscription, endpoint: "https://example.test" }, { type: "daily" }, 60, vapid)).toBe("failed");
      expect(spy).not.toHaveBeenCalled();
    } finally { spy.mockRestore(); }
  });
});

describe("closed-app preferences and digests", () => {
  const prefs = { endpoint, quietStart: "22:00", quietEnd: "07:00", privatePayload: false, digests: [{ day: "2026-11-29", tasks: 3, habits: 2, meetings: 1 }] };

  it("accepts quiet hours and bare daily counts only", () => {
    expect(parsePreferences(prefs)).toMatchObject({ quiet: { start: "22:00", end: "07:00" }, privatePayload: false, digests: prefs.digests });
    expect(parsePreferences({ ...prefs, quietStart: null, quietEnd: null })).toMatchObject({ quiet: null });
    expect(parsePreferences({ ...prefs, quietEnd: null })).toBeNull();
    expect(parsePreferences({ ...prefs, quietEnd: "22:00" })).toBeNull();
    expect(parsePreferences({ ...prefs, digests: [{ ...prefs.digests[0], titles: ["Pay rent"] }] })).toBeNull();
    expect(parsePreferences({ ...prefs, digests: [{ ...prefs.digests[0], balance: 1200 }] })).toBeNull();
    expect(parsePreferences({ ...prefs, digests: [{ ...prefs.digests[0], tasks: 1000 }] })).toBeNull();
    expect(parsePreferences({ ...prefs, digests: [{ ...prefs.digests[0], day: "2026-02-30" }] })).toBeNull();
    expect(parsePreferences({ ...prefs, digests: [prefs.digests[0], prefs.digests[0]] })).toBeNull();
    expect(parsePreferences({ ...prefs, token: "secret" })).toBeNull();
  });

  it("refuses digests from a private device and never puts counts in a private payload", () => {
    expect(parsePreferences({ ...prefs, privatePayload: true })).toBeNull();
    expect(parsePreferences({ ...prefs, privatePayload: true, digests: [] })).toMatchObject({ privatePayload: true, digests: [] });
    expect(dailyPayload(true, prefs.digests[0])).toEqual({ type: "daily" });
    expect(dailyPayload(false)).toEqual({ type: "daily" });
    expect(dailyPayload(false, prefs.digests[0])).toEqual({ type: "daily", tasks: 3, habits: 2, meetings: 1 });
  });

  it("resolves quiet hours in the device's own zone, wrapping past midnight", () => {
    expect(localClock(new Date("2026-11-29T21:30:00Z"), "Europe/Prague")).toEqual({ day: "2026-11-29", time: "22:30" });
    expect(localClock(new Date("2026-11-29T23:30:00Z"), "Europe/Prague")).toEqual({ day: "2026-11-30", time: "00:30" });
    expect(inClockRange("22:00", "07:00", "23:15")).toBe(true);
    expect(inClockRange("22:00", "07:00", "06:59")).toBe(true);
    expect(inClockRange("22:00", "07:00", "07:00")).toBe(false);
    expect(inClockRange("12:00", "13:00", "12:30")).toBe(true);
    expect(inClockRange("12:00", "13:00", "13:30")).toBe(false);
  });

  it("reports configuration as booleans without exposing values", () => {
    const pair = webPush.generateVAPIDKeys();
    vi.stubEnv("NEXT_PUBLIC_WEB_PUSH_VAPID_KEY", pair.publicKey);
    vi.stubEnv("WEB_PUSH_VAPID_PRIVATE_KEY", pair.privateKey);
    vi.stubEnv("WEB_PUSH_VAPID_SUBJECT", "mailto:example@example.test");
    vi.stubEnv("WEB_PUSH_CRON_SECRET", "short");
    try {
      const status = pushStatus();
      expect(status).toMatchObject({ publicKey: true, vapid: true, pilot: false, scheduler: false });
      expect(Object.values(status).every((value) => typeof value === "boolean")).toBe(true);
      expect(JSON.stringify(status)).not.toContain(pair.privateKey);
    } finally { vi.unstubAllEnvs(); }
  });
});
