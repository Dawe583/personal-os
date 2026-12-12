import { weekDays } from "./format";
import type { DayKey, Task } from "./types";

/** Open work due this week. Missing estimates stay visible alongside known effort. */
export function weeklyTaskLoad(
  tasks: readonly Pick<Task, "status" | "due" | "estimateMin">[],
  anchor: DayKey,
  weekStartsOn: 0 | 1,
) {
  const days = new Set(weekDays(anchor, weekStartsOn));
  let estimatedMinutes = 0;
  let unestimatedCount = 0;
  for (const { status, due, estimateMin } of tasks) {
    if (status === "done" || !due || !days.has(due)) continue;
    if (estimateMin && estimateMin > 0) estimatedMinutes += estimateMin;
    else unestimatedCount++;
  }
  return { estimatedMinutes, unestimatedCount };
}
