import type { DayFeedEvent } from "@/lib/calendar-feeds";
import { addDays, dayKey, fromDayKey, isClockTime } from "@/lib/dates";
import type { Meeting } from "@/lib/meetings";
import type { DayKey, Task } from "@/lib/types";
import { firstFreeSlot, minutesOf, taskLength } from "./timeline";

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
  const previous = addDays(today, -1);
  const from = fromDayKey(today).getTime();
  const to = fromDayKey(addDays(today, 1)).getTime();
  const blocks: { start: number; end: number }[] = [];

  // Use local wall time like the timeline. Include overnight commitments even
  // if they started yesterday, and never round a partially busy minute down.
  const clip = (instant: number, upper: boolean) => {
    if (instant <= from) return 0;
    if (instant >= to) return 1440;
    const d = new Date(instant);
    const partial = upper && (d.getSeconds() || d.getMilliseconds()) ? 1 : 0;
    return d.getHours() * 60 + d.getMinutes() + partial;
  };
  const block = (start: number, end: number) => {
    if (end > from && start < to && end > start) blocks.push({ start: clip(start, false), end: clip(end, true) });
  };
  for (const event of events) {
    if (event.transparent) continue;
    if (event.allDay) return [];
    block(event.start, event.end);
  }
  for (const meeting of meetings) {
    if (meeting.status === "cancelled") continue;
    const start = Date.parse(meeting.startsAt);
    block(start, start + meeting.minutes * 60_000);
  }
  for (const other of tasks) {
    if (other.status === "done" || !isClockTime(other.time) || (other.due !== today && other.due !== previous)) continue;
    const start = minutesOf(other.time) - (other.due === previous ? 1440 : 0);
    blocks.push({ start, end: start + taskLength(other) });
  }

  const length = taskLength(task);
  const slots: number[] = [];
  let cursor = now.getHours() * 60 + now.getMinutes() + 1;
  const end = minutesOf(workdayEnd);
  // A later selection can still fit even after the initial suggestion grid has shifted.
  if (selected !== undefined && selected >= cursor && firstFreeSlot(blocks, selected, end, length) === selected) {
    return [selected];
  }
  while (slots.length < 3) {
    const next = firstFreeSlot(blocks, cursor, end, length);
    if (next === undefined) break;
    slots.push(next);
    cursor = next + Math.max(length, 60);
  }
  return slots;
}
