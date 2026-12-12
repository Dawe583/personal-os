import { describe, expect, it } from "vitest";
import { toggleHabitDay } from "@/lib/domain";
import { weekDays } from "@/lib/format";
import type { Habit } from "@/lib/types";
import { checkinsForToday, habitDay } from "./checkins";

function habit(patch: Partial<Habit> = {}): Habit {
  return {
    id: "read", name: "Read a chapter", emoji: "📚", color: "#345678",
    days: [0, 1, 2, 3, 4, 5, 6], createdAt: new Date(2026, 2, 28, 0, 1).toISOString(),
    log: [], ...patch,
  };
}

describe("habit check-ins", () => {
  it("counts a scheduled date once and does not change order or logs when toggled", () => {
    const day = "2026-03-29";
    const read = habit({ log: ["2026-03-28"] });
    const swim = habit({ id: "swim", log: [day, day] });
    const rest = habit({ id: "rest", days: [1], log: [day] });
    const hidden = habit({ id: "hidden", archived: true });
    const habits = [read, rest, swim, hidden];
    const original = structuredClone(habits);
    const plan = checkinsForToday(habits, day);
    expect(plan.scheduled).toEqual([read, swim]);
    expect(plan.done).toBe(1);
    expect(plan.rest).toEqual([{ habit: rest, next: "2026-03-30" }]);
    const marked = toggleHabitDay(read, day);
    expect(checkinsForToday([marked, rest, swim, hidden], day).done).toBe(2);
    expect(toggleHabitDay(marked, day)).toEqual(read);
    expect(habits).toEqual(original);
  });

  it("uses the actual local creation date; future and inactive cells are never actionable", () => {
    const read = habit({ log: ["2026-03-27", "2026-03-28", "2026-03-30"] });
    const statuses = (start: 0 | 1) => weekDays("2026-03-29", start).map((day) => habitDay(read, day, "2026-03-29"));
    expect(statuses(1)).toEqual(["inactive", "inactive", "inactive", "inactive", "inactive", "done", "due"]);
    expect(statuses(0)).toEqual(["due", "future", "future", "future", "future", "future", "future"]);
    expect(habitDay(habit({ archived: true }), "2026-03-29", "2026-03-29")).toBe("inactive");
    expect(habitDay(habit({ days: [1] }), "2026-03-29", "2026-03-29")).toBe("rest");
  });

  it.each([
    ["2026-03-28", "2026-03-30"],
    ["2026-10-24", "2026-10-26"],
    ["2026-12-31", "2027-01-04"],
  ])("finds the next Monday after %s without adding 24-hour durations", (day, next) => {
    expect(checkinsForToday([habit({ days: [1] })], day).rest[0].next).toBe(next);
  });

  it("distinguishes no active habits from a rest day or an empty legacy schedule", () => {
    expect(checkinsForToday([], "2026-03-29")).toEqual({ scheduled: [], rest: [], done: 0 });
    const never = habit({ days: [] });
    expect(checkinsForToday([never], "2026-03-29").rest).toEqual([{ habit: never, next: null }]);
    const later = habit({ createdAt: new Date(2026, 3, 15, 23).toISOString(), days: [3] });
    expect(checkinsForToday([later], "2026-03-29").rest[0].next).toBe("2026-04-15");
  });
});
