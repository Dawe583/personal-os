import { describe, expect, it } from "vitest";
import { addDays, addMonthsClamped, bestStreak, completionRate, currentStreak, dayKey, diffDays, dueLabelKind, activityLevel, habitActivity, habitTrend, isHabitActive, isScheduled, lastNDays, nextDue } from "./dates";
import { weekDays } from "./format";

const everyDay = [0, 1, 2, 3, 4, 5, 6];
const TODAY = "2026-11-19"; // a Thursday

describe("day keys", () => {
  it("formats local dates and moves across month and year ends", () => {
    expect(dayKey(new Date(2026, 0, 5))).toBe("2026-01-05");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(diffDays("2026-11-19", "2026-11-12")).toBe(7);
  });

  it("is stable across daylight saving changes", () => {
    expect(addDays("2026-03-28", 1)).toBe("2026-03-29");
    expect(addDays("2026-03-29", 1)).toBe("2026-03-30");
    expect(diffDays("2026-03-30", "2026-03-28")).toBe(2);
    expect(lastNDays(3, "2026-10-26")).toEqual(["2026-10-24", "2026-10-25", "2026-10-26"]);
  });

  it("builds the week from the configured first day", () => {
    expect(weekDays(TODAY, 1)[0]).toBe("2026-11-16");
    expect(weekDays(TODAY, 0)[0]).toBe("2026-11-15");
    expect(weekDays("2026-11-15", 1)).toHaveLength(7);
    expect(weekDays("2026-11-15", 1)[6]).toBe("2026-11-15");
  });

  it("classifies due dates", () => {
    expect(dueLabelKind(undefined, TODAY)).toBe("none");
    expect(dueLabelKind("2026-11-18", TODAY)).toBe("overdue");
    expect(dueLabelKind(TODAY, TODAY)).toBe("today");
    expect(dueLabelKind("2026-11-20", TODAY)).toBe("tomorrow");
    expect(dueLabelKind("2026-12-01", TODAY)).toBe("later");
  });
});

describe("streaks", () => {
  it("counts runs beyond ten years and terminates for empty or unscheduled logs", () => {
    const habit = { days: everyDay, log: lastNDays(4000, TODAY) };
    expect(currentStreak(habit, TODAY)).toBe(4000);
    expect(currentStreak(habit, TODAY)).toBe(bestStreak(habit));
    expect(currentStreak({ days: everyDay, log: [] }, TODAY)).toBe(0);
    expect(currentStreak({ days: [0], log: [TODAY] }, TODAY)).toBe(0);
    expect(currentStreak({ days: everyDay, log: ["2026-11-20"] }, TODAY)).toBe(0);
  });

  it("excludes days before the local creation day, including old imported check-ins", () => {
    const habit = { days: everyDay, log: ["2026-11-18", TODAY], createdAt: new Date(2026, 10, 19, 23, 30).toISOString() };
    expect(isHabitActive(habit, "2026-11-18")).toBe(false);
    expect(isScheduled(habit, "2026-11-18")).toBe(false);
    expect(isHabitActive(habit, TODAY)).toBe(true);
    expect(completionRate([habit], lastNDays(30, TODAY))).toBe(1);
    expect(completionRate([habit], ["2026-11-18"])).toBe(0);
    expect(completionRate([{ ...habit, log: [] }], lastNDays(30, TODAY))).toBe(0);
    expect(completionRate([habit], [])).toBe(0);
  });

  it("builds the 30-day trend over the same inclusive window as the rate", () => {
    const habit = { days: everyDay, log: [TODAY] };
    const days = lastNDays(30, TODAY);
    const trend = habitTrend([habit], TODAY);
    expect(trend.map((d) => d.day)).toEqual(days);
    expect(trend.at(-1)).toEqual({ day: TODAY, rate: 100 });
    expect(trend.slice(0, -1).every((d) => d.rate === 0)).toBe(true);
    expect(trend.reduce((sum, d) => sum + (d.rate ?? 0), 0) / 30).toBeCloseTo(completionRate([habit], days) * 100);
    expect(habitTrend([], TODAY).every((d) => d.rate === null)).toBe(true);
  });

  it("leaves gaps before creation and on unscheduled days but keeps missed days at zero", () => {
    const habit = { days: [1, 3, 4], log: [TODAY], createdAt: new Date(2026, 10, 16, 12).toISOString() };
    const rates = new Map(habitTrend([habit], TODAY).map((d) => [d.day, d.rate]));
    expect(rates.get("2026-11-12")).toBeNull();
    expect(rates.get("2026-11-16")).toBe(0);
    expect(rates.get("2026-11-17")).toBeNull();
    expect(rates.get("2026-11-18")).toBe(0);
    expect(rates.get(TODAY)).toBe(100);
  });

  it("counts consecutive days and keeps the streak while today is still open", () => {
    const log = ["2026-11-16", "2026-11-17", "2026-11-18"];
    expect(currentStreak({ days: everyDay, log }, TODAY)).toBe(3);
    expect(currentStreak({ days: everyDay, log: [...log, TODAY] }, TODAY)).toBe(4);
  });

  it("breaks on a missed scheduled day", () => {
    expect(currentStreak({ days: everyDay, log: ["2026-11-15", "2026-11-16", "2026-11-18"] }, TODAY)).toBe(1);
    expect(currentStreak({ days: everyDay, log: ["2026-11-15"] }, TODAY)).toBe(0);
  });

  it("skips days the habit is not scheduled on", () => {
    // Weekdays only: Friday 13th, Monday 16th to Wednesday 18th; the weekend does not break it.
    const habit = { days: [1, 2, 3, 4, 5], log: ["2026-11-13", "2026-11-16", "2026-11-17", "2026-11-18"] };
    expect(currentStreak(habit, TODAY)).toBe(4);
    expect(bestStreak(habit)).toBe(4);
  });

  it("finds the best run and handles empty habits", () => {
    expect(bestStreak({ days: everyDay, log: ["2026-11-01", "2026-11-02", "2026-11-03", "2026-11-05", "2026-11-06"] })).toBe(3);
    expect(bestStreak({ days: everyDay, log: [] })).toBe(0);
    expect(currentStreak({ days: [], log: [TODAY] }, TODAY)).toBe(0);
  });

  it("computes the completion rate over scheduled days only", () => {
    const days = lastNDays(7, TODAY); // Fri 13th to Thu 19th: five weekdays
    expect(completionRate([{ days: [1, 2, 3, 4, 5], log: ["2026-11-16", "2026-11-17", "2026-11-14"] }], days)).toBeCloseTo(2 / 5);
    expect(completionRate([], days)).toBe(0);
  });
});

describe("repeating due dates", () => {
  it("has no next date without a recurrence", () => {
    expect(nextDue(undefined, TODAY, TODAY)).toBeUndefined();
    expect(nextDue("none", TODAY, TODAY)).toBeUndefined();
  });

  it("steps one day, skipping the weekend for weekdays", () => {
    expect(nextDue("daily", TODAY, TODAY)).toBe("2026-11-20");
    expect(nextDue("daily", "2026-11-21", TODAY)).toBe("2026-11-22"); // done early: still the day after its due date
    expect(nextDue("daily", undefined, TODAY)).toBe("2026-11-20");
    expect(nextDue("weekdays", "2026-11-20", "2026-11-20")).toBe("2026-11-23"); // Friday to Monday
    expect(nextDue("weekdays", "2026-11-21", "2026-11-21")).toBe("2026-11-23"); // Saturday to Monday
    expect(nextDue("weekdays", TODAY, TODAY)).toBe("2026-11-20");
  });

  it("keeps the weekday for weekly and the day of the month for monthly", () => {
    expect(nextDue("weekly", TODAY, TODAY)).toBe("2026-11-26");
    expect(nextDue("monthly", TODAY, TODAY)).toBe("2026-12-19");
    expect(nextDue("monthly", "2026-12-19", "2026-12-19")).toBe("2027-01-19");
    expect(addMonthsClamped("2027-01-31", 1)).toBe("2027-02-28");
    expect(addMonthsClamped("2028-01-31", 1)).toBe("2028-02-29");
    expect(nextDue("monthly", "2027-01-31", "2027-01-31")).toBe("2027-02-28");
    expect(nextDue("monthly", "2027-02-28", "2027-02-28", 31)).toBe("2027-03-31");
  });

  it("always lands after today when the task was overdue", () => {
    expect(nextDue("daily", "2026-11-10", TODAY)).toBe("2026-11-20");
    expect(nextDue("weekdays", "2026-11-10", "2026-11-21")).toBe("2026-11-23");
    expect(nextDue("weekly", "2026-11-05", TODAY)).toBe("2026-11-26"); // both Thursdays
    expect(nextDue("weekly", "2026-11-03", TODAY)).toBe("2026-11-24"); // stays on Tuesday
    expect(nextDue("monthly", "2026-08-31", TODAY)).toBe("2026-11-30");
    expect(nextDue("monthly", "2026-10-19", TODAY)).toBe("2026-12-19");
  });
});

describe("habit activity", () => {
  const daily = { days: [0, 1, 2, 3, 4, 5, 6], log: ["2026-11-16", "2026-11-17"], createdAt: "2026-11-01T08:00:00" };
  const weekdays = { days: [1, 2, 3, 4, 5], log: ["2026-11-16"], createdAt: "2026-11-17T08:00:00" };

  it("counts completed against scheduled habits per day", () => {
    expect(habitActivity([daily, weekdays], ["2026-11-15", "2026-11-16", "2026-11-17", "2026-11-18"])).toEqual([
      { day: "2026-11-15", done: 0, total: 1 },
      // The second habit did not exist yet, so its early check-in does not count.
      { day: "2026-11-16", done: 1, total: 1 },
      { day: "2026-11-17", done: 1, total: 2 },
      { day: "2026-11-18", done: 0, total: 2 },
    ]);
  });

  it("covers 84 days for the 12-week heatmap", () => {
    const days = lastNDays(84, "2026-11-22");
    expect(days[0]).toBe("2026-08-31");
    expect(habitActivity([daily], days)).toHaveLength(84);
  });

  it("maps a day to one of five intensity levels", () => {
    expect(activityLevel(0, 0)).toBe(0);
    expect(activityLevel(0, 4)).toBe(0);
    expect(activityLevel(1, 10)).toBe(1);
    expect(activityLevel(1, 4)).toBe(1);
    expect(activityLevel(2, 4)).toBe(2);
    expect(activityLevel(3, 4)).toBe(3);
    expect(activityLevel(9, 10)).toBe(3);
    expect(activityLevel(4, 4)).toBe(4);
    expect(activityLevel(1, 1)).toBe(4);
  });
});
