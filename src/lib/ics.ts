import { addDays, dayKey, isClockTime, weekdayOf } from "./dates";
import { taskLength } from "./planning";
import type { AppData, DayKey, Recurrence } from "./types";

export interface CalendarOptions {
  includeHabits?: boolean;
  includeGoals?: boolean;
  now?: Date;
}

const RULES: Record<Recurrence, string> = {
  none: "",
  daily: "FREQ=DAILY",
  weekdays: "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR",
  weekly: "FREQ=WEEKLY",
  monthly: "FREQ=MONTHLY",
};
const DAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

function text(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/\r\n|\r|\n/g, "\\n").replace(/;/g, "\\;").replace(/,/g, "\\,");
}

function validDay(value: DayKey | undefined): value is DayKey {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function fold(line: string): string {
  const encoder = new TextEncoder();
  let result = "";
  let length = 0;
  for (const character of line) {
    const size = encoder.encode(character).length;
    if (length + size > 75) {
      result += "\r\n ";
      length = 1;
    }
    result += character;
    length += size;
  }
  return result;
}

/** A one-way calendar snapshot; no browser APIs or workspace mutations. */
export function buildCalendar(data: Pick<AppData, "tasks" | "projects" | "habits" | "goals" | "meetings">, options: CalendarOptions = {}): string {
  const now = options.now ?? new Date();
  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  const today = dayKey(now);
  const lines = ["BEGIN:VCALENDAR", "PRODID:-//Personal OS//Calendar Export//EN", "VERSION:2.0", "CALSCALE:GREGORIAN", "X-WR-CALNAME:Personal OS"];
  const event = (uid: string, title: string, due: DayKey, description?: string, rule?: string, time?: string, minutes = 30) => {
    // A timed item is an event in local (floating) time; others are all-day.
    const when = isClockTime(time)
      ? [`DTSTART:${due.replaceAll("-", "")}T${time.replace(":", "")}00`, `DURATION:PT${Math.max(1, Math.round(minutes))}M`]
      : [`DTSTART;VALUE=DATE:${due.replaceAll("-", "")}`, `DTEND;VALUE=DATE:${addDays(due, 1).replaceAll("-", "")}`];
    lines.push("BEGIN:VEVENT", `UID:${text(uid)}@personal-os`, `DTSTAMP:${stamp}`, ...when, `SUMMARY:${text(title)}`);
    if (description) lines.push(`DESCRIPTION:${text(description)}`);
    if (rule) lines.push(`RRULE:${rule}`);
    lines.push("END:VEVENT");
  };
  for (const task of data.tasks) {
    if (task.status === "done" || !validDay(task.due)) continue;
    const project = data.projects.find((p) => p.id === task.projectId);
    const description = [task.note, project?.name].filter(Boolean).join("\n\n");
    let rule = RULES[task.recurrence ?? "none"];
    const dueDay = Number(task.due.slice(8));
    if (task.recurrence === "monthly" && dueDay > 28) {
      const days = Array.from({ length: dueDay - 27 }, (_, index) => 28 + index);
      rule = `FREQ=MONTHLY;BYMONTHDAY=${days.join(",")};BYSETPOS=-1`;
    }
    event(`task-${task.id}`, task.title, task.due, description, rule, task.time, taskLength(task));
  }
  if (options.includeHabits !== false) for (const habit of data.habits) {
    const days = [...new Set(habit.days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort();
    if (habit.archived || days.length === 0) continue;
    const created = new Date(habit.createdAt);
    const start = Number.isFinite(created.getTime()) ? dayKey(created) : today;
    let due = start > today ? start : today;
    while (!days.includes(weekdayOf(due))) due = addDays(due, 1);
    event(`habit-${habit.id}`, habit.name, due, undefined, `FREQ=WEEKLY;BYDAY=${days.map((d) => DAYS[d]).join(",")}`);
  }
  for (const meeting of data.meetings ?? []) {
    if (meeting.status === "cancelled") continue;
    const start = new Date(meeting.startsAt);
    if (!Number.isFinite(start.getTime())) continue;
    // UTC instant form — a floating local time would drift in another zone.
    const fmt = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
    const end = new Date(start.getTime() + meeting.minutes * 60_000);
    lines.push("BEGIN:VEVENT", `UID:${text(`meeting-${meeting.id}`)}@personal-os`, `DTSTAMP:${stamp}`, `DTSTART:${fmt(start)}`, `DTEND:${fmt(end)}`, `SUMMARY:${text(meeting.title)}`);
    if (meeting.agenda) lines.push(`DESCRIPTION:${text(meeting.agenda)}`);
    lines.push("END:VEVENT");
  }
  if (options.includeGoals) for (const goal of data.goals) {
    if (validDay(goal.due)) event(`goal-${goal.id}`, goal.title, goal.due, goal.why);
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
