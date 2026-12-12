import type { DayFeedEvent } from "@/lib/calendar-feeds";
import { dayKey, isClockTime } from "@/lib/dates";
import type { Meeting } from "@/lib/meetings";
import type { DayKey, Task } from "@/lib/types";
import { dayTimeline, firstFreeSlot, minutesOf, taskLength } from "./timeline";

/** Finding an opening must not move a deadline, overwrite a time or revive a completed task. */
export function canPlacePriority(task: Task, today: DayKey) {
  return task.status !== "done" && task.focus === today && task.due === today && !task.time;
}

interface WindowInput {
  now: Date;
  task: Task;
  tasks: Task[];
  meetings: Meeting[];
  /** Local calendar occurrences intersecting today, not raw feeds. */
  events: DayFeedEvent[];
  workdayEnd: string;
}

/** Keep a still-free selection on confirmation. Otherwise offer up to three distinct openings. */
export function prioritySlots({ now, task, tasks, meetings, events, workdayEnd }: WindowInput, selected?: number): number[] {
  const today = dayKey(now);
  if (!canPlacePriority(task, today) || !isClockTime(workdayEnd)) return [];
  const { busy } = dayTimeline(today, tasks, meetings, events);
  const length = taskLength(task);
  const slots: number[] = [];
  let cursor = now.getHours() * 60 + now.getMinutes() + 1;
  const end = minutesOf(workdayEnd);
  // A later selection can still fit even after the initial suggestion grid has shifted.
  if (selected !== undefined && selected >= cursor && firstFreeSlot(busy, selected, end, length) === selected) {
    return [selected];
  }
  while (slots.length < 3) {
    const next = firstFreeSlot(busy, cursor, end, length);
    if (next === undefined) break;
    slots.push(next);
    cursor = next + Math.max(length, 60);
  }
  return slots;
}
