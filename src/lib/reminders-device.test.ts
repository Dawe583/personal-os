import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_REMINDERS } from "./reminders";
import { checkDailyReminder, refreshReminders, REMINDERS_KEY, reminderBody, saveReminderPreferences, showReminder, useReminders } from "./reminders-device";
import * as push from "./web-push/device";

const { workspace } = vi.hoisted(() => ({ workspace: {
  hydrated: true,
  tasks: [{ id: "t", title: "Plan", status: "todo", due: "2026-02-02", order: 0 }],
  habits: [],
  budget: { currency: "EUR", categories: [], transactions: [], subscriptions: [] },
  settings: { locale: "en" },
} }));
vi.mock("./store", () => ({ useStore: { getState: () => workspace } }));

describe("device reminders", () => {
  let storage: Map<string, string>;
  let showNotification: ReturnType<typeof vi.fn>;
  let notification: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 1, 2, 10));
    storage = new Map();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => { storage.set(key, value); },
    });
    notification = vi.fn(function () {});
    Object.assign(notification, { permission: "granted" });
    vi.stubGlobal("Notification", notification);
    vi.stubGlobal("window", { isSecureContext: true, Notification: notification, focus: vi.fn() });
    showNotification = vi.fn().mockResolvedValue(undefined);
    let queue = Promise.resolve();
    vi.stubGlobal("navigator", {
      locks: { request: vi.fn((_key, callback) => { const next = queue.then(callback); queue = next.catch(() => {}); return next; }) },
      serviceWorker: { getRegistration: vi.fn().mockResolvedValue({}), ready: Promise.resolve({ showNotification }) },
    });
    useReminders.setState({ ...DEFAULT_REMINDERS }, true);
    workspace.hydrated = true;
    workspace.settings.locale = "en";
  });

  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

  it("normalizes corrupt preferences and refreshes changes made in other tabs", () => {
    storage.set(REMINDERS_KEY, "bad");
    refreshReminders();
    expect(useReminders.getState()).toEqual(DEFAULT_REMINDERS);
    saveReminderPreferences({ enabled: true });
    expect(JSON.parse(storage.get(REMINDERS_KEY)!)).toMatchObject({ enabled: true, time: "09:00" });
    storage.set(REMINDERS_KEY, JSON.stringify({ enabled: false, time: "18:00", lastNotified: "2026-02-01" }));
    refreshReminders();
    expect(useReminders.getState()).toEqual({ enabled: false, time: "18:00", lastNotified: "2026-02-01" });
    saveReminderPreferences({ time: "bad" });
    expect(useReminders.getState().time).toBe("18:00");
    storage.set(REMINDERS_KEY, JSON.stringify({ enabled: "yes", time: "25:00", lastNotified: 123 }));
    refreshReminders();
    expect(useReminders.getState()).toEqual({ ...DEFAULT_REMINDERS, lastNotified: undefined });
  });

  it("serializes competing checks and persists the claim before delivery", async () => {
    saveReminderPreferences({ enabled: true });
    showNotification.mockImplementation(async () => {
      expect(JSON.parse(storage.get(REMINDERS_KEY)!).lastNotified).toBe("2026-02-02");
    });
    await Promise.all([checkDailyReminder(), checkDailyReminder(), checkDailyReminder()]);
    expect(showNotification).toHaveBeenCalledTimes(1);
    expect(showNotification).toHaveBeenCalledWith("Reminders", expect.objectContaining({ tag: "personal-os-daily", body: "Tasks due or overdue: 1 — Plan" }));
  });

  it("does not deliver when disabled, not hydrated, denied or unable to claim storage", async () => {
    await checkDailyReminder();
    saveReminderPreferences({ enabled: true });
    workspace.hydrated = false;
    await checkDailyReminder();
    workspace.hydrated = true;
    Object.assign(notification, { permission: "denied" });
    await checkDailyReminder();
    Object.assign(notification, { permission: "granted" });
    vi.stubGlobal("localStorage", { getItem: () => storage.get(REMINDERS_KEY), setItem: () => { throw new Error("blocked"); } });
    await expect(checkDailyReminder()).rejects.toThrow("blocked");
    expect(showNotification).not.toHaveBeenCalled();
  });

  it("does not retry delivery failures on the same day", async () => {
    saveReminderPreferences({ enabled: true });
    showNotification.mockRejectedValueOnce(new Error("delivery"));
    await expect(checkDailyReminder()).rejects.toThrow("delivery");
    await checkDailyReminder();
    expect(showNotification).toHaveBeenCalledTimes(1);
  });

  it("falls back to Notification only when no service worker registration exists", async () => {
    vi.mocked(navigator.serviceWorker.getRegistration).mockResolvedValue(undefined);
    await showReminder("Test", "cs");
    expect(notification).toHaveBeenCalledWith("Připomínky", expect.objectContaining({ body: "Test", tag: "personal-os-daily" }));
    expect(showNotification).not.toHaveBeenCalled();
  });

  const NO_PEOPLE = { reachOutCount: 0, reachOutTitles: [], birthdayCount: 0, birthdayTitles: [], docCount: 0, docTitles: [], invoiceCount: 0, invoiceTitles: [], recordCount: 0, recordTitles: [], assetCount: 0, assetTitles: [], timeCount: 0, timeTitles: [], contractCount: 0, contractTitles: [], meetingCount: 0, meetingTitles: [] };

  it("localizes task and habit content and leaves empty content empty", () => {
    expect(reminderBody({ taskCount: 1, taskTitles: ["Plan"], habitCount: 2, habitTitles: ["Walk", "Read"], renewalCount: 0, renewalTitles: [], taxCount: 0, taxTitles: [], ...NO_PEOPLE }, "cs")).toBe("Úkoly s dnešním nebo prošlým termínem: 1 — Plan\nNávyky ke splnění: 2 — Walk, Read");
    expect(reminderBody({ taskCount: 0, taskTitles: [], habitCount: 0, habitTitles: [], renewalCount: 1, renewalTitles: ["Music"], taxCount: 0, taxTitles: [], ...NO_PEOPLE }, "en")).toBe("Subscriptions renewing soon: 1 — Music");
    expect(reminderBody({ taskCount: 0, taskTitles: [], habitCount: 0, habitTitles: [], renewalCount: 0, renewalTitles: [], taxCount: 0, taxTitles: [], ...NO_PEOPLE }, "en")).toBe("");
    expect(reminderBody({ taskCount: 0, taskTitles: [], habitCount: 0, habitTitles: [], renewalCount: 0, renewalTitles: [], taxCount: 0, taxTitles: [], reachOutCount: 2, reachOutTitles: ["Mum", "Tom"], birthdayCount: 1, birthdayTitles: ["Eva"], docCount: 0, docTitles: [], invoiceCount: 0, invoiceTitles: [], recordCount: 0, recordTitles: [], assetCount: 0, assetTitles: [], timeCount: 0, timeTitles: [], contractCount: 0, contractTitles: [], meetingCount: 0, meetingTitles: [] }, "en")).toBe("Birthdays today: 1 — Eva\nTime to reach out: 2 — Mum, Tom");
    expect(reminderBody({ ...NO_PEOPLE, taskCount: 0, taskTitles: [], habitCount: 0, habitTitles: [], renewalCount: 0, renewalTitles: [], taxCount: 0, taxTitles: [], docCount: 1, docTitles: ["STK"] }, "cs")).toBe("Termíny: 1 — STK");
  });

  it("announces a timed task once, alongside the daily reminder", async () => {
    saveReminderPreferences({ enabled: true });
    workspace.tasks.push({ id: "m", title: "Meeting", status: "todo", due: "2026-02-02", order: 1, time: "09:30" } as never);
    try {
      await checkDailyReminder();
      await checkDailyReminder();
      expect(showNotification).toHaveBeenCalledTimes(2);
      expect(showNotification).toHaveBeenCalledWith("Reminders", expect.objectContaining({ tag: "personal-os-task:m@2026-02-02T09:30", body: "09:30 Meeting" }));
      expect(JSON.parse(storage.get(REMINDERS_KEY)!)).toMatchObject({ lastNotified: "2026-02-02", notifiedTasks: ["m@2026-02-02T09:30"] });
    } finally {
      workspace.tasks.pop();
    }
  });

  it("leaves timed tasks on-device while the push pilot owns daily delivery", async () => {
    const ownsDaily = vi.spyOn(push, "pushOwnsDaily").mockResolvedValue(true);
    saveReminderPreferences({ enabled: true });
    workspace.tasks.push({ id: "m", title: "Meeting", status: "todo", due: "2026-02-02", order: 1, time: "09:30" } as never);
    try {
      await checkDailyReminder();
      expect(showNotification).toHaveBeenCalledExactlyOnceWith("Reminders", expect.objectContaining({
        tag: "personal-os-task:m@2026-02-02T09:30",
      }));
      expect(JSON.parse(storage.get(REMINDERS_KEY)!)).not.toHaveProperty("lastNotified");
      ownsDaily.mockResolvedValue(false);
      await checkDailyReminder();
      expect(showNotification).toHaveBeenLastCalledWith("Reminders", expect.objectContaining({ tag: "personal-os-daily" }));
    } finally {
      workspace.tasks.pop();
      ownsDaily.mockRestore();
    }
  });

  it("does not repeat a daily push on the day the user opts out", async () => {
    saveReminderPreferences({ enabled: true });
    const match = vi.fn(async () => new Response(String(Date.now())));
    vi.stubGlobal("caches", { match });
    await checkDailyReminder();
    expect(match).toHaveBeenCalledWith("/daily-push-receipt", { cacheName: "pos-reminder-receipts" });
    expect(showNotification).not.toHaveBeenCalled();
  });

  it("does not restore old preferences if the user saves during a push lookup", async () => {
    saveReminderPreferences({ enabled: true });
    const ownsDaily = vi.spyOn(push, "pushOwnsDaily").mockImplementation(async () => {
      saveReminderPreferences({ enabled: false, time: "18:00" });
      return false;
    });
    try {
      await checkDailyReminder();
      refreshReminders();
      expect(useReminders.getState()).toMatchObject({ enabled: false, time: "18:00" });
      expect(showNotification).not.toHaveBeenCalled();
    } finally {
      ownsDaily.mockRestore();
    }
  });
});
