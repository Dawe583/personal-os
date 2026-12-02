import { describe, expect, it } from "vitest";
import { buildCalendar } from "./ics";
import { isCalendarText, occurrences, parseFeed } from "./ics-feed";

const cal = (...events: string[]) => ["BEGIN:VCALENDAR", "VERSION:2.0", ...events.flatMap((e) => ["BEGIN:VEVENT", ...e.trim().split("\n").map((l) => l.trim().replace(/^~/, " ")), "END:VEVENT"]), "END:VCALENDAR"].join("\r\n");
const window = (from: string, to: string) => [Date.parse(from), Date.parse(to)] as const;
const iso = (ms: number) => new Date(ms).toISOString();

describe("parseFeed", () => {
  it("reads UTC, zoned and folded events and unescapes text", () => {
    const text = cal(`
      UID:a
      SUMMARY:Standup\\, team
      DTSTART:20261124T090000Z
      DTEND:20261124T091500Z`, `
      UID:b
      SUMMARY:Lunch with a very long title that the server folded onto
      ~a second line
      LOCATION:Café\\nPrague
      DTSTART;TZID=Europe/Prague:20260715T120000
      DURATION:PT1H30M`);
    const events = occurrences(parseFeed(text), ...window("2026-01-01T00:00:00Z", "2027-01-01T00:00:00Z"));
    expect(events.map((e) => [e.title, iso(e.start), iso(e.end)])).toEqual([
      ["Lunch with a very long title that the server folded ontoa second line", "2026-07-15T10:00:00.000Z", "2026-07-15T11:30:00.000Z"],
      ["Standup, team", "2026-11-24T09:00:00.000Z", "2026-11-24T09:15:00.000Z"],
    ]);
    expect(events[0].location).toBe("Café\nPrague");
  });

  it("reads all-day events at local midnight and skips alarms, cancelled and malformed events", () => {
    const text = cal(`
      UID:day
      SUMMARY:Holiday
      DTSTART;VALUE=DATE:20261124
      DTEND;VALUE=DATE:20261126
      BEGIN:VALARM
      SUMMARY:Alarm
      END:VALARM`, "UID:gone\nSTATUS:CANCELLED\nDTSTART:20261124T100000Z", "UID:bad\nDTSTART:nope");
    const [day, ...rest] = occurrences(parseFeed(text), new Date(2026, 10, 25).getTime(), new Date(2026, 10, 26).getTime());
    expect(rest).toEqual([]);
    expect(day).toMatchObject({ title: "Holiday", allDay: true, start: new Date(2026, 10, 24).getTime(), end: new Date(2026, 10, 26).getTime() });
  });

  it("recognizes calendar text", () => {
    expect(isCalendarText("\uFEFF BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(isCalendarText("<html>")).toBe(false);
  });

  it("keeps transparent events visible without marking them busy", () => {
    const text = cal("UID:holiday\nDTSTART;VALUE=DATE:20261124\nTRANSP:TRANSPARENT",
      "UID:offsite\nDTSTART;VALUE=DATE:20261124");
    const [holiday, offsite] = occurrences(parseFeed(text), new Date(2026, 10, 24).getTime(), new Date(2026, 10, 25).getTime());
    expect(holiday).toMatchObject({ uid: "holiday", allDay: true, transparent: true });
    expect(offsite).toMatchObject({ uid: "offsite", allDay: true });
    expect(offsite.transparent).toBeUndefined();
  });
});

describe("occurrences", () => {
  it("expands weekly rules across DST in the event's zone, with exceptions and moved instances", () => {
    const text = cal(`
      UID:weekly
      SUMMARY:Review
      DTSTART;TZID=Europe/Prague:20261019T100000
      DTEND;TZID=Europe/Prague:20261019T110000
      RRULE:FREQ=WEEKLY;BYDAY=MO,WE;COUNT=6
      EXDATE;TZID=Europe/Prague:20261021T100000`, `
      UID:weekly
      RECURRENCE-ID;TZID=Europe/Prague:20261026T100000
      SUMMARY:Review (moved)
      DTSTART;TZID=Europe/Prague:20261026T150000
      DTEND;TZID=Europe/Prague:20261026T160000`);
    const events = occurrences(parseFeed(text), ...window("2026-10-01T00:00:00Z", "2026-12-01T00:00:00Z"));
    // Summer time ends on 25 Oct: 10:00 in Prague is 08:00Z before, 09:00Z after.
    expect(events.map((e) => [e.title, iso(e.start)])).toEqual([
      ["Review", "2026-10-19T08:00:00.000Z"],
      ["Review (moved)", "2026-10-26T14:00:00.000Z"],
      ["Review", "2026-10-28T09:00:00.000Z"],
      ["Review", "2026-11-02T09:00:00.000Z"],
      ["Review", "2026-11-04T09:00:00.000Z"],
    ]);
  });

  it("expands daily rules with an interval and an UNTIL", () => {
    const text = cal("UID:d\nSUMMARY:Run\nDTSTART:20261101T060000Z\nDURATION:PT30M\nRRULE:FREQ=DAILY;INTERVAL=2;UNTIL=20261107T060000Z");
    expect(occurrences(parseFeed(text), ...window("2026-11-01T00:00:00Z", "2026-12-01T00:00:00Z")).map((e) => iso(e.start).slice(0, 10))).toEqual(["2026-11-01", "2026-11-03", "2026-11-05", "2026-11-07"]);
  });

  it("expands monthly rules by weekday ordinal and by month day, and yearly rules", () => {
    const text = cal(
      "UID:m\nSUMMARY:Last Friday\nDTSTART:20260130T120000Z\nRRULE:FREQ=MONTHLY;BYDAY=-1FR",
      "UID:n\nSUMMARY:Rent\nDTSTART:20260131T080000Z\nRRULE:FREQ=MONTHLY",
      "UID:y\nSUMMARY:Birthday\nDTSTART;VALUE=DATE:20200315\nRRULE:FREQ=YEARLY",
    );
    const events = occurrences(parseFeed(text), ...window("2026-02-01T00:00:00Z", "2026-04-01T00:00:00Z"));
    expect(events.map((e) => [e.title, e.allDay ? new Date(e.start).getDate() : iso(e.start).slice(0, 10)])).toEqual([
      ["Last Friday", "2026-02-27"],
      ["Birthday", 15],
      ["Last Friday", "2026-03-27"],
      ["Rent", "2026-03-31"],
    ]);
  });

  it("limits daily rules by weekday and month, intersects monthly day filters, and picks yearly BYSETPOS from the whole year", () => {
    const days = (rule: string, from: string, to: string) => occurrences(parseFeed(cal(`UID:r\nSUMMARY:R\nDTSTART:${rule}`)), ...window(from, to)).map((e) => iso(e.start).slice(0, 10));
    expect(days("20261127T080000Z\nRRULE:FREQ=DAILY;BYDAY=MO,TU,WE,TH,FR;COUNT=3", "2026-11-01T00:00:00Z", "2026-12-31T00:00:00Z")).toEqual(["2026-11-27", "2026-11-30", "2026-12-01"]);
    expect(days("20261130T080000Z\nRRULE:FREQ=WEEKLY;BYMONTH=12;COUNT=2", "2026-11-01T00:00:00Z", "2027-01-31T00:00:00Z")).toEqual(["2026-12-07", "2026-12-14"]);
    expect(days("20260101T080000Z\nRRULE:FREQ=MONTHLY;BYDAY=FR;BYMONTHDAY=13;COUNT=2", "2026-01-01T00:00:00Z", "2028-01-01T00:00:00Z")).toEqual(["2026-02-13", "2026-03-13"]);
    expect(days("20260101T080000Z\nRRULE:FREQ=YEARLY;BYMONTH=3,9;BYDAY=MO;BYSETPOS=-1", "2026-01-01T00:00:00Z", "2027-01-01T00:00:00Z")).toEqual(["2026-09-28"]);
  });

  it("reads the app's own export back", () => {
    const now = new Date("2026-01-31T12:00:00Z");
    const text = buildCalendar({ tasks: [{ id: "t", title: "Plan", due: "2026-02-02", time: "09:30", status: "todo", priority: 0, order: 0, createdAt: now.toISOString() }], projects: [], habits: [], goals: [], meetings: [] }, { now });
    const [event] = occurrences(parseFeed(text), new Date(2026, 1, 2).getTime(), new Date(2026, 1, 3).getTime());
    expect(event).toMatchObject({ title: "Plan", start: new Date(2026, 1, 2, 9, 30).getTime(), end: new Date(2026, 1, 2, 10).getTime() });
  });
});
