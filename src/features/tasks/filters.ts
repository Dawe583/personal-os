import { isRecurring, subtaskProgress } from "@/lib/domain";
import type { DayKey, Task } from "@/lib/types";

/** Quick filters on Tasks. They narrow whatever project is on screen, in every view. */
export const QUICK_FILTERS = ["all", "high", "recurring", "subtasks", "overdue"] as const;
export type QuickFilter = (typeof QUICK_FILTERS)[number];

export function matchesQuickFilter(task: Task, filter: QuickFilter, today: DayKey): boolean {
  switch (filter) {
    case "all":
      return true;
    case "high":
      return task.priority === 3;
    case "recurring":
      return isRecurring(task);
    case "subtasks":
      return subtaskProgress(task) !== null;
    case "overdue":
      return task.status !== "done" && !!task.due && task.due < today;
  }
}

/** Open tasks behind each filter, for the numbers on the chips. */
export function quickFilterCounts(tasks: Task[], today: DayKey): Record<QuickFilter, number> {
  const open = tasks.filter((t) => t.status !== "done");
  return Object.fromEntries(QUICK_FILTERS.map((f) => [f, open.filter((t) => matchesQuickFilter(t, f, today)).length])) as Record<QuickFilter, number>;
}
