import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

function worker(clients: { url: string; focus: () => Promise<void> }[] = [], language = "en") {
  const handlers: Record<string, (event: unknown) => void> = {};
  const openWindow = vi.fn().mockResolvedValue(undefined);
  const showNotification = vi.fn().mockResolvedValue(undefined);
  let locked = false;
  const putUnderLock = vi.fn();
  const put = vi.fn(async () => { putUnderLock(locked); });
  const request = vi.fn(async (_key: string, show: () => Promise<void>) => {
    locked = true;
    try { await show(); } finally { locked = false; }
  });
  runInNewContext(readFileSync("public/sw.js", "utf8"), {
    URL,
    Response,
    caches: { open: vi.fn().mockResolvedValue({ put }) },
    self: {
      location: new URL("https://personal.example/sw.js"),
      addEventListener: (type: string, handler: (event: unknown) => void) => { handlers[type] = handler; },
      clients: { matchAll: vi.fn().mockResolvedValue(clients), openWindow },
      navigator: { language, locks: { request } },
      registration: { showNotification },
    },
  });
  const click = async (data?: { url: string }) => {
    const close = vi.fn();
    let pending;
    handlers.notificationclick({ notification: { data, close }, waitUntil: (promise: Promise<void>) => { pending = promise; } });
    await pending;
    expect(close).toHaveBeenCalledOnce();
  };
  const push = async (data: unknown) => {
    let pending;
    handlers.push({ data: { json: () => data }, waitUntil: (promise: Promise<void>) => { pending = promise; } });
    await pending;
  };
  return { click, openWindow, push, put, putUnderLock, request, showNotification };
}

describe("reminder notification clicks", () => {
  it("focuses an existing app client", async () => {
    const focus = vi.fn().mockResolvedValue(undefined);
    const { click, openWindow } = worker([{ url: "https://personal.example/tasks", focus }]);
    await click();
    expect(focus).toHaveBeenCalledOnce();
    expect(openWindow).not.toHaveBeenCalled();
  });

  it("opens the app or a same-origin notification target when no window exists", async () => {
    const { click, openWindow } = worker();
    await click();
    expect(openWindow).toHaveBeenLastCalledWith("https://personal.example/");
    await click({ url: "/tasks" });
    expect(openWindow).toHaveBeenLastCalledWith("https://personal.example/tasks");
    await click({ url: "https://other.example/" });
    expect(openWindow).toHaveBeenLastCalledWith("https://personal.example/");
  });
});

describe("closed-app reminder push events", () => {
  it("shows a generic notification with no app window and ignores payload text or navigation", async () => {
    const { push, put, putUnderLock, request, showNotification } = worker([], "cs-CZ");
    await push({ type: "daily", body: "Private task", url: "https://other.example" });
    expect(showNotification).toHaveBeenCalledExactlyOnceWith("Personal OS", expect.objectContaining({
      body: "Otevřete Personal OS a zkontrolujte dnešní plán.", tag: "personal-os-daily", data: { url: "/" },
    }));
    expect(put).toHaveBeenCalledExactlyOnceWith("/daily-push-receipt", expect.any(Response));
    expect(request).toHaveBeenCalledExactlyOnceWith("personal-os:reminders:v1", expect.any(Function));
    expect(putUnderLock).toHaveBeenCalledExactlyOnceWith(true);
  });

  it("shows only validated counts from a non-private digest", async () => {
    const { push, showNotification } = worker();
    await push({ type: "daily", tasks: 3, habits: 2, meetings: 1, titles: ["Pay rent"] });
    expect(showNotification).toHaveBeenLastCalledWith("Personal OS", expect.objectContaining({ body: "Today: 3 tasks, 2 habits, 1 meetings." }));
    await push({ type: "daily", tasks: "Pay rent", habits: 2, meetings: 1 });
    expect(showNotification).toHaveBeenLastCalledWith("Personal OS", expect.objectContaining({ body: "Open Personal OS to check today's plan." }));
    expect(JSON.stringify(showNotification.mock.calls)).not.toContain("Pay rent");
  });

  it("shows a test push without claiming the daily slot", async () => {
    const { push, put, showNotification } = worker();
    await push({ type: "test", body: "Private" });
    expect(showNotification).toHaveBeenCalledExactlyOnceWith("Personal OS", expect.objectContaining({
      body: "Test notification works.", tag: "personal-os-test", data: { url: "/settings#reminders" },
    }));
    expect(put).not.toHaveBeenCalled();
  });

  it("ignores unrelated pushes", async () => {
    const { push, showNotification } = worker();
    await push({ type: "other" });
    expect(showNotification).not.toHaveBeenCalled();
  });
});
