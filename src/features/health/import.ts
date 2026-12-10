import { addDays } from "@/lib/dates";
import { MAX_WORKOUTS_PER_DAY, type DayKey, type Workout } from "@/lib/types";

export const MAX_HEALTH_FILE = 64 * 1024 * 1024;
export const MAX_HEALTH_XML = 256 * 1024 * 1024;
export const MAX_HEALTH_RECORDS = 2_000_000;
export type HealthImportSource = "apple" | "csv" | "huawei";
export type HealthImportErrorCode = "file" | "size" | "xml" | "empty" | "format" | "mapping";
export class HealthImportError extends Error {
  constructor(readonly code: HealthImportErrorCode) { super(code); }
}
export interface ImportDay { date: DayKey; sleep?: number; weight?: number; workouts: Workout[] }
export interface HealthImport {
  days: ImportDay[];
  sources: string[];
  ignored: number;
  invalid: number;
}
export interface ImportOptions { from: DayKey; to: DayKey; replace: boolean }
export interface ImportSummary { days: number; measurements: number; workouts: number; skipped: number }

/** An export-local wall-clock instant: `day` is its calendar date, `ms` a timezone-free ordering/duration value. */
export interface ExportInstant { day: DayKey; hour: number; ms: number }

/** Stable, source-independent identity survives re-imports and backups. */
export function stableWorkoutId(source: string, key: string) {
  // Two independent 32-bit hashes keep IDs compact without retaining sensitive export text.
  let a = 2166136261, b = 5381;
  for (let i = 0; i < key.length; i++) {
    a = Math.imul(a ^ key.charCodeAt(i), 16777619);
    b = Math.imul(b, 33) ^ key.charCodeAt(i);
  }
  return `${source}-${(a >>> 0).toString(16)}${(b >>> 0).toString(16)}`;
}

/** `YYYY-MM-DD` or European `D.M.YYYY`, strict. Returns the day or null on calendar rollover. */
export function parseExportDay(value: string | undefined): DayKey | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  const european = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(value.trim());
  if (!match && !european) return null;
  const day = match ? match[0] : `${european![3]}-${european![2].padStart(2, "0")}-${european![1].padStart(2, "0")}`;
  const calendar = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(+calendar) || !calendar.toISOString().startsWith(day) || day < "1900-01-01") return null;
  return day;
}

/**
 * A wall-clock datetime without a zone, as watch CSV exports write it:
 * `YYYY-MM-DD HH:MM[:SS]`, `YYYY-MM-DDTHH:MM[:SS]` or `D.M.YYYY H:MM[:SS]`.
 * Returns null on anything else — the adapter never guesses.
 */
export function parseExportInstant(value: string | undefined): ExportInstant | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(value.trim())
    ?? /^(\d{1,2})\.(\d{1,2})\.(\d{4}) (\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(value.trim());
  if (!match) return null;
  let day: string, hour: number, minute: number, second: number;
  if (match[0].includes("-") && value.trim().startsWith(match[1])) {
    day = `${match[1]}-${match[2]}-${match[3]}`; hour = +match[4]; minute = +match[5]; second = +(match[6] ?? 0);
  } else {
    day = `${match[3]}-${match[2].padStart(2, "0")}-${match[1].padStart(2, "0")}`; hour = +match[4]; minute = +match[5]; second = +(match[6] ?? 0);
  }
  if (hour > 23 || minute > 59 || second > 59 || !parseExportDay(day)) return null;
  const ms = Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10), hour, minute, second);
  return Number.isFinite(ms) ? { day, hour, ms } : null;
}

export interface SleepInterval { start: ExportInstant; end: ExportInstant }

/**
 * Union overlapping sleep intervals first, then bucket each connected session:
 * a session ending on the same date it started is a daytime nap/evening rest;
 * everything else counts toward the morning it ends, like the Apple import.
 */
export function assignSleep(sleep: SleepInterval[], today: DayKey, get: (date: DayKey) => ImportDay, onInvalid: () => void) {
  const sorted = [...sleep].sort((a, b) => a.start.ms - b.start.ms || a.end.ms - b.end.ms);
  const totals = new Map<DayKey, number>();
  const save = ({ start, end }: SleepInterval) => {
    const date = start.day === end.day && start.hour >= 18 ? addDays(end.day, 1) : end.day;
    if (date > today) { onInvalid(); return; }
    totals.set(date, (totals.get(date) ?? 0) + end.ms - start.ms);
  };
  let merged: SleepInterval | undefined;
  for (const interval of sorted) {
    if (!merged) merged = interval;
    else if (interval.start.ms <= merged.end.ms) {
      if (interval.end.ms > merged.end.ms) merged = { start: merged.start, end: interval.end };
    } else { save(merged); merged = interval; }
  }
  if (merged) save(merged);
  for (const [date, total] of totals) {
    if (total > 24 * 3_600_000) { onInvalid(); continue; }
    get(date).sleep = Math.round(total / 3_600_000 * 100) / 100;
  }
}

/** One row-bucketed day map shared by the adapters. */
export function dayCollector() {
  const days = new Map<DayKey, ImportDay>();
  const get = (date: DayKey) => {
    let day = days.get(date);
    if (!day) { day = { date, workouts: [] }; days.set(date, day); }
    return day;
  };
  const sorted = () => [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
  return { days, get, sorted };
}

/** Adds a workout to a day when it is not a duplicate and the per-day cap holds. */
export function pushWorkout(day: ImportDay, workout: Workout): "added" | "duplicate" | "full" {
  if (day.workouts.some((w) => w.id === workout.id)) return "duplicate";
  if (day.workouts.length >= MAX_WORKOUTS_PER_DAY) return "full";
  day.workouts.push(workout);
  return "added";
}
