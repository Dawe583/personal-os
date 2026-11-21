import { isScheduled } from "./dates";
import type { DayKey, Habit, Task } from "./types";

export interface ReminderPreferences {
  enabled: boolean;
  time: string;
  lastNotified?: DayKey;
}

export const DEFAULT_REMINDERS: ReminderPreferences = { enabled: false, time: "09:00" };
export const validReminderTime = (time: string): boolean => /^([01]\d|2[0-3]):[0-5]\d$/.test(time);

export function reminderContent(tasks: Task[], habits: Habit[], today: DayKey) {
  const due = tasks.filter((task) => task.status !== "done" && task.due && task.due <= today)
    .sort((a, b) => a.due!.localeCompare(b.due!) || a.order - b.order);
  const pending = habits.filter((habit) => !habit.archived && isScheduled(habit, today) && !habit.log.includes(today));
  return {
    taskCount: due.length,
    taskTitles: due.slice(0, 3).map((task) => task.title),
    habitCount: pending.length,
    habitTitles: pending.slice(0, 3).map((habit) => habit.name),
  };
}

export type ReminderContent = ReturnType<typeof reminderContent>;

export function isDailyReminderDue(prefs: ReminderPreferences, today: DayKey, now: Date, content: ReminderContent): boolean {
  if (!prefs.enabled || prefs.lastNotified === today || !validReminderTime(prefs.time) || !Number.isFinite(now.getTime())) return false;
  const [hour, minute] = prefs.time.split(":").map(Number);
  return now.getHours() * 60 + now.getMinutes() >= hour * 60 + minute && content.taskCount + content.habitCount > 0;
}
