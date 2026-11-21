import { addDays, dayKey, fromDayKey } from "./dates";
import type { DayKey, Task } from "./types";

/** A calendar month, `YYYY-MM`. */
export type MonthKey = string;

export const monthOf = (day: DayKey): MonthKey => day.slice(0, 7);

export function addMonths(month: MonthKey, n: number): MonthKey {
  const [y, m] = month.split("-").map(Number);
  return dayKey(new Date(y, m - 1 + n, 1)).slice(0, 7);
}

/** Days shown for `month`: whole weeks starting on `weekStartsOn`, padded with the neighbouring months. */
export function monthGrid(month: MonthKey, weekStartsOn: 0 | 1): DayKey[] {
  const first = `${month}-01`;
  const [y, m] = month.split("-").map(Number);
  const daysInMonth = new Date(y, m, 0).getDate();
  const lead = (fromDayKey(first).getDay() - weekStartsOn + 7) % 7;
  const weeks = Math.ceil((lead + daysInMonth) / 7);
  const start = addDays(first, -lead);
  return Array.from({ length: weeks * 7 }, (_, i) => addDays(start, i));
}

/** Open tasks first (timed ones by time, then by priority and board order), finished ones last. */
function compareForDay(a: Task, b: Task): number {
  return Number(a.status === "done") - Number(b.status === "done") || (a.time ?? "24:00").localeCompare(b.time ?? "24:00") || b.priority - a.priority || a.order - b.order;
}

export function tasksByDue(tasks: Task[]): Map<DayKey, Task[]> {
  const days = new Map<DayKey, Task[]>();
  for (const task of tasks) {
    if (!task.due) continue;
    const list = days.get(task.due);
    if (list) list.push(task);
    else days.set(task.due, [task]);
  }
  for (const list of days.values()) list.sort(compareForDay);
  return days;
}

/** A past day that still holds unfinished work. */
export function isOverdueDay(tasks: Task[] | undefined, day: DayKey, today: DayKey): boolean {
  return day < today && !!tasks?.some((t) => t.status !== "done");
}

/** Where an arrow key moves the selection in the month grid. */
export function moveDay(day: DayKey, key: string, weekStartsOn: 0 | 1): DayKey | null {
  switch (key) {
    case "ArrowLeft":
      return addDays(day, -1);
    case "ArrowRight":
      return addDays(day, 1);
    case "ArrowUp":
      return addDays(day, -7);
    case "ArrowDown":
      return addDays(day, 7);
    case "Home":
      return addDays(day, -((fromDayKey(day).getDay() - weekStartsOn + 7) % 7));
    case "End":
      return addDays(day, 6 - ((fromDayKey(day).getDay() - weekStartsOn + 7) % 7));
    case "PageUp":
      return shiftMonth(day, -1);
    case "PageDown":
      return shiftMonth(day, 1);
    default:
      return null;
  }
}

/** Same day of the month `n` months away, clamped to that month's last day (31 Jan → 28 Feb). */
export function shiftMonth(day: DayKey, n: number): DayKey {
  const month = addMonths(monthOf(day), n);
  const [y, m] = month.split("-").map(Number);
  const last = new Date(y, m, 0).getDate();
  return `${month}-${String(Math.min(Number(day.slice(8)), last)).padStart(2, "0")}`;
}
