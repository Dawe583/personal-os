import { addDays, completionRate, dayKey, isScheduled, lastNDays } from "./dates";
import type { FocusDay } from "./focus";
import type { DayKey, DiaryEntry, Habit, HealthDay, Task } from "./types";

/** On-device correlations between health, habits, mood and work. Pure; nothing here leaves the device. */

export const METRICS = ["sleep", "exercise", "mood", "tasks", "habits", "focus"] as const;
export type MetricId = (typeof METRICS)[number];

/** One day's measures; a measure is missing when nothing says what it was that day. */
export type DayMetrics = { date: DayKey } & Partial<Record<MetricId, number>>;

export interface CorrelationSources {
  health: HealthDay[];
  diary: DiaryEntry[];
  tasks: Task[];
  habits: Habit[];
  focus: Record<DayKey, FocusDay>;
}

/** Fewest paired days before a link is described at all. */
export const MIN_DAYS = 10;

export interface Pair {
  id: string;
  x: MetricId;
  y: MetricId;
  /** Days between the `x` day and the `y` day: `sleep` logged on a day is the night before it, so the night after exercise is a day later. */
  lag: 0 | 1;
}

export const PAIRS: Pair[] = [
  { id: "sleep-mood", x: "sleep", y: "mood", lag: 0 },
  { id: "sleep-tasks", x: "sleep", y: "tasks", lag: 0 },
  { id: "sleep-focus", x: "sleep", y: "focus", lag: 0 },
  { id: "exercise-mood", x: "exercise", y: "mood", lag: 0 },
  { id: "exercise-tasks", x: "exercise", y: "tasks", lag: 0 },
  { id: "exercise-sleep", x: "exercise", y: "sleep", lag: 1 },
  { id: "habits-focus", x: "habits", y: "focus", lag: 0 },
  { id: "habits-mood", x: "habits", y: "mood", lag: 0 },
];

export function dailyMetrics(src: CorrelationSources, days: DayKey[]): DayMetrics[] {
  const health = new Map(src.health.map((d) => [d.date, d]));
  const mood = new Map(src.diary.map((e) => [e.date, e.mood]));
  const done = new Map<DayKey, number>();
  for (const t of src.tasks) if (t.completedAt) {
    const day = dayKey(new Date(t.completedAt));
    done.set(day, (done.get(day) ?? 0) + 1);
  }
  const work = new Map(Object.entries(src.focus).map(([day, f]) => [day, f.minutes]));
  // A day before anything was ever completed or tracked says nothing about work, so it is unknown rather than zero.
  const firstDone = [...done.keys()].sort()[0];
  const firstWork = [...work.keys()].sort()[0];
  const habits = src.habits.filter((h) => !h.archived);

  return days.map((date) => {
    const m: DayMetrics = { date };
    const h = health.get(date);
    if (h?.sleep !== undefined) m.sleep = h.sleep;
    if (h) m.exercise = h.workouts.reduce((sum, w) => sum + w.minutes, 0);
    if (mood.has(date)) m.mood = mood.get(date);
    if (firstDone && date >= firstDone) m.tasks = done.get(date) ?? 0;
    if (firstWork && date >= firstWork) m.focus = work.get(date) ?? 0;
    if (habits.some((x) => isScheduled(x, date))) m.habits = Math.round(completionRate(habits, [date]) * 100);
    return m;
  });
}

export interface PairPoint {
  /** Day `x` was measured; `y` comes from `date + lag`. */
  date: DayKey;
  x: number;
  y: number;
}

export interface Group {
  mean: number;
  days: DayKey[];
}

export interface Finding {
  pair: Pair;
  points: PairPoint[];
  /** `insufficient` below MIN_DAYS paired days, `flat` when one side never changes, else `result`. */
  state: "insufficient" | "flat" | "result";
  r: number | null;
  /** 95% interval for r (Fisher z); a link is only claimed when it excludes zero. */
  interval: [number, number] | null;
  strength: "none" | "weak" | "moderate" | "strong";
  confident: boolean;
  /** Least-squares line `y = slope·x + intercept` for the chart. */
  fit: { slope: number; intercept: number } | null;
  /** Days with `x` above its median (at or above it when none is above) against the rest; `threshold` is the smallest x in `high`; `any` when every `low` day has x = 0. */
  split: { threshold: number; any: boolean; high: Group; low: Group } | null;
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;

export function pearson(xs: number[], ys: number[]): number | null {
  if (xs.length < 2 || xs.length !== ys.length) return null;
  // Identical values can still leave float noise around an inexact mean.
  if (xs.every((x) => x === xs[0]) || ys.every((y) => y === ys[0])) return null;
  const mx = mean(xs);
  const my = mean(ys);
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < xs.length; i++) {
    sxy += (xs[i] - mx) * (ys[i] - my);
    sxx += (xs[i] - mx) ** 2;
    syy += (ys[i] - my) ** 2;
  }
  return sxx === 0 || syy === 0 ? null : sxy / Math.sqrt(sxx * syy);
}

/** 95% confidence interval of a correlation from n pairs, through Fisher's z. */
export function interval(r: number, n: number): [number, number] {
  const z = Math.atanh(Math.max(-0.999999, Math.min(0.999999, r)));
  const se = 1 / Math.sqrt(n - 3);
  return [Math.tanh(z - 1.96 * se), Math.tanh(z + 1.96 * se)];
}

export function strengthOf(r: number): Finding["strength"] {
  const a = Math.abs(r);
  return a < 0.2 ? "none" : a < 0.4 ? "weak" : a < 0.6 ? "moderate" : "strong";
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function splitOf(points: PairPoint[]): Finding["split"] {
  const threshold = median(points.map((p) => p.x));
  let high = points.filter((p) => p.x > threshold);
  let low = points.filter((p) => p.x <= threshold);
  if (!high.length) {
    high = points.filter((p) => p.x >= threshold);
    low = points.filter((p) => p.x < threshold);
  }
  if (!high.length || !low.length) return null;
  const group = (ps: PairPoint[]): Group => ({ mean: round(mean(ps.map((p) => p.y))), days: ps.map((p) => p.date) });
  return { threshold: Math.min(...high.map((p) => p.x)), any: low.every((p) => p.x === 0), high: group(high), low: group(low) };
}

/** The link between `pair.x` on each of `days` and `pair.y` `lag` days later, from `metrics` covering both. */
export function findingFor(pair: Pair, metrics: DayMetrics[], days: DayKey[] = metrics.map((m) => m.date)): Finding {
  const byDate = new Map(metrics.map((m) => [m.date, m]));
  const points: PairPoint[] = [];
  for (const date of days) {
    const x = byDate.get(date)?.[pair.x];
    const y = byDate.get(addDays(date, pair.lag))?.[pair.y];
    if (x !== undefined && y !== undefined) points.push({ date, x, y });
  }
  const base = { pair, points, r: null, interval: null, strength: "none" as const, confident: false, fit: null, split: null };
  if (points.length < MIN_DAYS) return { ...base, state: "insufficient" };
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const r = pearson(xs, ys);
  if (r === null) return { ...base, state: "flat" };
  const ci = interval(r, points.length);
  const mx = mean(xs);
  const my = mean(ys);
  const slope = (r * Math.sqrt(ys.reduce((s, y) => s + (y - my) ** 2, 0))) / Math.sqrt(xs.reduce((s, x) => s + (x - mx) ** 2, 0));
  return {
    ...base,
    state: "result",
    r: round(r),
    interval: [round(ci[0]), round(ci[1])],
    strength: strengthOf(r),
    confident: ci[0] > 0 || ci[1] < 0,
    fit: { slope, intercept: my - slope * mx },
    split: splitOf(points),
  };
}

const rank = (f: Finding) => (f.state === "result" ? (f.confident ? 3 : 2) + Math.abs(f.r ?? 0) : f.state === "flat" ? 1 : f.points.length / MIN_DAYS);

/**
 * Every pair over the `n` days ending yesterday, strongest trustworthy link first. Today is left out until it is over,
 * since its tasks and focus time are still growing; a lagged `y` may still fall on today (last night's sleep is final).
 */
export function correlations(src: CorrelationSources, today: DayKey, n: number): Finding[] {
  const metrics = dailyMetrics(src, lastNDays(n + 1, today));
  const days = metrics.slice(0, n).map((m) => m.date);
  return PAIRS.map((pair) => findingFor(pair, metrics, days)).sort((a, b) => rank(b) - rank(a));
}
