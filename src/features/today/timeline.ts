import type { DayFeedEvent } from "@/lib/calendar-feeds";
import { addDays, fromDayKey, isClockTime } from "@/lib/dates";
import type { Meeting } from "@/lib/meetings";
import { TASK_MINUTES, taskLength } from "@/lib/planning";
import type { DayKey, Task } from "@/lib/types";

export { TASK_MINUTES, taskLength };

/** Drops snap to this many minutes. */
export const SLOT = 15;
const DAY = 24 * 60;

export interface TimelineItem {
  key: string;
  kind: "task" | "meeting" | "event";
  id: string;
  title: string;
  /** Minutes after the day's local midnight, clipped to the day. */
  start: number;
  end: number;
  color?: string;
  location?: string;
  /** A prior day's task can be opened, but dragging its clipped tail would change the original day. */
  continues?: boolean;
  transparent?: boolean;
}

type BusyBlock = Pick<TimelineItem, "kind" | "start" | "end">;

export const clock = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
export const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/** Nearest slot start that still leaves a whole task on the day. */
export const snap = (minutes: number, length = TASK_MINUTES) => Math.min(DAY - length, Math.max(0, Math.round(minutes / SLOT) * SLOT));

/** Display and availability are separate: all-day holds take time, free calendar events do not. */
export function dayTimeline(day: DayKey, tasks: Task[], meetings: Meeting[], events: DayFeedEvent[]) {
  const previous = addDays(day, -1);
  const from = fromDayKey(day).getTime();
  const to = fromDayKey(addDays(day, 1)).getTime();
  // Local wall-clock minutes match task times even when a day isn't 24 hours long.
  const clip = (ms: number, upper = false) => {
    if (ms <= from) return 0;
    if (ms >= to) return DAY;
    const d = new Date(ms);
    return d.getHours() * 60 + d.getMinutes() + (upper && (d.getSeconds() || d.getMilliseconds()) ? 1 : 0);
  };
  const items: TimelineItem[] = [];
  for (const task of tasks) {
    if (task.status === "done" || !isClockTime(task.time) || (task.due !== day && task.due !== previous)) continue;
    const start = minutesOf(task.time) - (task.due === previous ? DAY : 0);
    const end = Math.min(DAY, start + taskLength(task));
    if (end <= 0) continue;
    items.push({ key: `task:${task.id}`, kind: "task", id: task.id, title: task.title, start: Math.max(0, start), end, continues: start < 0 });
  }
  for (const meeting of meetings) {
    if (meeting.status === "cancelled") continue;
    const start = Date.parse(meeting.startsAt);
    const end = start + meeting.minutes * 60_000;
    if (!(start < to && end > from)) continue;
    items.push({ key: `meeting:${meeting.id}`, kind: "meeting", id: meeting.id, title: meeting.title, start: clip(start), end: clip(end, true) });
  }
  const allDay: DayFeedEvent[] = [];
  for (const e of events) {
    if (e.start >= to || (e.end <= from && e.start < from)) continue;
    if (e.allDay) {
      allDay.push(e);
      continue;
    }
    // A point reminder must stay zero-length even when its timestamp includes seconds.
    items.push({ key: `event:${e.feedId}:${e.uid}:${e.start}`, kind: "event", id: e.uid, title: e.title,
      start: clip(e.start), end: clip(e.end, e.end > e.start), color: e.color, location: e.location, transparent: e.transparent });
  }
  items.sort((a, b) => a.start - b.start || b.end - a.end);
  const busy: BusyBlock[] = items.filter((item) => !item.transparent && item.end > item.start);
  if (allDay.some((event) => !event.transparent)) busy.push({ kind: "event", start: 0, end: DAY });
  return { items, allDay, busy };
}

/** Side-by-side columns for overlapping items: each cluster of overlaps shares its width evenly. */
export function layoutColumns(items: TimelineItem[], minLength = SLOT): { item: TimelineItem; col: number; cols: number }[] {
  const out: { item: TimelineItem; col: number; cols: number }[] = [];
  let cluster: typeof out = [];
  let ends: number[] = [];
  let clusterEnd = -1;
  const close = () => { for (const c of cluster) c.cols = ends.length; cluster = []; ends = []; };
  for (const item of [...items].sort((a, b) => a.start - b.start || b.end - a.end)) {
    const end = Math.max(item.end, item.start + minLength);
    if (item.start >= clusterEnd) close();
    let col = ends.findIndex((e) => e <= item.start);
    if (col < 0) col = ends.push(end) - 1;
    else ends[col] = end;
    clusterEnd = Math.max(clusterEnd, end);
    const placed = { item, col, cols: 1 };
    cluster.push(placed);
    out.push(placed);
  }
  close();
  return out;
}

/** Visible hours: 07–21 by default, widened to whatever the day holds. */
export function hourRange(items: TimelineItem[]): [number, number] {
  const first = Math.min(7 * 60, ...items.map((i) => i.start));
  const last = Math.max(21 * 60, ...items.map((i) => i.end));
  return [Math.floor(first / 60), Math.min(24, Math.ceil(last / 60))];
}

/** Planning starts no earlier than this on any day. */
export const WORKDAY_START = 8 * 60;

export function firstFreeSlot(items: Pick<TimelineItem, "start" | "end">[], from: number, to: number, length: number): number | undefined {
  const roundUp = (minutes: number) => Math.ceil(minutes / SLOT) * SLOT;
  let next = roundUp(Math.max(from, WORKDAY_START));
  for (const { start, end } of [...items].sort((a, b) => a.start - b.start)) {
    if (end <= start || end <= next) continue;
    if (next + length <= Math.min(start, to)) return next;
    next = roundUp(Math.max(next, end));
  }
  if (next + length <= to) return next;
}

/** Minutes covered by the union of `items` inside `[from, to)`. */
function covered(items: Pick<TimelineItem, "start" | "end">[], from: number, to: number) {
  let total = 0, cursor = from;
  for (const { start, end } of [...items].sort((a, b) => a.start - b.start)) {
    const s = Math.max(start, cursor), e = Math.min(end, to);
    if (e > s) { total += e - s; cursor = e; }
  }
  return total;
}

export interface DayLoad {
  /** Free minutes left between `from` and the end of the workday. */
  free: number;
  /** Minutes the unscheduled tasks need. */
  demand: number;
  /** Planned task minutes that run past the end of the workday. */
  late: number;
  /** Minutes the plan does not fit by; 0 when it fits. */
  over: number;
  /** Unscheduled tasks without an estimate, counted at the default block length. */
  unestimated: number;
}

/** How the day's plan fits before `end`: only busy intervals consume capacity, unscheduled tasks still need their estimate. */
export function dayLoad(items: BusyBlock[], unscheduled: Pick<Task, "estimateMin">[], from: number, end: number): DayLoad {
  const start = Math.min(Math.max(from, WORKDAY_START), end);
  const free = Math.max(0, end - start - covered(items, start, end));
  const demand = unscheduled.reduce((sum, t) => sum + taskLength(t), 0);
  const late = covered(items.filter((i) => i.kind === "task"), Math.max(end, from), DAY);
  return { free, demand, late, over: Math.max(0, demand - free) + late, unestimated: unscheduled.filter((t) => t.estimateMin === undefined).length };
}
