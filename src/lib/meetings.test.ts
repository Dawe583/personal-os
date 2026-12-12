import { describe, expect, it } from "vitest";
import { bookingSlug, bookingText, freeSlots, isUnconfirmed, meetingsOn, pastMeetings, uniqueSlug, upcomingMeetings, validBookingRule, validMeeting, type BookingRule, type Meeting } from "./meetings";
import { bookingSnapshot } from "./public-booking";
import type { Task } from "./types";

const now = new Date(2026, 4, 11, 8, 0, 0); // Mon 2026-05-11 08:00 local

const rule = (over: Partial<BookingRule> = {}): BookingRule => ({
  id: "r1",
  slug: "call",
  kind: "call",
  minutes: 30,
  weekdays: [{ dow: 0, from: "09:00", to: "11:00" }],
  bufferMinutes: 0,
  horizonDays: 14,
  blackoutDays: [],
  active: true,
  ...over,
});

const meeting = (over: Partial<Meeting> = {}): Meeting => ({
  id: "m1",
  title: "Call",
  startsAt: new Date(2026, 4, 11, 9, 0).toISOString(),
  minutes: 30,
  kind: "call",
  status: "confirmed",
  source: "manual",
  createdAt: now.toISOString(),
  updatedAt: now.toISOString(),
  ...over,
});

describe("freeSlots", () => {
  it("steps by slot length inside the weekly window", () => {
    const slots = freeSlots(rule(), [], [], "2026-05-11", "2026-05-11", now);
    expect(slots.map((t) => new Date(t).getHours() * 60 + new Date(t).getMinutes())).toEqual([540, 570, 600, 630]);
  });

  it("honours horizonDays over the requested range", () => {
    const slots = freeSlots(rule({ horizonDays: 0 }), [], [], "2026-05-11", "2026-05-25", now);
    expect(slots.every((t) => new Date(t) <= new Date(2026, 4, 11, 23, 59))).toBe(true);
  });

  it("drops slots inside blackout days", () => {
    const slots = freeSlots(rule({ blackoutDays: ["2026-05-11"] }), [], [], "2026-05-11", "2026-05-11", now);
    expect(slots).toEqual([]);
  });

  it("removes slots colliding with a booked meeting", () => {
    const slots = freeSlots(rule(), [meeting()], [], "2026-05-11", "2026-05-11", now);
    const hours = slots.map((t) => new Date(t).getHours() * 60 + new Date(t).getMinutes());
    expect(hours).toEqual([570, 600, 630]);
  });

  it("applies the buffer on both sides of busy items", () => {
    const slots = freeSlots(rule({ bufferMinutes: 30 }), [meeting()], [], "2026-05-11", "2026-05-11", now);
    expect(slots.map((t) => new Date(t).getHours() * 60 + new Date(t).getMinutes())).toEqual([600, 630]);
  });

  it("treats timed tasks as busy and ignores cancelled meetings", () => {
    const task = { id: "t1", title: "Call Bob", status: "open", due: "2026-05-11", time: "10:00", priority: 0, order: 0 } as unknown as Task;
    const cancelled = meeting({ status: "cancelled" });
    const slots = freeSlots(rule(), [cancelled], [task], "2026-05-11", "2026-05-11", now);
    const hours = slots.map((t) => new Date(t).getHours() * 60 + new Date(t).getMinutes());
    expect(hours).toEqual([540, 570, 630]);
  });

  it("holds the full timed estimate and buffer without sending the task to guests", () => {
    const task: Task = {
      id: "private-task", title: "Confidential draft", due: "2026-05-11", time: "09:00", estimateMin: 90,
      status: "todo", priority: 2, order: 0, createdAt: now.toISOString(),
    };
    const snapshot = (patch: Partial<Task> = {}, bufferMinutes = 0) => bookingSnapshot(
      rule({ bufferMinutes, horizonDays: 0 }), [], [{ ...task, ...patch }], "Europe/Prague", new Date("2026-05-11T06:00:00Z"),
    );
    expect(snapshot().p_slots).toEqual(["2026-05-11T08:30:00.000Z"]);
    expect(snapshot({}, 5).p_slots).toEqual([]);
    expect(snapshot({ estimateMin: undefined }).p_slots).toHaveLength(3);
    expect(snapshot({ status: "done" }).p_slots).toHaveLength(4);
    expect(JSON.stringify(snapshot())).not.toContain(task.title);
    expect(JSON.stringify(snapshot())).not.toContain(task.id);
  });

  it("keeps the previous night's estimate on the next day's availability", () => {
    const task: Task = {
      id: "oncall", title: "Overnight support", due: "2026-05-10", time: "23:00", estimateMin: 660,
      status: "doing", priority: 1, order: 0, createdAt: now.toISOString(),
    };
    const slots = freeSlots(rule(), [], [task], "2026-05-11", "2026-05-11", now);
    expect(slots.map((t) => new Date(t).getHours() * 60 + new Date(t).getMinutes())).toEqual([600, 630]);
  });

  it("skips slots already past and windows on other weekdays", () => {
    const afternoon = new Date(2026, 4, 11, 10, 15);
    const slots = freeSlots(rule(), [], [], "2026-05-11", "2026-05-11", afternoon);
    expect(slots.map((t) => new Date(t).getHours() * 60 + new Date(t).getMinutes())).toEqual([630]);
    expect(freeSlots(rule(), [], [], "2026-05-12", "2026-05-12", now)).toEqual([]);
  });

  it("does not offer slots before opening on either pass of a repeated hour", () => {
    const availability = rule({ weekdays: [{ dow: 6, from: "01:30", to: "03:00" }] });
    const slots = freeSlots(availability, [], [], "2026-11-01", "2026-11-01", new Date("2026-10-31T23:00Z"), "America/New_York");
    expect(slots.map((time) => new Date(time).toISOString())).toEqual([
      "2026-11-01T05:30:00.000Z", "2026-11-01T06:30:00.000Z",
      "2026-11-01T07:00:00.000Z", "2026-11-01T07:30:00.000Z",
    ]);
  });

  it("offers both occurrences of a slot before an ambiguous closing time", () => {
    const availability = rule({ minutes: 40, weekdays: [{ dow: 6, from: "01:00", to: "01:55" }] });
    const slots = freeSlots(availability, [], [], "2026-11-01", "2026-11-01", new Date("2026-10-31T23:00Z"), "America/New_York");
    expect(slots.map((time) => new Date(time).toISOString())).toEqual([
      "2026-11-01T05:00:00.000Z", "2026-11-01T06:00:00.000Z",
    ]);
  });
});

it("omits unchanged imports from a snapshot without leaking manual or rescheduled meeting times", () => {
  const imported = meeting({ id: "request", source: "booking", startsAt: "2026-05-11T09:00:00Z" });
  const holds = [{ id: imported.id, starts_at: imported.startsAt, ends_at: "2026-05-11T09:30:00Z" }];
  const snapshot = (meetings: Meeting[]) => bookingSnapshot(rule(), meetings, [], "UTC", new Date("2026-05-11T08:00:00Z"), holds).p_slots;
  expect(snapshot([imported])).toContain("2026-05-11T09:00:00.000Z");
  expect(snapshot([{ ...imported, source: "manual" }])).not.toContain("2026-05-11T09:00:00.000Z");
  expect(snapshot([{ ...imported, startsAt: "2026-05-11T09:30:00Z" }])).not.toContain("2026-05-11T09:30:00.000Z");
});

describe("meeting lists", () => {
  it("splits upcoming and past, ignoring cancelled", () => {
    const future = meeting({ id: "f", startsAt: new Date(2026, 4, 12, 9).toISOString() });
    const past = meeting({ id: "p", startsAt: new Date(2026, 4, 10, 9).toISOString() });
    const cancelled = meeting({ id: "c", status: "cancelled", startsAt: new Date(2026, 4, 12, 9).toISOString() });
    expect(upcomingMeetings([future, past, cancelled], now).map((m) => m.id)).toEqual(["f"]);
    expect(pastMeetings([future, past, cancelled], now).map((m) => m.id)).toEqual(["p"]);
  });

  it("finds today's meetings and unconfirmed bookings", () => {
    const today9 = meeting({ id: "a", startsAt: new Date(2026, 4, 11, 9).toISOString() });
    const todayBooked = meeting({ id: "b", status: "booked", startsAt: new Date(2026, 4, 11, 10).toISOString() });
    const tomorrow = meeting({ id: "c", startsAt: new Date(2026, 4, 12, 9).toISOString() });
    expect(meetingsOn([today9, todayBooked, tomorrow], "2026-05-11").map((m) => m.id)).toEqual(["a", "b"]);
    expect(isUnconfirmed(todayBooked)).toBe(true);
    expect(isUnconfirmed(today9)).toBe(false);
  });
});

describe("slugs", () => {
  it("builds and uniquifies slugs", () => {
    expect(bookingSlug("Call 30 min!")).toBe("call-30-min");
    expect(bookingSlug("")).toBe("meet");
    expect(uniqueSlug("call", [rule(), rule({ id: "r2", slug: "call-2" })])).toBe("call-3");
    expect(uniqueSlug("call", [rule()], "r1")).toBe("call");
  });
});

describe("validators", () => {
  it("accepts planned shapes, rejects junk", () => {
    expect(validMeeting(meeting())).toBe(true);
    expect(validMeeting({ ...meeting(), minutes: 0 })).toBe(false);
    expect(validMeeting({ ...meeting(), startsAt: "not-a-date" })).toBe(false);
    expect(validBookingRule(rule())).toBe(true);
    expect(validBookingRule({ ...rule(), weekdays: [] })).toBe(false);
    expect(validBookingRule({ ...rule(), slug: "Bad Slug" })).toBe(false);
    expect(validBookingRule({ ...rule(), weekdays: [{ dow: 1, from: "11:00", to: "09:00" }] })).toBe(false);
  });
});

describe("bookingText", () => {
  it("localizes the confirmation", () => {
    const m = meeting({ startsAt: new Date(2026, 11, 8, 14, 0).toISOString() }); // Tuesday
    expect(bookingText(rule(), m, "en")).toBe("Your call — Tuesday 8 December at 14:00");
    expect(bookingText(rule(), m, "cs")).toBe("Tvůj hovor — úterý 8. prosince v 14:00");
  });
});
