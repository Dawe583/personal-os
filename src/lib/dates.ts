import type { DayKey, Habit, Recurrence } from "./types";

export function dayKey(d: Date = new Date()): DayKey {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** A local clock time, `HH:MM` on a 24-hour clock. */
export const isClockTime = (value: unknown): value is string => typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

/** Whether a clock time falls in a range that may wrap past midnight; the end is exclusive. */
export const inClockRange = (start: string, end: string, time: string): boolean =>
  start <= end ? time >= start && time < end : time >= start || time < end;

export function fromDayKey(key: DayKey): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(key: DayKey, n: number): DayKey {
  const d = fromDayKey(key);
  d.setDate(d.getDate() + n);
  return dayKey(d);
}

/** Same day of the month `n` months later, or that month's last day when it is shorter. */
export function addMonthsClamped(key: DayKey, n: number, preferredDay?: number): DayKey {
  const [y, m, d] = key.split("-").map(Number);
  const lastDay = new Date(y, m - 1 + n + 1, 0).getDate();
  return dayKey(new Date(y, m - 1 + n, Math.min(preferredDay ?? d, lastDay)));
}

/**
 * Due date of the occurrence that follows a repeating task completed on `today`.
 * It keeps the rhythm of the old due date (same weekday; monthly tasks retain their original day of month)
 * and always lands after `today`,
 * so finishing a long-overdue task does not file another overdue one.
 */
export function nextDue(recurrence: Recurrence | null | undefined, due: DayKey | undefined, today: DayKey = dayKey(), monthlyDay?: number): DayKey | undefined {
  if (!recurrence || recurrence === "none") return undefined;
  const base = due ?? today;
  if (recurrence === "monthly") {
    const preferredDay = monthlyDay && Number.isInteger(monthlyDay) && monthlyDay <= 31 ? monthlyDay : undefined;
    let n = 1;
    while (addMonthsClamped(base, n, preferredDay) <= today) n++;
    return addMonthsClamped(base, n, preferredDay);
  }
  if (recurrence === "weekly") {
    const behind = base < today ? Math.floor(diffDays(today, base) / 7) * 7 : 0;
    return addDays(base, behind + 7);
  }
  let next = addDays(base < today ? today : base, 1);
  if (recurrence === "weekdays") while (weekdayOf(next) === 0 || weekdayOf(next) === 6) next = addDays(next, 1);
  return next;
}

export function diffDays(a: DayKey, b: DayKey): number {
  return Math.round((fromDayKey(a).getTime() - fromDayKey(b).getTime()) / 86_400_000);
}

export function lastNDays(n: number, end: DayKey = dayKey()): DayKey[] {
  return Array.from({ length: n }, (_, i) => addDays(end, i - (n - 1)));
}

/** The seven days ending today. Every weekly review (Habits and Assistant) counts this same window. */
export const REVIEW_DAYS = 7;

export function reviewWindow(today: DayKey = dayKey()): DayKey[] {
  return lastNDays(REVIEW_DAYS, today);
}

export function weekdayOf(key: DayKey): number {
  return fromDayKey(key).getDay();
}

type HabitSchedule = Pick<Habit, "days"> & Partial<Pick<Habit, "createdAt">>;

export function isHabitActive(habit: Partial<Pick<Habit, "createdAt">>, key: DayKey): boolean {
  return !habit.createdAt || key >= dayKey(new Date(habit.createdAt));
}

export function isScheduled(habit: HabitSchedule, key: DayKey): boolean {
  return isHabitActive(habit, key) && habit.days.includes(weekdayOf(key));
}

/**
 * Current streak in scheduled days. An unfinished today does not break the streak;
 * unscheduled days are skipped.
 */
export function currentStreak(habit: Pick<Habit, "days" | "log">, today: DayKey = dayKey()): number {
  if (habit.days.length === 0) return 0;
  const done = new Set(habit.log);
  const first = [...done].sort()[0];
  if (!first) return 0;
  let streak = 0;
  let cursor = today;
  if (!done.has(cursor)) cursor = addDays(cursor, -1);
  while (cursor >= first) {
    if (isScheduled(habit, cursor)) {
      if (!done.has(cursor)) break;
      streak++;
    }
    cursor = addDays(cursor, -1);
  }
  return streak;
}

export function bestStreak(habit: Pick<Habit, "days" | "log">): number {
  if (habit.log.length === 0 || habit.days.length === 0) return 0;
  const sorted = [...new Set(habit.log)].sort();
  const done = new Set(sorted);
  let best = 0;
  let run = 0;
  let cursor = sorted[0];
  const end = sorted[sorted.length - 1];
  while (cursor <= end) {
    if (isScheduled(habit, cursor)) {
      if (done.has(cursor)) {
        run++;
        best = Math.max(best, run);
      } else run = 0;
    }
    cursor = addDays(cursor, 1);
  }
  return best;
}

/** Share of scheduled days completed across `days`, 0..1. */
export function completionRate(habits: (HabitSchedule & Pick<Habit, "log">)[], days: DayKey[]): number {
  let scheduled = 0;
  let done = 0;
  for (const h of habits) {
    const log = new Set(h.log);
    for (const d of days) {
      if (!isScheduled(h, d)) continue;
      scheduled++;
      if (log.has(d)) done++;
    }
  }
  return scheduled === 0 ? 0 : done / scheduled;
}

export function habitTrend(habits: (HabitSchedule & Pick<Habit, "log">)[], today: DayKey): { day: DayKey; rate: number | null }[] {
  return lastNDays(30, today).map((day) => ({ day, rate: habits.some((h) => isScheduled(h, day)) ? Math.round(completionRate(habits, [day]) * 100) : null }));
}

export function dueLabelKind(due: DayKey | undefined, today: DayKey = dayKey()): "none" | "overdue" | "today" | "tomorrow" | "later" {
  if (!due) return "none";
  const d = diffDays(due, today);
  if (d < 0) return "overdue";
  if (d === 0) return "today";
  if (d === 1) return "tomorrow";
  return "later";
}

export interface DayActivity {
  day: DayKey;
  /** Habits completed that day, out of the `total` scheduled. */
  done: number;
  total: number;
}

/** Completed and scheduled habit counts for each of `days`. */
export function habitActivity(habits: (HabitSchedule & Pick<Habit, "log">)[], days: DayKey[]): DayActivity[] {
  const logs = habits.map((h) => new Set(h.log));
  return days.map((day) => {
    let done = 0;
    let total = 0;
    habits.forEach((h, i) => {
      if (!isScheduled(h, day)) return;
      total++;
      if (logs[i].has(day)) done++;
    });
    return { day, done, total };
  });
}

/** Heatmap intensity: 0 for nothing done, 4 for every scheduled habit done. Any progress shows as at least 1. */
export function activityLevel(done: number, total: number): 0 | 1 | 2 | 3 | 4 {
  if (total <= 0 || done <= 0) return 0;
  if (done >= total) return 4;
  return Math.min(3, 1 + Math.floor((done / total) * 3)) as 1 | 2 | 3;
}
