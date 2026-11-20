import type { DayKey, Habit } from "./types";

export function dayKey(d: Date = new Date()): DayKey {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function fromDayKey(key: DayKey): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(key: DayKey, n: number): DayKey {
  const d = fromDayKey(key);
  d.setDate(d.getDate() + n);
  return dayKey(d);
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
