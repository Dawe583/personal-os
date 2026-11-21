import { addDays, lastNDays } from "@/lib/dates";
import type { DayKey, HealthDay, WorkoutKind } from "@/lib/types";

export interface HealthPoint {
  date: DayKey;
  sleep: number | null;
  weight: number | null;
  /** Seven-day average of the weights logged so far, for a trend line that ignores day-to-day water swings. */
  trend: number | null;
  minutes: number;
}

const minutesOf = (d?: HealthDay) => d?.workouts.reduce((sum, w) => sum + w.minutes, 0) ?? 0;
const round1 = (n: number) => Math.round(n * 10) / 10;

export function healthSeries(days: HealthDay[], today: DayKey, n: number): HealthPoint[] {
  const byDate = new Map(days.map((d) => [d.date, d]));
  return lastNDays(n, today).map((date) => {
    const d = byDate.get(date);
    const recent = lastNDays(7, date).map((k) => byDate.get(k)?.weight).filter((w): w is number => w !== undefined);
    return {
      date,
      sleep: d?.sleep ?? null,
      weight: d?.weight ?? null,
      trend: recent.length ? round1(recent.reduce((a, b) => a + b, 0) / recent.length) : null,
      minutes: minutesOf(d),
    };
  });
}

/** Average of the nights logged in the `n` days ending today, or null with none. */
export function averageSleep(days: HealthDay[], today: DayKey, n = 7): number | null {
  const from = addDays(today, -(n - 1));
  const nights = days.filter((d) => d.date >= from && d.date <= today && d.sleep !== undefined).map((d) => d.sleep!);
  return nights.length ? nights.reduce((a, b) => a + b, 0) / nights.length : null;
}

/** Hours short of the goal across the logged nights of the last seven days; nights over the goal do not pay it back. */
export function sleepDebt(days: HealthDay[], today: DayKey, goal: number): number {
  const from = addDays(today, -6);
  return days.filter((d) => d.date >= from && d.date <= today && d.sleep !== undefined).reduce((debt, d) => debt + Math.max(0, goal - d.sleep!), 0);
}

export function activeMinutes(days: HealthDay[], today: DayKey, n = 7): number {
  const from = addDays(today, -(n - 1));
  return days.filter((d) => d.date >= from && d.date <= today).reduce((sum, d) => sum + minutesOf(d), 0);
}

/** Days in a row with a workout, ending today; a today without one yet does not break it. */
export function activeStreak(days: HealthDay[], today: DayKey): number {
  const active = new Set(days.filter((d) => d.workouts.length).map((d) => d.date));
  let cursor = active.has(today) ? today : addDays(today, -1);
  let streak = 0;
  while (active.has(cursor)) {
    streak++;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

/** The latest weight up to today and how it changed since the first weight in the `n` days ending today. */
export function weightChange(days: HealthDay[], today: DayKey, n = 30): { latest: number; change: number | null } | null {
  const weighed = days.filter((d) => d.weight !== undefined && d.date <= today);
  const latest = weighed.at(-1);
  if (!latest) return null;
  const from = addDays(today, -(n - 1));
  const first = weighed.find((d) => d.date >= from);
  return { latest: latest.weight!, change: first && first.date !== latest.date ? round1(latest.weight! - first.weight!) : null };
}

/** Minutes per kind of workout over the `n` days ending today, largest first. */
export function minutesByKind(days: HealthDay[], today: DayKey, n: number): { kind: WorkoutKind; minutes: number }[] {
  const from = addDays(today, -(n - 1));
  const totals = new Map<WorkoutKind, number>();
  for (const d of days) if (d.date >= from && d.date <= today) for (const w of d.workouts) totals.set(w.kind, (totals.get(w.kind) ?? 0) + w.minutes);
  return [...totals].map(([kind, minutes]) => ({ kind, minutes })).sort((a, b) => b.minutes - a.minutes);
}
