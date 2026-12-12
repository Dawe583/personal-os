import { describe, expect, it } from "vitest";
import type { DayFeedEvent } from "@/lib/calendar-feeds";
import type { Meeting } from "@/lib/meetings";
import type { Task } from "@/lib/types";
import { clock, dayLoad, dayTimeline, firstFreeSlot, hourRange, layoutColumns, snap, type TimelineItem } from "./timeline";

const task = (id: string, extra: Partial<Task>): Task => ({ id, title: id, status: "todo", priority: 0, order: 0, createdAt: "2026-11-01T00:00:00Z", ...extra });
const meeting = (id: string, startsAt: Date, minutes: number, extra: Partial<Meeting> = {}): Meeting => ({ id, title: id, startsAt: startsAt.toISOString(), minutes, kind: "call", status: "booked", source: "manual", createdAt: "", updatedAt: "", ...extra });
const event = (uid: string, start: Date, end: Date, allDay = false): DayFeedEvent => ({ uid, title: uid, start: start.getTime(), end: end.getTime(), allDay, feedId: "f", color: "#0a84ff" });
const item = (key: string, start: number, end: number): TimelineItem => ({ key, kind: "task", id: key, title: key, start, end });

describe("firstFreeSlot", () => {
  it("rounds up past the current time and stops at the end of the workday", () => {
    expect(firstFreeSlot([], 496, 540, 30)).toBe(510);
    expect(firstFreeSlot([], 496, 539, 30)).toBeUndefined();
    expect(firstFreeSlot([], 0, 1020, 30)).toBe(480);
  });

  it("skips overlapping blocks and fits before a later meeting", () => {
    expect(firstFreeSlot([item("meeting", 580, 620), item("task", 500, 528), item("event", 480, 504)], 480, 630, 30)).toBe(540);
    expect(firstFreeSlot([item("day", 480, 1020)], 0, 1020, 15)).toBeUndefined();
  });

  it("does not block a free slot for a point-in-time calendar reminder", () => {
    expect(firstFreeSlot([item("reminder", 495, 495)], 480, 510, 30)).toBe(480);
  });
});

describe("dayTimeline", () => {
  it("places events by local wall-clock time on daylight-saving days", () => {
    const { items } = dayTimeline("2026-10-25", [], [meeting("m", new Date(2026, 9, 25, 15), 30)], [event("e", new Date(2026, 9, 25, 18), new Date(2026, 9, 25, 19))]);
    expect(items.map((i) => [clock(i.start), clock(i.end)])).toEqual([["15:00", "15:30"], ["18:00", "19:00"]]);
  });

  it("merges open timed tasks, live meetings and subscribed events in time order", () => {
    const { items, allDay } = dayTimeline("2026-11-24", [
      task("plan", { due: "2026-11-24", time: "09:30" }),
      task("untimed", { due: "2026-11-24" }),
      task("done", { due: "2026-11-24", time: "08:00", status: "done" }),
      task("tomorrow", { due: "2026-11-25", time: "08:00" }),
    ], [
      meeting("call", new Date(2026, 10, 24, 11), 45),
      meeting("cancelled", new Date(2026, 10, 24, 12), 30, { status: "cancelled" }),
    ], [
      event("late", new Date(2026, 10, 24, 23), new Date(2026, 10, 25, 1)),
      event("holiday", new Date(2026, 10, 24), new Date(2026, 10, 25), true),
    ]);
    expect(items.map((i) => [i.kind, i.id, clock(i.start), i.end])).toEqual([
      ["task", "plan", "09:30", 600],
      ["meeting", "call", "11:00", 705],
      ["event", "late", "23:00", 1440],
    ]);
    expect(allDay.map((e) => e.uid)).toEqual(["holiday"]);
  });
});

describe("layoutColumns", () => {
  it("splits only overlapping clusters into columns and reuses freed columns", () => {
    const placed = layoutColumns([item("a", 540, 600), item("b", 560, 620), item("c", 600, 660), item("d", 700, 730)]);
    expect(placed.map((p) => [p.item.key, p.col, p.cols])).toEqual([["a", 0, 2], ["b", 1, 2], ["c", 0, 2], ["d", 0, 1]]);
  });
});

describe("snap and hourRange", () => {
  it("snaps to quarter hours inside the day", () => {
    expect([snap(547), snap(-20), snap(1439)]).toEqual([540, 0, 1410]);
  });
  it("widens the default window to fit the day", () => {
    expect(hourRange([])).toEqual([7, 21]);
    expect(hourRange([item("x", 330, 360), item("y", 1380, 1440)])).toEqual([5, 24]);
  });
});

describe("estimates and day load", () => {
  it("blocks a timed task for its estimate", () => {
    const { items } = dayTimeline("2026-11-24", [task("long", { due: "2026-11-24", time: "09:00", estimateMin: 90 })], [], []);
    expect([clock(items[0].start), clock(items[0].end)]).toEqual(["09:00", "10:30"]);
    expect(snap(1430, 90)).toBe(1350);
  });

  it("counts free time before the workday end against what is still unscheduled", () => {
    const busy = [item("a", 9 * 60, 10 * 60), { ...item("m", 9 * 60 + 30, 11 * 60), kind: "meeting" as const }];
    expect(dayLoad(busy, [{ estimateMin: 60 }, {}], 0, 12 * 60)).toEqual({ free: 120, demand: 90, late: 0, over: 0, unestimated: 1 });
    expect(dayLoad(busy, [{ estimateMin: 120 }], 0, 12 * 60).over).toBe(0);
    expect(dayLoad(busy, [{ estimateMin: 150 }], 10 * 60, 12 * 60)).toMatchObject({ free: 60, over: 90 });
  });

  it("adds task blocks placed after the workday end to the overload", () => {
    const late = [item("t", 17 * 60 + 30, 18 * 60 + 30), { ...item("e", 18 * 60, 20 * 60), kind: "event" as const }];
    expect(dayLoad(late, [], 0, 18 * 60)).toMatchObject({ late: 30, over: 30 });
    expect(dayLoad([], [{}], 23 * 60, 17 * 60)).toMatchObject({ free: 0, over: 30 });
  });
});

describe("shared availability for the timeline, priority picker and Radar", () => {
  const day = "2026-11-24";
  const at = (hours: number, minutes = 0, seconds = 0) => new Date(2026, 10, 24, hours, minutes, seconds);

  it("counts overnight commitments once and keeps yesterday's task attached to yesterday", () => {
    const { items, busy } = dayTimeline(day, [
      task("carry", { due: "2026-11-23", time: "23:00", estimateMin: 600 }),
      task("ended", { due: "2026-11-23", time: "23:30", estimateMin: 30 }),
      task("done", { due: "2026-11-23", status: "done", time: "23:30", estimateMin: 660 }),
    ], [
      meeting("handover", at(-2), 720),
      meeting("cancelled", at(-1), 900, { status: "cancelled" }),
    ], []);
    expect(items.map((i) => [i.id, i.start, i.end])).toEqual([["handover", 0, 600], ["carry", 0, 540]]);
    expect(items.find((i) => i.id === "carry")?.continues).toBe(true);
    expect(firstFreeSlot(busy, 480, 1020, 30)).toBe(600);
    expect(dayLoad(busy, [], 0, 1020).free).toBe(420);
  });

  it("shows free events and point reminders without charging them against the workday", () => {
    const { items, allDay, busy } = dayTimeline(day, [], [], [
      { ...event("travel", at(8), at(12)), transparent: true },
      { ...event("holiday", at(0), at(24), true), transparent: true },
      event("alarm", at(8, 0, 15), at(8, 0, 15)),
    ]);
    expect(items).toHaveLength(2);
    expect(allDay).toHaveLength(1);
    expect(firstFreeSlot(busy, 480, 510, 30)).toBe(480);
    expect(dayLoad(busy, [], 480, 1020).free).toBe(540);
  });

  it("treats a busy all-day event as a hold without drawing a 24-hour timed block", () => {
    const { items, busy } = dayTimeline(day, [], [], [event("offsite", at(0), at(24), true)]);
    expect(items).toEqual([]);
    expect(firstFreeSlot(busy, 480, 1020, 30)).toBeUndefined();
    expect(dayLoad(busy, [], 480, 1020).free).toBe(0);
  });

  it("does not round a partial last minute into an available slot", () => {
    const { busy } = dayTimeline(day, [], [], [event("call", at(8), at(9, 0, 1))]);
    expect(firstFreeSlot(busy, 480, 1020, 30)).toBe(555);
    expect(dayLoad(busy, [], 480, 1020).free).toBe(479);
  });
});
