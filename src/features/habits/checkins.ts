import { addDays, dayKey, isHabitActive, isScheduled } from "@/lib/dates";
import type { DayKey, Habit } from "@/lib/types";

/** A historical log is not permission to change a date outside the current schedule. */
export function habitDay(habit: Habit, day: DayKey, today: DayKey) {
  if (habit.archived || !isHabitActive(habit, day)) return "inactive";
  if (!isScheduled(habit, day)) return "rest";
  if (day > today) return "future";
  return habit.log.includes(day) ? "done" : "due";
}

function nextScheduledDay(habit: Habit, today: DayKey): DayKey | null {
  const tomorrow = addDays(today, 1);
  const created = habit.createdAt ? dayKey(new Date(habit.createdAt)) : tomorrow;
  const start = created > tomorrow ? created : tomorrow;
  // A weekly schedule repeats in seven local dates, not seven 24-hour durations.
  for (let i = 0; i < 7; i++) {
    const day = addDays(start, i);
    if (isScheduled(habit, day)) return day;
  }
  return null;
}

/** Keep source order even when a check-in changes, so the button stays under the user's finger. */
export function checkinsForToday(habits: Habit[], today: DayKey) {
  const scheduled: Habit[] = [];
  const rest: { habit: Habit; next: DayKey | null }[] = [];
  let done = 0;
  for (const habit of habits) {
    if (habit.archived) continue;
    const state = habitDay(habit, today, today);
    if (state === "due" || state === "done") {
      scheduled.push(habit);
      if (state === "done") done++;
    } else {
      rest.push({ habit, next: nextScheduledDay(habit, today) });
    }
  }
  return { scheduled, rest, done };
}
