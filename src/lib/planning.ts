import type { TimeEntry } from "./time";
import type { ID, Task } from "./types";

/** Pure rules of daily planning: task estimates and how a day's plan fits before the end of the workday. */

export const MIN_ESTIMATE = 5;
export const MAX_ESTIMATE = 12 * 60;
export const ESTIMATE_PRESETS = [15, 30, 45, 60, 90, 120] as const;
export const DEFAULT_WORKDAY_END = "17:00";

export const isEstimate = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= MIN_ESTIMATE && v <= MAX_ESTIMATE;

/** One duration for Today, iCalendar exports and the availability shared with guests. */
export const TASK_MINUTES = 30;
export const taskLength = ({ estimateMin }: Pick<Task, "estimateMin">) => isEstimate(estimateMin) ? estimateMin : TASK_MINUTES;

/** Clamped to the allowed range and rounded to 5 minutes; `undefined` for anything that is not a positive number. */
export function cleanEstimate(v: unknown): number | undefined {
  const n = typeof v === "string" ? Number(v) : v;
  if (typeof n !== "number" || !Number.isFinite(n) || n <= 0) return undefined;
  return Math.min(MAX_ESTIMATE, Math.max(MIN_ESTIMATE, Math.round(n / 5) * 5));
}

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

/**
 * Suggested estimate from what similar finished tasks really took: tracked time entries plus focus sessions per task.
 * Peers in the same project win when there are at least two; otherwise any finished task with history. `undefined` without history.
 */
export function suggestEstimate(task: Pick<Task, "id" | "projectId">, tasks: Task[], entries: Pick<TimeEntry, "taskId" | "minutes">[], focusMinutes: Record<ID, number> = {}): number | undefined {
  const spent = new Map<ID, number>(Object.entries(focusMinutes));
  for (const e of entries) if (e.taskId) spent.set(e.taskId, (spent.get(e.taskId) ?? 0) + e.minutes);
  const done = tasks.filter((t) => t.id !== task.id && t.status === "done" && (spent.get(t.id) ?? 0) > 0);
  const peers = task.projectId ? done.filter((t) => t.projectId === task.projectId) : [];
  const pool = peers.length >= 2 ? peers : done;
  if (pool.length === 0) return undefined;
  return cleanEstimate(median(pool.map((t) => spent.get(t.id)!)));
}

/** `45 min`, `1 h 30 min`; the same units read in Czech and English. */
export const formatEstimate = (minutes: number) => {
  const h = Math.floor(minutes / 60), m = minutes % 60;
  return [h && `${h} h`, (m || !h) && `${m} min`].filter(Boolean).join(" ");
};
