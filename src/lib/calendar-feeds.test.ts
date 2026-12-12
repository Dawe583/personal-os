import { afterEach, describe, expect, it } from "vitest";
import { FEED_TTL_MS, planningEvents, useCalendarFeeds, type CalendarFeed } from "./calendar-feeds";
import { parseFeed } from "./ics-feed";

const day = "2026-12-10";
const now = new Date(2026, 11, 10, 9);
const feed: CalendarFeed = {
  id: "studio", name: "Studio", color: "#222", url: "https://calendar.example.com/studio.ics", fetchedAt: now.toISOString(),
  events: parseFeed(["BEGIN:VCALENDAR", "BEGIN:VEVENT", "UID:event", "DTSTART:20261210T100000", "DTEND:20261210T110000", "END:VEVENT", "END:VCALENDAR"].join("\r\n")),
};

afterEach(() => useCalendarFeeds.setState(useCalendarFeeds.getInitialState()));

describe("calendar verification before offering a time", () => {
  it("supports local-only planning offline after checking for subscriptions", () => {
    expect(planningEvents(day, now, false)).toBeUndefined();
    useCalendarFeeds.setState({ loaded: true });
    expect(planningEvents(day, now, false)).toEqual([]);
  });

  it("uses only occurrences on the selected day while all subscriptions are current", () => {
    useCalendarFeeds.setState({ feeds: [feed], loaded: true });
    expect(planningEvents(day, now, true)).toMatchObject([{ uid: "event", feedId: "studio" }]);
    expect(planningEvents("2026-12-11", now, true)).toEqual([]);
    expect(planningEvents(day, now, false)).toBeUndefined();
    useCalendarFeeds.setState({ refreshing: true });
    expect(planningEvents(day, now, true)).toBeUndefined();
  });

  it("rejects a single failed, expired, missing, invalid or future snapshot", () => {
    for (const patch of [
      { error: "unreachable" } as const,
      { fetchedAt: new Date(now.getTime() - FEED_TTL_MS).toISOString() },
      { fetchedAt: undefined }, { fetchedAt: "not a date" },
      { fetchedAt: new Date(now.getTime() + 1).toISOString() },
    ]) {
      useCalendarFeeds.setState({ loaded: true, feeds: [feed, { ...feed, id: "other", ...patch }] });
      expect(planningEvents(day, now, true)).toBeUndefined();
    }
  });
});
