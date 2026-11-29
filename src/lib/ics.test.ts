import { describe, expect, it } from "vitest";
import { buildCalendar } from "./ics";
import type { AppData, Habit, Task } from "./types";

const now = new Date("2026-01-31T12:34:56Z");
const task: Task = { id: "one", title: "Plan", due: "2026-01-31", status: "todo", priority: 0, order: 0, createdAt: now.toISOString() };
const habit: Habit = { id: "walk", name: "Walk", days: [1, 3, 5], log: [], emoji: "", color: "", createdAt: now.toISOString() };
const empty: Pick<AppData, "tasks" | "projects" | "habits" | "goals" | "meetings"> = { tasks: [], projects: [], habits: [], goals: [], meetings: [] };
const build = (data: Partial<typeof empty> = {}, options = {}) => buildCalendar({ ...empty, ...data }, { now, ...options });
const unfold = (value: string) => value.replace(/\r\n /g, "");

describe("buildCalendar", () => {
  it("writes an empty calendar with CRLF records and metadata", () => {
    const result = build();
    expect(result).toContain("PRODID:-//Personal OS//Calendar Export//EN\r\nVERSION:2.0\r\n");
    expect(result).toContain("X-WR-CALNAME:Personal OS\r\nEND:VCALENDAR\r\n");
    expect(result).not.toContain("VEVENT");
    expect(result.replaceAll("\r\n", "")).not.toMatch(/[\r\n]/);
  });

  it("exports only open dated tasks with stable ids, descriptions and exclusive ends", () => {
    const result = unfold(build({ tasks: [{ ...task, note: "Details", projectId: "p" }, { ...task, id: "done", status: "done" }, { ...task, id: "undated", due: undefined }], projects: [{ id: "p", name: "Work", color: "", createdAt: "" }] }));
    expect(result.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(result).toContain("UID:task-one@personal-os\r\nDTSTAMP:20260131T123456Z");
    expect(result).toContain("DTSTART;VALUE=DATE:20260131\r\nDTEND;VALUE=DATE:20260201");
    expect(result).toContain("SUMMARY:Plan\r\nDESCRIPTION:Details\\n\\nWork");
    expect(result).not.toContain("RRULE");
  });

  it("exports a timed task as a half-hour event in local time", () => {
    const result = build({ tasks: [{ ...task, time: "09:05", recurrence: "weekly" }] });
    expect(result).toContain("DTSTART:20260131T090500\r\nDURATION:PT30M\r\nSUMMARY:Plan");
    expect(result).toContain("RRULE:FREQ=WEEKLY");
    expect(result).not.toContain("VALUE=DATE");
    expect(build({ tasks: [{ ...task, time: "09:05", estimateMin: 90 }] })).toContain("DURATION:PT90M");
  });

  it.each([
    ["daily", "FREQ=DAILY"], ["weekdays", "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR"],
    ["weekly", "FREQ=WEEKLY"], ["monthly", "FREQ=MONTHLY"],
  ] as const)("maps %s task recurrence", (recurrence, rule) => {
    expect(build({ tasks: [{ ...task, due: "2026-01-28", recurrence }] })).toContain(`RRULE:${rule}\r\n`);
  });

  it.each([
    [29, "28,29"], [30, "28,29,30"], [31, "28,29,30,31"],
  ])("clamps monthly recurrence on day %i to the last available candidate", (day, days) => {
    const result = build({ tasks: [{ ...task, due: `2026-01-${day}`, recurrence: "monthly" }] });
    expect(result).toContain(`RRULE:FREQ=MONTHLY;BYMONTHDAY=${days};BYSETPOS=-1\r\n`);
  });

  it("escapes TEXT and folds UTF-8 without splitting characters at 75 octets", () => {
    const title = "Ž😀".repeat(60) + "\\;,\r\nnext\rline\nlast";
    const result = build({ tasks: [{ ...task, title }] });
    for (const line of result.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(unfold(result)).toContain(`SUMMARY:${"Ž😀".repeat(60)}\\\\\\;\\,\\nnext\\nline\\nlast\r\n`);
    expect(result).not.toContain("�");
  });

  it("exports active scheduled habits on the next matching day and can exclude them", () => {
    const data = { habits: [habit, { ...habit, id: "archived", archived: true }, { ...habit, id: "empty", days: [] }] };
    const result = build(data);
    expect(result.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(result).toContain("UID:habit-walk@personal-os");
    expect(result).toContain("DTSTART;VALUE=DATE:20260202");
    expect(result).toContain("RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR");
    expect(build(data, { includeHabits: false })).not.toContain("VEVENT");
    expect(build({ habits: [{ ...habit, createdAt: "2026-03-02T12:00:00Z" }] })).toContain("DTSTART;VALUE=DATE:20260302");
  });

  it("skips invalid dates and schedules, falling back to today for invalid habit creation", () => {
    expect(build({ tasks: [{ ...task, due: "2026-02-30" }, { ...task, due: "bad\r\nSUMMARY:bad" }], habits: [{ ...habit, days: [-1, 7, 1.5] }] })).not.toContain("VEVENT");
    expect(build({ habits: [{ ...habit, days: [6], createdAt: "bad" }] })).toContain("DTSTART;VALUE=DATE:20260131");
    expect(() => build({}, { now: new Date("bad") })).toThrow(RangeError);
  });

  it("optionally includes dated goals", () => {
    const goals = [{ id: "g", title: "Finish", why: "Reason", due: "2026-12-31", target: 1, current: 0, unit: "", color: "", milestones: [], createdAt: "" }];
    expect(build({ goals })).not.toContain("VEVENT");
    expect(build({ goals }, { includeGoals: true })).toContain("UID:goal-g@personal-os");
    expect(build({ goals }, { includeGoals: true })).toContain("DTEND;VALUE=DATE:20270101");
  });
});
