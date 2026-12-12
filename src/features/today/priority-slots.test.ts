import { describe, expect, it } from "vitest";
import type { DayFeedEvent } from "@/lib/calendar-feeds";
import type { Meeting } from "@/lib/meetings";
import type { Task } from "@/lib/types";
import { canPlacePriority, prioritySlots } from "./priority-slots";

const today = "2026-12-10";
const priority: Task = {
  id: "draft", title: "Proofread", due: today, focus: today, priority: 2, order: 0,
  status: "todo", createdAt: "2026-12-09T14:00:00Z",
};
const at = (hours: number, minutes = 0) => new Date(2026, 11, 10, hours, minutes);
const event = (hour: number, end: number, extra?: Partial<DayFeedEvent>): DayFeedEvent => ({
  uid: "evt", feedId: "test", title: "Away", color: "#222", allDay: false,
  start: at(hour).getTime(), end: at(end).getTime(), ...extra,
});
const call = (hour: number, minutes: number, status: Meeting["status"] = "confirmed"): Meeting => ({
  id: "call", title: "Check-in", kind: "call", status, source: "manual", createdAt: "", updatedAt: "",
  startsAt: at(hour).toISOString(), minutes,
});
const base = { now: at(9, 5), task: priority, tasks: [priority], meetings: [], events: [], workdayEnd: "17:00" };

describe("Today priority windows", () => {
  it("only offers to add a time to an open, untimed priority due today", () => {
    expect(canPlacePriority(priority, today)).toBe(true);
    for (const patch of [{ due: undefined }, { due: "2026-12-11" }, { time: "14:00" }, { focus: undefined }, { status: "done" } as const]) {
      expect(canPlacePriority({ ...priority, ...patch }, today)).toBe(false);
    }
    expect(prioritySlots({ ...base, now: at(24) })).toEqual([]);
  });

  it("offers distinct non-overlapping times, strictly after now, inside working hours", () => {
    expect(prioritySlots({ ...base, now: at(7) })).toEqual([480, 540, 600]);
    expect(prioritySlots({ ...base, now: at(9, 15) })).toEqual([570, 630, 690]);
    expect(prioritySlots({ ...base, now: at(16, 29) })).toEqual([990]);
    expect(prioritySlots({ ...base, now: at(16, 30) })).toEqual([]);
    expect(prioritySlots({ ...base, workdayEnd: "09:44" })).toEqual([]);
    expect(prioritySlots({ ...base, task: { ...priority, estimateMin: 90 }, workdayEnd: "12:15" })).toEqual([555, 645]);
  });

  it("rechecks the chosen time itself even after the suggestion grid moves", () => {
    const input = { ...base, now: at(9, 17) };
    expect(prioritySlots(input)).toEqual([570, 630, 690]);
    expect(prioritySlots(input, 615)).toEqual([615]);
    expect(prioritySlots(input, 555)).toEqual([570, 630, 690]);
    expect(prioritySlots({ ...input, events: [event(10, 11)] }, 615)).toEqual([570, 660, 720]);
    expect(prioritySlots({ ...input, workdayEnd: "10:30" }, 615)).not.toContain(615);
  });

  it("honours busy feeds, active meetings, task estimates and adjacent blocks without mutating input", () => {
    const tasks = [priority, { ...priority, id: "other", time: "09:00", estimateMin: 90 }];
    const meetings = [call(10, 70), call(13, 30, "cancelled")];
    const events = [event(11, 13), event(13, 16, { transparent: true })];
    const before = structuredClone({ tasks, meetings, events });
    expect(prioritySlots({ ...base, tasks, meetings, events })).toEqual([780, 840, 900]);
    expect({ tasks, meetings, events }).toEqual(before);
  });

  it("does not offer time on a blocked day, but leaves informational all-day events alone", () => {
    const allDay = event(0, 24, { allDay: true });
    expect(prioritySlots({ ...base, events: [allDay] })).toEqual([]);
    expect(prioritySlots({ ...base, events: [{ ...allDay, transparent: true }] })[0]).toBe(555);
    expect(prioritySlots({ ...base, events: [event(9, 10), event(10, 10)] })[0]).toBe(600);
  });

  it("protects the morning when a meeting started the night before", () => {
    expect(prioritySlots({ ...base, meetings: [call(-1, 660)] })[0]).toBe(600);
    expect(prioritySlots({ ...base, meetings: [call(-1, 660, "cancelled")] })[0]).toBe(555);
  });

  it("reserves the tail of an overnight task and rounds an event's partial last minute outward", () => {
    const tasks = [priority, { ...priority, id: "late", due: "2026-12-09", time: "23:00", estimateMin: 660 }];
    expect(prioritySlots({ ...base, tasks })[0]).toBe(600);
    const events = [event(9, 10, { end: at(10).getTime() + 1 })];
    expect(prioritySlots({ ...base, events })[0]).toBe(615);
  });
});
