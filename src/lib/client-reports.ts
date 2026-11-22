import { addDays, dayKey, weekdayOf } from "./dates";
import type { Task } from "./types";

export const REPORT_TASK_LIMIT = 15;
export const REPORT_TITLE_LIMIT = 200;
export const REPORT_BODY_LIMIT = 4000;
export type ReportDraft = { title: string; body: string };
export type ReportTask = Pick<Task, "title" | "status" | "due">;

export function reportWeek(date = new Date()) {
  const today = dayKey(date);
  return addDays(today, -((weekdayOf(today) + 6) % 7));
}

export function isReportWeek(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return false;
  const date = new Date(value + "T00:00:00Z");
  return date.getUTCDay() === 1 && date.toISOString().slice(0, 10) === value;
}
