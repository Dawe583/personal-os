import { describe, expect, it } from "vitest";
import { correlations, dailyMetrics, findingFor, interval, MIN_DAYS, PAIRS, pearson, type CorrelationSources } from "./correlations";
import { addDays, lastNDays } from "./dates";
import type { Habit, HealthDay } from "./types";

const TODAY = "2026-11-24";
const empty = (): CorrelationSources => ({ health: [], diary: [], tasks: [], habits: [], focus: {} });
const day = (date: string, sleep?: number, minutes = 0): HealthDay => ({ date, sleep, workouts: minutes ? [{ id: date, kind: "run", minutes }] : [], updatedAt: "" });
const page = (date: string, mood: 1 | 2 | 3 | 4 | 5) => ({ id: date, date, mood, text: "", createdAt: "", updatedAt: "" });
const pair = (id: string) => PAIRS.find((p) => p.id === id)!;

describe("pearson", () => {
  it("is 1 and -1 on straight lines and null without variation", () => {
    expect(pearson([1, 2, 3], [2, 4, 6])).toBeCloseTo(1);
    expect(pearson([1, 2, 3], [3, 2, 1])).toBeCloseTo(-1);
    expect(pearson([1, 1, 1], [1, 2, 3])).toBeNull();
  });

  it("gives a 95% interval that narrows with more days", () => {
    const [lo10, hi10] = interval(0.5, 10);
    const [lo100, hi100] = interval(0.5, 100);
    expect(lo10).toBeLessThan(0);
    expect(hi10).toBeGreaterThan(0.5);
    expect(lo100).toBeGreaterThan(0.3);
    expect(hi100 - lo100).toBeLessThan(hi10 - lo10);
  });
});

describe("dailyMetrics", () => {
  it("keeps unknown days unknown instead of zero", () => {
    const src = empty();
    src.health = [day("2026-11-20", 7, 30), day("2026-11-21", undefined)];
    src.tasks = [{ id: "t", title: "", status: "done", priority: 0, createdAt: "", completedAt: "2026-11-21T10:00:00", order: 0 }];
    src.focus = { "2026-11-22": { sessions: 2, minutes: 50 } };
    const [d20, d21, d22] = dailyMetrics(src, ["2026-11-20", "2026-11-21", "2026-11-22"]);
    expect(d20).toEqual({ date: "2026-11-20", sleep: 7, exercise: 30 });
    expect(d21).toEqual({ date: "2026-11-21", exercise: 0, tasks: 1 });
    expect(d22).toEqual({ date: "2026-11-22", tasks: 0, focus: 50 });
  });

  it("scores habits as the share done of those scheduled, skipping archived ones and days with none", () => {
    const src = empty();
    const h = (id: string, days: number[], log: string[], archived = false): Habit => ({ id, name: id, emoji: "", color: "", days, log, archived, createdAt: "2026-11-01T00:00:00" });
    // 2026-11-23 is a Monday, 2026-11-22 a Sunday.
    src.habits = [h("a", [1], ["2026-11-23"]), h("b", [1, 2], []), h("c", [1], ["2026-11-23"], true)];
    const [sun, mon] = dailyMetrics(src, ["2026-11-22", "2026-11-23"]);
    expect(sun.habits).toBeUndefined();
    expect(mon.habits).toBe(50);
  });
});

describe("findings", () => {
  it("says there is not enough data below the minimum", () => {
    const src = empty();
    const days = lastNDays(MIN_DAYS - 1, addDays(TODAY, -1));
    src.health = days.map((d, i) => day(d, 6 + (i % 3)));
    src.diary = days.map((d, i) => page(d, ((i % 3) + 2) as 2 | 3 | 4));
    const f = correlations(src, TODAY, 30).find((x) => x.pair.id === "sleep-mood")!;
    expect(f.state).toBe("insufficient");
    expect(f.points).toHaveLength(MIN_DAYS - 1);
    expect(f.r).toBeNull();
  });

  it("finds a strong, confident link and splits the days at the median", () => {
    const src = empty();
    const days = lastNDays(20, addDays(TODAY, -1));
    src.health = days.map((d, i) => day(d, i % 2 ? 8 : 6));
    src.diary = days.map((d, i) => page(d, i % 2 ? 4 : 2));
    const [top] = correlations(src, TODAY, 30);
    expect(top.pair.id).toBe("sleep-mood");
    expect(top.state).toBe("result");
    expect(top.r).toBe(1);
    expect(top.confident).toBe(true);
    expect(top.strength).toBe("strong");
    expect(top.split).toMatchObject({ threshold: 8, any: false, high: { mean: 4 }, low: { mean: 2 } });
    expect(top.split!.high.days).toHaveLength(10);
  });

  it("treats identical inexact values as flat", () => {
    expect(pearson(Array(10).fill(7.2), [1, 2, 3, 4, 5, 1, 2, 3, 4, 5])).toBeNull();
  });

  it("labels the high group by its smallest value when the median is the maximum", () => {
    const metrics = Array.from({ length: 10 }, (_, i) => ({ date: addDays("2026-11-01", i), sleep: i < 3 ? 6 : 8, mood: i < 3 ? 2 : 4 }));
    const f = findingFor({ id: "sleep-mood", x: "sleep", y: "mood", lag: 0 }, metrics);
    expect(f.split).toMatchObject({ threshold: 8, any: false, high: { mean: 4 }, low: { mean: 2 } });
    expect(f.split!.high.days).toHaveLength(7);
  });

  it("does not claim a link the interval cannot rule out", () => {
    const metrics = Array.from({ length: 12 }, (_, i) => ({ date: addDays("2026-11-01", i), sleep: [6, 7, 8, 6, 7, 8, 6, 7, 8, 6, 7, 8][i], mood: [3, 4, 3, 4, 3, 3, 4, 3, 4, 4, 3, 3][i] }));
    const f = findingFor(pair("sleep-mood"), metrics);
    expect(f.state).toBe("result");
    expect(f.confident).toBe(false);
  });

  it("reports a flat side and leaves today out", () => {
    const src = empty();
    const days = lastNDays(15, TODAY);
    src.health = days.map((d) => day(d, 7));
    src.diary = days.map((d, i) => page(d, ((i % 4) + 1) as 1 | 2 | 3 | 4));
    const f = correlations(src, TODAY, 30).find((x) => x.pair.id === "sleep-mood")!;
    expect(f.state).toBe("flat");
    expect(f.points.map((p) => p.date)).not.toContain(TODAY);
  });

  it("pairs exercise with the sleep of the night after", () => {
    const metrics = [{ date: "2026-11-01", exercise: 40 }, { date: "2026-11-02", sleep: 8.5, exercise: 0 }, { date: "2026-11-03", sleep: 6 }];
    const f = findingFor(pair("exercise-sleep"), metrics);
    expect(f.points).toEqual([{ date: "2026-11-01", x: 40, y: 8.5 }, { date: "2026-11-02", x: 0, y: 6 }]);
  });
});
