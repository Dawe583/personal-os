import { fromDate, parseDateTime } from "@internationalized/date";
import { addDays, dayKey, isClockTime, weekdayOf } from "./dates";
import { fold } from "./domain";
import { taskLength } from "./planning";
import type { DayKey, ID, Locale, Task } from "./types";

/** Pure rules of Meetings and booking (Schůzky a rezervace): meetings, availability rules and free-slot computation. */

export const MEETING_KINDS = ["call", "consultation", "onsite", "other"] as const;
export type MeetingKind = (typeof MEETING_KINDS)[number];

export const MEETING_STATUSES = ["booked", "confirmed", "done", "cancelled"] as const;
export type MeetingStatus = (typeof MEETING_STATUSES)[number];

export const MEETING_SOURCES = ["manual", "booking"] as const;
export type MeetingSource = (typeof MEETING_SOURCES)[number];

export interface Meeting {
  id: ID;
  title: string;
  clientId?: ID;
  jobId?: ID;
  /** ISO instant the meeting starts. */
  startsAt: string;
  /** Duration in minutes. */
  minutes: number;
  kind: MeetingKind;
  status: MeetingStatus;
  /** Agenda shown to the owner before the meeting. */
  agenda?: string;
  /** Minutes note linked after the meeting. */
  noteId?: ID;
  source: MeetingSource;
  createdAt: string;
  updatedAt: string;
}

export interface BookingWindow {
  /** 0 = Monday … 6 = Sunday (ISO weekday). */
  dow: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  /** Local "HH:MM". */
  from: string;
  to: string;
}

export interface BookingRule {
  id: ID;
  /** Public URL slug under /meet/<slug>. */
  slug: string;
  kind: MeetingKind;
  minutes: number;
  weekdays: BookingWindow[];
  /** Minutes of spacing kept free before and after every busy item. */
  bufferMinutes: number;
  /** How far ahead clients may book. */
  horizonDays: number;
  /** Days never offered, even inside a weekly window. */
  blackoutDays: DayKey[];
  active: boolean;
}

export const MAX_MEETINGS = 20_000;
export const MAX_BOOKING_RULES = 50;
const MAX_MEETING_MINUTES = 24 * 60;
const MAX_BUFFER_MINUTES = 24 * 60;
const MAX_HORIZON_DAYS = 365;
const MAX_BLACKOUT_DAYS = 1000;

const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown, max = 2000): v is string => typeof v === "string" && v.length <= max && !v.includes("\0");
const id = (v: unknown): v is string => text(v, 100) && !!v.trim();
const optional = (v: unknown, check: (v: unknown) => boolean) => v === undefined || check(v);
const isInstant = (v: unknown): v is string => typeof v === "string" && Number.isFinite(Date.parse(v));
const isDay = (v: unknown): v is DayKey => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(`${v}T12:00:00Z`)) && new Date(`${v}T12:00:00Z`).toISOString().slice(0, 10) === v;
const isMinutes = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v > 0 && v <= MAX_MEETING_MINUTES;
const isDow = (v: unknown): v is BookingWindow["dow"] => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 6;
const isSlug = (v: unknown): v is string => typeof v === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(v) && v.length <= 60;

const validWindow = (v: unknown): v is BookingWindow =>
  obj(v) && isDow(v.dow) && isClockTime(v.from) && isClockTime(v.to) && v.from < v.to;

/** Shared boundary for backups and store actions. */
export function validMeeting(v: unknown): v is Meeting {
  return obj(v) && id(v.id) && text(v.title, 200) && !!v.title.trim()
    && isInstant(v.startsAt)
    && isMinutes(v.minutes)
    && (MEETING_KINDS as readonly string[]).includes(v.kind as string)
    && (MEETING_STATUSES as readonly string[]).includes(v.status as string)
    && (MEETING_SOURCES as readonly string[]).includes(v.source as string)
    && optional(v.clientId, id) && optional(v.jobId, id) && optional(v.noteId, id)
    && optional(v.agenda, (s: unknown) => text(s, 2000))
    && isInstant(v.createdAt) && isInstant(v.updatedAt);
}

/** Shared boundary for backups and store actions. */
export function validBookingRule(v: unknown): v is BookingRule {
  return obj(v) && id(v.id) && isSlug(v.slug)
    && (MEETING_KINDS as readonly string[]).includes(v.kind as string)
    && isMinutes(v.minutes)
    && Array.isArray(v.weekdays) && v.weekdays.length > 0 && v.weekdays.every(validWindow)
    && typeof v.bufferMinutes === "number" && Number.isSafeInteger(v.bufferMinutes) && v.bufferMinutes >= 0 && v.bufferMinutes <= MAX_BUFFER_MINUTES
    && typeof v.horizonDays === "number" && Number.isSafeInteger(v.horizonDays) && v.horizonDays >= 0 && v.horizonDays <= MAX_HORIZON_DAYS
    && optional(v.blackoutDays, (d: unknown) => Array.isArray(d) && d.length <= MAX_BLACKOUT_DAYS && d.every(isDay))
    && typeof v.active === "boolean";
}

/** URL-safe slug for a booking rule; Hebrew/other letters are stripped. */
export function bookingSlug(seed: string): string {
  const slug = fold(seed).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").replace(/-{2,}/g, "-").slice(0, 60);
  return slug || "meet";
}

/** Unique slug for `seed`, suffixed `-2`, `-3`, … when already taken. */
export function uniqueSlug(seed: string, rules: BookingRule[], excludeId?: ID): string {
  const base = bookingSlug(seed);
  const taken = new Set(rules.filter((r) => r.id !== excludeId).map((r) => r.slug));
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) {
    const slug = `${base}-${n}`;
    if (!taken.has(slug)) return slug;
  }
}

const startOf = (iso: string): number => new Date(iso).getTime();
const endOf = (m: Pick<Meeting, "startsAt" | "minutes">): number => startOf(m.startsAt) + m.minutes * 60_000;

/** Meetings that still occupy their slot — cancelled ones block nothing. */
const blocksSlot = (m: Meeting): boolean => m.status !== "cancelled";

/** A booked or confirmed meeting waits on the owner — "2 unconfirmed bookings". */
export const isUnconfirmed = (m: Meeting): boolean => m.status === "booked";

/** Meetings starting on or after `now`, soonest first. */
export function upcomingMeetings(meetings: Meeting[], now: Date = new Date()): Meeting[] {
  const t = now.getTime();
  return meetings.filter((m) => blocksSlot(m) && endOf(m) >= t).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}

/** Meetings that have fully ended, newest first. Cancelled meetings are not history. */
export function pastMeetings(meetings: Meeting[], now: Date = new Date()): Meeting[] {
  const t = now.getTime();
  return meetings.filter((m) => m.status !== "cancelled" && endOf(m) < t).sort((a, b) => b.startsAt.localeCompare(a.startsAt));
}

/** Meetings starting on `day`, soonest first — the "today's meetings" Studio signal. */
export function meetingsOn(meetings: Meeting[], day: DayKey): Meeting[] {
  return meetings.filter((m) => blocksSlot(m) && dayKey(new Date(m.startsAt)) === day).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}

interface Interval {
  start: number;
  end: number;
}

/** "HH:MM" on `day` in `zone` (default the device's zone) as an instant; DST-aware. */
const at = (day: DayKey, hm: string, zone?: string): number => {
  const [y, mo, d] = day.split("-").map(Number);
  const [h, mi] = hm.split(":").map(Number);
  if (!zone) return new Date(y, mo - 1, d, h, mi).getTime();
  return parseDateTime(`${day}T${hm}`).toDate(zone).getTime();
};

/** Day key of `instant` as it reads in `zone` — the host's "today" for horizon math. */
export const dayKeyInZone = (instant: Date, zone?: string): DayKey => {
  if (!zone) return dayKey(instant);
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(instant);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
};

/**
 * Busy intervals in epoch ms, each widened by `buffer` minutes on both sides.
 * Meetings block their full duration; timed tasks block their estimate,
 * with the same half-hour fallback as Today and the calendar export.
 */
function busyIntervals(meetings: Meeting[], tasks: Task[], buffer: number, zone?: string): Interval[] {
  const list: Interval[] = [];
  for (const m of meetings) {
    if (!blocksSlot(m)) continue;
    const start = startOf(m.startsAt);
    const end = endOf(m);
    list.push({ start: start - buffer * 60_000, end: end + buffer * 60_000 });
  }
  for (const task of tasks) {
    if (task.status === "done" || !task.due || !isClockTime(task.time)) continue;
    const start = at(task.due, task.time, zone);
    list.push({ start: start - buffer * 60_000, end: start + (taskLength(task) + buffer) * 60_000 });
  }
  const merged: Interval[] = [];
  for (const interval of list.sort((a, b) => a.start - b.start)) {
    const last = merged.at(-1);
    if (last && interval.start <= last.end) last.end = Math.max(last.end, interval.end);
    else merged.push(interval);
  }
  return merged;
}

const overlaps = (start: number, end: number, busy: Interval) => start < busy.end && end > busy.start;

function* windowStarts(day: DayKey, window: BookingWindow, minutes: number, zone?: string, repeatedHourZone?: string) {
  if (!repeatedHourZone) {
    const step = minutes * 60_000;
    const limit = at(day, window.to, zone);
    for (let start = at(day, window.from, zone); start + step <= limit; start += step) yield start;
    return;
  }
  const limit = parseDateTime(`${day}T${window.to}`);
  const starts = new Set<number>();
  for (let wall = parseDateTime(`${day}T${window.from}`); wall.add({ minutes }).compare(limit) <= 0; wall = wall.add({ minutes })) {
    for (const disambiguation of ["earlier", "later"] as const) {
      const date = wall.toDate(repeatedHourZone, disambiguation);
      const finish = new Date(date.getTime() + minutes * 60_000 - 1);
      const first = fromDate(date, repeatedHourZone);
      if (first.hour === wall.hour && first.minute === wall.minute && first.offset === fromDate(finish, repeatedHourZone).offset) {
        starts.add(date.getTime());
      }
    }
  }
  yield* [...starts].sort((a, b) => a - b);
}

/**
 * Bookable start instants (epoch ms) between `from` and `to` (inclusive days),
 * stepped by the slot length inside each weekly window, capped by the rule's
 * horizon, skipping blackout days, past slots and anything colliding with a
 * buffered busy interval.
 */
export function freeSlots(rule: BookingRule, meetings: Meeting[], tasks: Task[], from: DayKey, to: DayKey, now: Date = new Date(), zone?: string): number[] {
  const horizonEnd = addDays(dayKeyInZone(now, zone), rule.horizonDays);
  const end = to < horizonEnd ? to : horizonEnd;
  const slots = new Set<number>();
  const busy = busyIntervals(meetings, tasks, rule.bufferMinutes, zone);
  let first = 0;
  for (let day = from; day <= end; day = addDays(day, 1)) {
    if (rule.blackoutDays?.includes(day)) continue;
    // `day` is a calendar date in the host's zone; ISO weekday (0 = Monday).
    const dow = ((weekdayOf(day) + 6) % 7) as BookingWindow["dow"];
    const dayStart = at(day, "00:00", zone);
    const repeatedHourZone = at(addDays(day, 1), "00:00", zone) - dayStart > 86_400_000
      ? zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone : undefined;
    while (first < busy.length && busy[first].end <= dayStart) first++;
    for (const window of rule.weekdays) {
      if (window.dow !== dow) continue;
      let next = first;
      for (const start of windowStarts(day, window, rule.minutes, zone, repeatedHourZone)) {
        const finish = start + rule.minutes * 60_000;
        if (start <= now.getTime()) continue;
        while (next < busy.length && busy[next].end <= start) next++;
        if (next < busy.length && overlaps(start, finish, busy[next])) continue;
        slots.add(start);
      }
    }
  }
  return [...slots].sort((a, b) => a - b);
}

const DOW_NAMES: Record<Locale, string[]> = {
  cs: ["neděle", "pondělí", "úterý", "středa", "čtvrtek", "pátek", "sobota"],
  en: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
};

const KIND_LABEL: Record<Locale, Record<MeetingKind, string>> = {
  cs: { call: "hovor", consultation: "konzultace", onsite: "schůzka na místě", other: "schůzka" },
  en: { call: "call", consultation: "consultation", onsite: "onsite meeting", other: "meeting" },
};

/** Confirmation text shown to the booker — "Your call on Tuesday 9 December at 14:00". */
export function bookingText(rule: BookingRule, meeting: Meeting, locale: Locale): string {
  const start = new Date(meeting.startsAt);
  const dow = DOW_NAMES[locale][start.getDay()];
  const date = new Intl.DateTimeFormat(locale === "cs" ? "cs-CZ" : "en-GB", { day: "numeric", month: "long" }).format(start);
  const time = `${String(start.getHours()).padStart(2, "0")}:${String(start.getMinutes()).padStart(2, "0")}`;
  const kind = KIND_LABEL[locale][rule.kind];
  return locale === "cs" ? `Tvůj ${kind} — ${dow} ${date} v ${time}` : `Your ${kind} — ${dow} ${date} at ${time}`;
}
