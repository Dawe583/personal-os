import type { DayFeedEvent } from "@/lib/calendar-feeds";
import { addDays, fromDayKey, isClockTime } from "@/lib/dates";
import { meetingsOn, type Meeting } from "@/lib/meetings";
import type { DayKey, Task } from "@/lib/types";

/** Drops snap to this many minutes. */
export const SLOT = 15;
/** A timed task blocks this long; the same length the .ics export gives it. */
export const TASK_MINUTES = 30;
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
}

export const clock = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
export const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/** Nearest slot start that still leaves a whole task on the day. */
export const snap = (minutes: number, length = TASK_MINUTES) => Math.min(DAY - length, Math.max(0, Math.round(minutes / SLOT) * SLOT));

/** How long a task blocks the timeline: its estimate, or the default block. */
export const taskLength = (task: Pick<Task, "estimateMin">) => task.estimateMin ?? TASK_MINUTES;

/** The day's timed items (open timed tasks, meetings, subscribed events) and its all-day events. */
export function dayTimeline(day: DayKey, tasks: Task[], meetings: Meeting[], events: DayFeedEvent[]): { items: TimelineItem[]; allDay: DayFeedEvent[] } {
  const from = fromDayKey(day).getTime();
  const to = fromDayKey(addDays(day, 1)).getTime();
  // Local wall-clock minute, like task times and the grid, so DST days line up.
  const clip = (ms: number) => { if (ms <= from) return 0; if (ms >= to) return DAY; const d = new Date(ms); return d.getHours() * 60 + d.getMinutes(); };
  const items: TimelineItem[] = [
    ...tasks.filter((t) => t.status !== "done" && t.due === day && isClockTime(t.time)).map((t) => {
      const start = minutesOf(t.time!);
      return { key: `task:${t.id}`, kind: "task" as const, id: t.id, title: t.title, start, end: Math.min(DAY, start + taskLength(t)) };
    }),
    ...meetingsOn(meetings, day).map((m) => {
      const start = Date.parse(m.startsAt);
      return { key: `meeting:${m.id}`, kind: "meeting" as const, id: m.id, title: m.title, start: clip(start), end: clip(start + m.minutes * 60_000) };
    }),
    ...events.filter((e) => !e.allDay).map((e) => ({ key: `event:${e.feedId}:${e.uid}:${e.start}`, kind: "event" as const, id: e.uid, title: e.title, start: clip(e.start), end: clip(e.end), color: e.color, location: e.location })),
  ];
  return { items: items.sort((a, b) => a.start - b.start || b.end - a.end), allDay: events.filter((e) => e.allDay) };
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

/** How the day's plan fits before `end`: everything on the timeline is busy, unscheduled tasks still need their estimate. */
export function dayLoad(items: TimelineItem[], unscheduled: Pick<Task, "estimateMin">[], from: number, end: number): DayLoad {
  const start = Math.min(Math.max(from, WORKDAY_START), end);
  const free = Math.max(0, end - start - covered(items, start, end));
  const demand = unscheduled.reduce((sum, t) => sum + taskLength(t), 0);
  const late = covered(items.filter((i) => i.kind === "task"), Math.max(end, from), DAY);
  return { free, demand, late, over: Math.max(0, demand - free) + late, unestimated: unscheduled.filter((t) => t.estimateMin === undefined).length };
}
