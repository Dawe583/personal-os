import { describe, expect, it, vi } from "vitest";
import webPush from "web-push";
import { dispatchAuthorized, dispatchConfigured, parseRemove, parseSchedule, readPushBody, sendDaily, validEndpoint, vapidDetails } from "./server";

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
      expect(await sendDaily(subscription, 60, vapid)).toBe("accepted");
      expect(spy).toHaveBeenCalledWith(
        { endpoint, keys: schedule.subscription.keys }, '{"type":"daily"}',
        expect.objectContaining({ TTL: 60, vapidDetails: vapid }),
      );
      spy.mockRejectedValue(new webPush.WebPushError("gone", 410, {}, "", endpoint));
      expect(await sendDaily(subscription, 60, vapid)).toBe("gone");
      spy.mockClear();
      expect(await sendDaily({ ...subscription, endpoint: "https://example.test" }, 60, vapid)).toBe("failed");
      expect(spy).not.toHaveBeenCalled();
    } finally { spy.mockRestore(); }
  });
});
