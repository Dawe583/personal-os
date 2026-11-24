import { describe, expect, it } from "vitest";
import type { DayFeedEvent } from "@/lib/calendar-feeds";
import type { Meeting } from "@/lib/meetings";
import type { Task } from "@/lib/types";
import { clock, dayTimeline, hourRange, layoutColumns, snap, type TimelineItem } from "./timeline";

const task = (id: string, extra: Partial<Task>): Task => ({ id, title: id, status: "todo", priority: 0, order: 0, createdAt: "2026-11-01T00:00:00Z", ...extra });
const meeting = (id: string, startsAt: Date, minutes: number, extra: Partial<Meeting> = {}): Meeting => ({ id, title: id, startsAt: startsAt.toISOString(), minutes, kind: "call", status: "booked", source: "manual", createdAt: "", updatedAt: "", ...extra });
const event = (uid: string, start: Date, end: Date, allDay = false): DayFeedEvent => ({ uid, title: uid, start: start.getTime(), end: end.getTime(), allDay, feedId: "f", color: "#0a84ff" });
const item = (key: string, start: number, end: number): TimelineItem => ({ key, kind: "task", id: key, title: key, start, end });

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
