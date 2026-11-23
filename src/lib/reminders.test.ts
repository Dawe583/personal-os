import { describe, expect, it } from "vitest";
import { DEFAULT_REMINDERS, dueTaskReminders, isDailyReminderDue, reminderContent, taskReminderKey, validReminderTime } from "./reminders";
import type { Habit, Task } from "./types";

const today = "2026-02-02";
const task: Task = { id: "t", title: "Today", status: "todo", priority: 0, order: 0, due: today, createdAt: "" };
const habit: Habit = { id: "h", name: "Walk", emoji: "", color: "", days: [1], log: [], createdAt: "2026-01-01T12:00:00Z" };

describe("reminderContent", () => {
  it("names documents that are expired or inside their notice window", () => {
    const at = "2026-01-01T09:00:00.000Z";
    const doc = (id: string, title: string, expires: string) => ({ id, title, kind: "insurance" as const, expires, notice: 30, createdAt: at, updatedAt: at });
    const docs = [doc("a", "Passport", "2027-01-01"), doc("b", "Car inspection", "2026-04-01"), doc("c", "Gym", "2026-03-01")];
    expect(reminderContent([], [], "2026-03-10", [], [], docs)).toMatchObject({ docCount: 2, docTitles: ["Gym", "Car inspection"] });
    expect(isDailyReminderDue({ ...DEFAULT_REMINDERS, enabled: true }, "2026-03-10", new Date(2026, 2, 10, 12), reminderContent([], [], "2026-03-10", [], [], docs))).toBe(true);
  });

  it("names overdue unpaid invoices", () => {
    const at = "2026-01-01T09:00:00.000Z";
    const invoices = [
      { id: "a", number: "2026001", client: "Acme", issued: "2026-02-01", due: "2026-02-15", amount: 100, currency: "CZK", createdAt: at, updatedAt: at },
      { id: "b", number: "2026002", client: "Beta", issued: "2026-02-01", due: "2026-02-15", amount: 100, currency: "CZK", paidOn: "2026-02-10", createdAt: at, updatedAt: at },
    ];
    expect(reminderContent([], [], "2026-03-10", [], [], [], invoices)).toMatchObject({ invoiceCount: 1, invoiceTitles: ["2026001 Acme"] });
  });

  it("names the people to reach out to and today's birthdays", () => {
    const at = "2026-01-01T09:00:00.000Z";
    const people = [
      { id: "a", name: "Mum", circle: "family" as const, every: 7, touches: [{ id: "t", on: "2026-03-01", kind: "call" as const }], createdAt: at, updatedAt: at },
      { id: "b", name: "Eva", circle: "friends" as const, birthday: "1994-03-10", touches: [], createdAt: at, updatedAt: at },
    ];
    expect(reminderContent([], [], "2026-03-10", [], people)).toMatchObject({ reachOutCount: 1, reachOutTitles: ["Mum"], birthdayCount: 1, birthdayTitles: ["Eva"] });
  });

  it("counts open due tasks, ordering overdue first and limiting titles", () => {
    const tasks = [task, { ...task, title: "Old", due: "2026-01-01" }, { ...task, title: "Older", due: "2025-12-31" }, { ...task, title: "Fourth" }, { ...task, status: "done" as const }, { ...task, due: undefined }, { ...task, due: "2026-02-03" }];
    expect(reminderContent(tasks, [], today)).toEqual({ taskCount: 4, taskTitles: ["Older", "Old", "Today"], habitCount: 0, habitTitles: [], renewalCount: 0, renewalTitles: [], reachOutCount: 0, reachOutTitles: [], birthdayCount: 0, birthdayTitles: [], docCount: 0, docTitles: [], invoiceCount: 0, invoiceTitles: [], taxCount: 0, taxTitles: [], recordCount: 0, recordTitles: [], assetCount: 0, assetTitles: [], timeCount: 0, timeTitles: [], contractCount: 0, contractTitles: [], meetingCount: 0, meetingTitles: [] });
    expect(tasks[0].title).toBe("Today");
  });

  it("includes only active, scheduled, unlogged habits", () => {
    const habits = [habit, { ...habit, archived: true }, { ...habit, days: [2] }, { ...habit, days: [] }, { ...habit, log: [today] }, { ...habit, createdAt: "2026-03-01T12:00:00Z" }];
    expect(reminderContent([], habits, today)).toEqual({ taskCount: 0, taskTitles: [], habitCount: 1, habitTitles: ["Walk"], renewalCount: 0, renewalTitles: [], reachOutCount: 0, reachOutTitles: [], birthdayCount: 0, birthdayTitles: [], docCount: 0, docTitles: [], invoiceCount: 0, invoiceTitles: [], taxCount: 0, taxTitles: [], recordCount: 0, recordTitles: [], assetCount: 0, assetTitles: [], timeCount: 0, timeTitles: [], contractCount: 0, contractTitles: [], meetingCount: 0, meetingTitles: [] });
    expect(reminderContent([], Array.from({ length: 5 }, () => habit), today).habitTitles).toHaveLength(3);
  });

  it("names active subscriptions renewing within a few days", () => {
    const sub = { id: "s", name: "Music", amount: 5, currency: "EUR", cycle: "monthly" as const, next: "2026-01-04", createdAt: "" };
    const subs = [sub, { ...sub, name: "Later", next: "2026-02-06" }, { ...sub, name: "Gone", cancelled: true }];
    expect(reminderContent([], [], today, subs)).toMatchObject({ renewalCount: 1, renewalTitles: ["Music"] });
  });

  it("handles an empty workspace", () => {
    expect(reminderContent([], [], today)).toEqual({ taskCount: 0, taskTitles: [], habitCount: 0, habitTitles: [], renewalCount: 0, renewalTitles: [], reachOutCount: 0, reachOutTitles: [], birthdayCount: 0, birthdayTitles: [], docCount: 0, docTitles: [], invoiceCount: 0, invoiceTitles: [], taxCount: 0, taxTitles: [], recordCount: 0, recordTitles: [], assetCount: 0, assetTitles: [], timeCount: 0, timeTitles: [], contractCount: 0, contractTitles: [], meetingCount: 0, meetingTitles: [] });
  });
});

describe("isDailyReminderDue", () => {
  const prefs = { ...DEFAULT_REMINDERS, enabled: true };
  const content = reminderContent([task], [], today);
  const at = (hour: number, minute = 0) => new Date(2026, 1, 2, hour, minute);

  it("is due at or after the configured local time, once per day", () => {
    expect(isDailyReminderDue(prefs, today, at(8, 59), content)).toBe(false);
    expect(isDailyReminderDue(prefs, today, at(9), content)).toBe(true);
    expect(isDailyReminderDue({ ...prefs, time: "18:30" }, today, at(18, 30), content)).toBe(true);
    expect(isDailyReminderDue({ ...prefs, lastNotified: today }, today, at(23), content)).toBe(false);
    expect(isDailyReminderDue({ ...prefs, lastNotified: "2026-02-01" }, today, at(23), content)).toBe(true);
  });

  it("notifies when only birthdays or reach-outs are due", () => {
    const quiet = reminderContent([], [], today);
    expect(isDailyReminderDue(prefs, today, at(9), { ...quiet, birthdayCount: 1, birthdayTitles: ["Eva"] })).toBe(true);
    expect(isDailyReminderDue(prefs, today, at(9), { ...quiet, reachOutCount: 1, reachOutTitles: ["Mum"] })).toBe(true);
  });

  it("does not notify when disabled, empty or invalid", () => {
    expect(isDailyReminderDue(DEFAULT_REMINDERS, today, at(12), content)).toBe(false);
    expect(isDailyReminderDue(prefs, today, at(12), reminderContent([], [], today))).toBe(false);
    expect(isDailyReminderDue(prefs, today, new Date("bad"), content)).toBe(false);
    for (const time of ["", "9:00", "24:00", "12:60", "oops"]) {
      expect(validReminderTime(time)).toBe(false);
      expect(isDailyReminderDue({ ...prefs, time }, today, at(12), content)).toBe(false);
    }
    expect(isDailyReminderDue(prefs, today, at(12), reminderContent([], [habit], today))).toBe(true);
  });
});

describe("dueTaskReminders", () => {
  const prefs = { ...DEFAULT_REMINDERS, enabled: true };
  const at = (hour: number, minute = 0) => new Date(2026, 1, 2, hour, minute);
  const timed = { ...task, id: "m", title: "Meeting", time: "14:00" };

  it("announces open timed tasks due today from their time for an hour, earliest first", () => {
    const early = { ...timed, id: "e", title: "Call", time: "13:30" };
    expect(dueTaskReminders(prefs, [timed, early, task], today, at(13, 59)).map((t) => t.id)).toEqual(["e"]);
    expect(dueTaskReminders(prefs, [timed, early, task], today, at(14)).map((t) => t.id)).toEqual(["e", "m"]);
    expect(dueTaskReminders(prefs, [timed], today, at(15)).map((t) => t.id)).toEqual(["m"]);
    expect(dueTaskReminders(prefs, [timed], today, at(15, 1))).toEqual([]);
  });

  it("skips done, other-day, already announced tasks and disabled reminders", () => {
    expect(dueTaskReminders(prefs, [{ ...timed, status: "done" }, { ...timed, due: "2026-02-03" }], today, at(14))).toEqual([]);
    expect(dueTaskReminders({ ...prefs, notifiedTasks: [taskReminderKey(timed)] }, [timed], today, at(14))).toEqual([]);
    expect(dueTaskReminders({ ...prefs, notifiedTasks: [taskReminderKey(timed)] }, [{ ...timed, time: "14:05" }], today, at(14, 5))).toHaveLength(1);
    expect(dueTaskReminders(DEFAULT_REMINDERS, [timed], today, at(14))).toEqual([]);
    expect(dueTaskReminders(prefs, [timed], today, new Date("bad"))).toEqual([]);
  });
});
