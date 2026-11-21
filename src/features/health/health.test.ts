import { describe, expect, it } from "vitest";
import type { HealthDay } from "@/lib/types";
import { activeMinutes, activeStreak, averageSleep, healthSeries, minutesByKind, sleepDebt, weightChange } from "./health";

const day = (date: string, extra: Partial<HealthDay> = {}): HealthDay => ({ date, workouts: [], updatedAt: `${date}T08:00:00Z`, ...extra });
const run = (minutes: number) => ({ id: `r${minutes}`, kind: "run" as const, minutes });
const today = "2026-11-24";

describe("health", () => {
  const days = [
    day("2026-10-20", { weight: 80 }),
    day("2026-11-01", { weight: 79 }),
    day("2026-11-18", { sleep: 9, workouts: [run(30)] }),
    day("2026-11-22", { sleep: 6, weight: 78.4, workouts: [run(20), { id: "y", kind: "yoga", minutes: 40 }] }),
    day("2026-11-23", { sleep: 7, workouts: [run(45)] }),
    day("2026-11-24", { weight: 78 }),
  ];

  it("lines up each day's sleep, weight, minutes and a seven-day weight trend", () => {
    const series = healthSeries(days, today, 3);
    expect(series).toEqual([
      { date: "2026-11-22", sleep: 6, weight: 78.4, trend: 78.4, minutes: 60 },
      { date: "2026-11-23", sleep: 7, weight: null, trend: 78.4, minutes: 45 },
      { date: "2026-11-24", sleep: null, weight: 78, trend: 78.2, minutes: 0 },
    ]);
  });

  it("averages only logged nights and counts sleep debt without payback", () => {
    expect(averageSleep(days, today)).toBeCloseTo(22 / 3);
    expect(averageSleep([], today)).toBeNull();
    expect(sleepDebt(days, today, 8)).toBe(3);
  });

  it("totals active minutes and keeps a streak alive through a today without a workout", () => {
    expect(activeMinutes(days, today)).toBe(135);
    expect(activeStreak(days, today)).toBe(2);
    expect(activeStreak(days, "2026-11-25")).toBe(0);
  });

  it("reports the latest weight and its change over the window", () => {
    expect(weightChange(days, today)).toEqual({ latest: 78, change: -1 });
    expect(weightChange([day(today, { weight: 70 })], today)).toEqual({ latest: 70, change: null });
    expect(weightChange([], today)).toBeNull();
  });

  it("splits minutes by kind, largest first", () => {
    expect(minutesByKind(days, today, 7)).toEqual([{ kind: "run", minutes: 95 }, { kind: "yoga", minutes: 40 }]);
  });
});
