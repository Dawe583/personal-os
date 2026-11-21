import { describe, expect, it } from "vitest";
import { DEFAULT_REMINDERS, isDailyReminderDue, reminderContent, validReminderTime } from "./reminders";
import type { Habit, Task } from "./types";

const today = "2026-02-02";
const task: Task = { id: "t", title: "Today", status: "todo", priority: 0, order: 0, due: today, createdAt: "" };
const habit: Habit = { id: "h", name: "Walk", emoji: "", color: "", days: [1], log: [], createdAt: "2026-01-01T12:00:00Z" };

describe("reminderContent", () => {
  it("counts open due tasks, ordering overdue first and limiting titles", () => {
    const tasks = [task, { ...task, title: "Old", due: "2026-01-01" }, { ...task, title: "Older", due: "2025-12-31" }, { ...task, title: "Fourth" }, { ...task, status: "done" as const }, { ...task, due: undefined }, { ...task, due: "2026-02-03" }];
    expect(reminderContent(tasks, [], today)).toEqual({ taskCount: 4, taskTitles: ["Older", "Old", "Today"], habitCount: 0, habitTitles: [] });
    expect(tasks[0].title).toBe("Today");
  });

  it("includes only active, scheduled, unlogged habits", () => {
    const habits = [habit, { ...habit, archived: true }, { ...habit, days: [2] }, { ...habit, days: [] }, { ...habit, log: [today] }, { ...habit, createdAt: "2026-03-01T12:00:00Z" }];
    expect(reminderContent([], habits, today)).toEqual({ taskCount: 0, taskTitles: [], habitCount: 1, habitTitles: ["Walk"] });
    expect(reminderContent([], Array.from({ length: 5 }, () => habit), today).habitTitles).toHaveLength(3);
  });

  it("handles an empty workspace", () => {
    expect(reminderContent([], [], today)).toEqual({ taskCount: 0, taskTitles: [], habitCount: 0, habitTitles: [] });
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
