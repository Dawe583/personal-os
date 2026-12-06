import { describe, expect, it } from "vitest";
import { parseCapture, resolveCapture } from "./capture";

// Friday.
const today = "2026-11-20";

describe("parseCapture", () => {
  it("keeps a plain title untouched", () => {
    expect(parseCapture("Buy milk", today)).toEqual({ title: "Buy milk", priority: 0, due: undefined, tags: [], recurrence: "none" });
  });

  it("reads priority, tags and a trailing due word", () => {
    expect(parseCapture("Buy hardware wallet !p1 #Personal tomorrow", today)).toEqual({
      title: "Buy hardware wallet",
      priority: 3,
      due: "2026-11-21",
      tags: ["personal"],
      recurrence: "none",
    });
    expect(parseCapture("Zavolat mámě !! dnes", today)).toMatchObject({ title: "Zavolat mámě", priority: 2, due: today });
    expect(parseCapture("Úklid zítra", today).due).toBe("2026-11-21");
    expect(parseCapture("Úklid ZITRA", today).due).toBe("2026-11-21");
  });

  it("does not eat a phrase that is the whole title", () => {
    expect(parseCapture("tomorrow", today)).toMatchObject({ title: "tomorrow", due: undefined });
    expect(parseCapture("in 2 days", today)).toMatchObject({ title: "in 2 days", due: undefined });
    expect(parseCapture("every day", today)).toMatchObject({ title: "every day", recurrence: "none" });
  });

  it("reads relative days in both languages", () => {
    expect(parseCapture("Pay invoice day after tomorrow", today).due).toBe("2026-11-22");
    expect(parseCapture("Zaplatit fakturu pozítří", today).due).toBe("2026-11-22");
    expect(parseCapture("Renew passport in 3 days", today)).toMatchObject({ title: "Renew passport", due: "2026-11-23" });
    expect(parseCapture("Prodloužit pas za 2 týdny", today)).toMatchObject({ title: "Prodloužit pas", due: "2026-12-04" });
    expect(parseCapture("Dentist in a week", today).due).toBe("2026-11-27");
    expect(parseCapture("Report next month", today).due).toBe("2026-12-20");
    expect(parseCapture("Revize příští týden", today).due).toBe("2026-11-27");
  });

  it("reads weekdays as the next one after today", () => {
    expect(parseCapture("Gym monday", today).due).toBe("2026-11-23");
    expect(parseCapture("Gym friday", today).due).toBe("2026-11-27");
    expect(parseCapture("Call Anna on wed", today).due).toBe("2026-11-25");
    expect(parseCapture("Schůzka ve středu", today)).toMatchObject({ title: "Schůzka", due: "2026-11-25" });
    expect(parseCapture("Nákup v sobotu", today).due).toBe("2026-11-21");
    expect(parseCapture("Nákup pátek", today).due).toBe("2026-11-27");
  });

  it("leaves short Czech words alone", () => {
    expect(parseCapture("Zeptat se jestli ne", today)).toMatchObject({ title: "Zeptat se jestli ne", due: undefined });
    expect(parseCapture("Look at the sun", today).due).toBeUndefined();
  });

  it("reads explicit dates, rolling a past day and month to next year", () => {
    expect(parseCapture("Christmas gifts 24.12.", today).due).toBe("2026-12-24");
    expect(parseCapture("Christmas gifts 24. 12.", today)).toMatchObject({ title: "Christmas gifts", due: "2026-12-24" });
    expect(parseCapture("Taxes 31.3.", today).due).toBe("2027-03-31");
    expect(parseCapture("Taxes 31.3.2028", today).due).toBe("2028-03-31");
    expect(parseCapture("Ship it 2026-12-01", today).due).toBe("2026-12-01");
    expect(parseCapture("Ship it by 2026-12-01", today)).toMatchObject({ title: "Ship it", due: "2026-12-01" });
  });

  it("ignores impossible dates and version numbers", () => {
    expect(parseCapture("Fix 31.2.", today).due).toBeUndefined();
    expect(parseCapture("Upgrade to 3.5", today)).toMatchObject({ title: "Upgrade to 3.5", due: undefined });
  });

  it("reads a rhythm and starts it today or on the named day", () => {
    expect(parseCapture("Water plants every day", today)).toMatchObject({ title: "Water plants", recurrence: "daily", due: today });
    expect(parseCapture("Zalít květiny denně", today)).toMatchObject({ recurrence: "daily", due: today });
    expect(parseCapture("Weekly review každý týden", today)).toMatchObject({ title: "Weekly review", recurrence: "weekly" });
    expect(parseCapture("Team sync every monday", today)).toMatchObject({ title: "Team sync", recurrence: "weekly", due: "2026-11-23" });
    expect(parseCapture("Úklid každou sobotu", today)).toMatchObject({ title: "Úklid", recurrence: "weekly", due: "2026-11-21" });
    expect(parseCapture("Standup every working day", today)).toMatchObject({ title: "Standup", recurrence: "weekdays", due: today });
    expect(parseCapture("Standup pracovní dny", today)).toMatchObject({ title: "Standup", recurrence: "weekdays" });
  });

  it("moves a weekday rhythm that would start on a weekend to Monday", () => {
    expect(parseCapture("Standup every weekday", "2026-11-21")).toMatchObject({ recurrence: "weekdays", due: "2026-11-23" });
  });

  it("reads a date and a rhythm in either order", () => {
    expect(parseCapture("Pay rent every month 1.12. !! #home", today)).toEqual({ title: "Pay rent", priority: 2, due: "2026-12-01", tags: ["home"], recurrence: "monthly" });
    expect(parseCapture("Pay rent 1.12. monthly", today)).toMatchObject({ title: "Pay rent", due: "2026-12-01", recurrence: "monthly" });
  });

  it("never reads inherited object keys as dates or rhythms", () => {
    for (const word of ["constructor", "toString", "__proto__", "hasOwnProperty"]) {
      expect(parseCapture(`Fix ${word}`, today)).toMatchObject({ title: `Fix ${word}`, due: undefined, recurrence: "none" });
      expect(parseCapture(`Fix in 2 ${word}`, today)).toMatchObject({ due: undefined });
      expect(parseCapture(`Fix every ${word}`, today)).toMatchObject({ recurrence: "none" });
    }
  });

  it("lets an explicit date start a weekday rhythm in either order", () => {
    expect(parseCapture("Team sync every monday 30.11.", today)).toMatchObject({ title: "Team sync", due: "2026-11-30", recurrence: "weekly" });
    expect(parseCapture("Team sync 30.11. every monday", today)).toMatchObject({ title: "Team sync", due: "2026-11-30", recurrence: "weekly" });
  });

  it("rolls 29.2. to the next leap year", () => {
    expect(parseCapture("Leap party 29.2.", "2028-11-21")).toMatchObject({ title: "Leap party", due: "2032-02-29" });
    expect(parseCapture("Leap party 29.2.", "2027-01-10")).toMatchObject({ due: "2028-02-29" });
    expect(parseCapture("Leap party 29.2.2027", today)).toMatchObject({ title: "Leap party 29.2.2027", due: undefined });
  });

  it("reads a time with or without a date, in any order", () => {
    expect(parseCapture("Dentist tomorrow at 14:30", today)).toMatchObject({ title: "Dentist", due: "2026-11-21", time: "14:30" });
    expect(parseCapture("Zubař v 9:05 zítra", today)).toMatchObject({ title: "Zubař", due: "2026-11-21", time: "09:05" });
    expect(parseCapture("Call mum 3pm", today)).toMatchObject({ title: "Call mum", due: today, time: "15:00" });
    expect(parseCapture("Call mum 12 am", today)).toMatchObject({ title: "Call mum", time: "00:00" });
    expect(parseCapture("Standup every weekday 9:15", today)).toMatchObject({ title: "Standup", recurrence: "weekdays", due: today, time: "09:15" });
    expect(parseCapture("Pay rent 1.12. 11:15am !!", today)).toMatchObject({ title: "Pay rent", due: "2026-12-01", time: "11:15", priority: 2 });
  });

  it("leaves impossible times, a second time and a bare time alone", () => {
    expect(parseCapture("Fix 25:00", today)).toEqual({ title: "Fix 25:00", priority: 0, due: undefined, tags: [], recurrence: "none" });
    expect(parseCapture("Fix 13pm", today)).toEqual({ title: "Fix 13pm", priority: 0, due: undefined, tags: [], recurrence: "none" });
    expect(parseCapture("Meet 10:00 11:00", today)).toMatchObject({ title: "Meet 10:00", time: "11:00" });
    expect(parseCapture("14:00", today)).toEqual({ title: "14:00", priority: 0, due: undefined, tags: [], recurrence: "none" });
    expect(parseCapture("Buy milk", today)).not.toHaveProperty("time");
  });

  it("reads one date only", () => {
    expect(parseCapture("Move tomorrow to friday", today)).toMatchObject({ title: "Move tomorrow to", due: "2026-11-27" });
  });
});

describe("resolveCapture", () => {
  const projects = [{ id: "p1", name: "Side project" }, { id: "p2", name: "Home" }];

  it("files the task under the first tag naming a project and keeps other tags in the title", () => {
    const parsed = parseCapture("Fix roof #home #urgent", today);
    expect(resolveCapture(parsed, projects)).toEqual({ title: "Fix roof #urgent", projectId: "p2", taggedProject: true });
    expect(resolveCapture(parseCapture("Ship #side-project", today), projects).projectId).toBe("p1");
    expect(resolveCapture(parseCapture("Plan #home #side-project", today), projects)).toEqual({ title: "Plan #side-project", projectId: "p2", taggedProject: true });
  });

  it("falls back to the given project", () => {
    expect(resolveCapture(parseCapture("Plan", today), projects, "p1")).toEqual({ title: "Plan", projectId: "p1", taggedProject: false });
    expect(resolveCapture(parseCapture("Plan", today), projects, "gone").projectId).toBeUndefined();
  });

  it("reads a spaced am/pm time after a prefix, with a date or a rhythm before it", () => {
    expect(parseCapture("Call tomorrow at 3 pm", today)).toMatchObject({ title: "Call", due: "2026-11-21", time: "15:00" });
    expect(parseCapture("Call every week at 3 pm", today)).toMatchObject({ title: "Call", recurrence: "weekly", time: "15:00" });
  });

  it("puts a timed or repeating task without a date on the fallback day", () => {
    expect(parseCapture("Dentist at 14:00", today, "2026-11-25")).toMatchObject({ due: "2026-11-25", time: "14:00" });
    expect(parseCapture("Dentist tomorrow at 14:00", today, "2026-11-25")).toMatchObject({ due: "2026-11-21" });
    expect(parseCapture("Run daily", today, "2026-11-25")).toMatchObject({ due: "2026-11-25" });
  });
});
