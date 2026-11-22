import { SaxesParser } from "saxes";
import { addDays } from "@/lib/dates";
import { MAX_WORKOUTS_PER_DAY, type DayKey, type Workout, type WorkoutKind } from "@/lib/types";

export const MAX_HEALTH_FILE = 64 * 1024 * 1024;
export const MAX_HEALTH_XML = 256 * 1024 * 1024;
export type HealthImportErrorCode = "file" | "size" | "xml" | "empty";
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
const kinds: Record<string, WorkoutKind> = {
  Running: "run", Walking: "walk", Hiking: "walk", Cycling: "ride", Swimming: "swim",
  TraditionalStrengthTraining: "strength", FunctionalStrengthTraining: "strength", Yoga: "yoga",
};

/** Export-local calendar dates, not the browser's timezone. Reject calendar rollover. */
function timestamp(value: string | undefined) {
  if (!value) return null;
  const match = /^(\d{4}-\d{2}-\d{2}) (\d{2}):(\d{2}):(\d{2}) ([+-])(\d{2})(\d{2})$/.exec(value);
  if (!match || +match[2] > 23 || +match[3] > 59 || +match[4] > 59 || +match[6] > 14 || +match[7] > 59 || (+match[6] === 14 && +match[7] !== 0)) return null;
  const day = match[1];
  const calendar = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(+calendar) || !calendar.toISOString().startsWith(day) || day < "1900-01-01") return null;
  const ms = Date.parse(`${day}T${match[2]}:${match[3]}:${match[4]}${match[5]}${match[6]}:${match[7]}`);
  return Number.isFinite(ms) ? { day, hour: +match[2], ms } : null;
}

/** Stable, source-independent identity survives re-imports and backups. */
function workoutId(key: string) {
  // Two independent 32-bit hashes keep IDs compact without retaining sensitive XML.
  let a = 2166136261, b = 5381;
  for (let i = 0; i < key.length; i++) {
    a = Math.imul(a ^ key.charCodeAt(i), 16777619);
    b = Math.imul(b, 33) ^ key.charCodeAt(i);
  }
  return `apple-health-${(a >>> 0).toString(16)}${(b >>> 0).toString(16)}`;
}

/** Streaming SAX avoids a second full-size DOM for multi-year Apple exports. */
export function createAppleHealthParser(today: DayKey) {
  const parser = new SaxesParser();
  const days = new Map<DayKey, ImportDay>();
  const weights = new Map<DayKey, number>();
  type SleepInterval = { start: NonNullable<ReturnType<typeof timestamp>>; end: NonNullable<ReturnType<typeof timestamp>> };
  const sleep: SleepInterval[] = [];
  const sources = new Set<string>();
  let depth = 0, root = false, ignored = 0, invalid = 0, records = 0;
  const get = (date: DayKey) => {
    let day = days.get(date);
    if (!day) { day = { date, workouts: [] }; days.set(date, day); }
    return day;
  };
  parser.on("error", () => { throw new HealthImportError("xml"); });
  parser.on("doctype", (dtd) => {
    // Apple includes a DTD; never resolve custom or external entities.
    if (/<!ENTITY\s/i.test(dtd)) throw new HealthImportError("xml");
  });
  parser.on("opentag", (tag) => {
    depth++;
    if (depth === 1) {
      if (tag.name !== "HealthData") throw new HealthImportError("xml");
      root = true;
    }
    if (depth !== 2 || (tag.name !== "Record" && tag.name !== "Workout")) return;
    if (++records > 2_000_000) throw new HealthImportError("size");
    const a = tag.attributes as Record<string, string>;
    const weight = tag.name === "Record" && a.type === "HKQuantityTypeIdentifierBodyMass";
    const asleep = tag.name === "Record" && a.type === "HKCategoryTypeIdentifierSleepAnalysis";
    if (!weight && !asleep && tag.name !== "Workout") { ignored++; return; }
    if (asleep && !["HKCategoryValueSleepAnalysisAsleep", "HKCategoryValueSleepAnalysisAsleepUnspecified", "HKCategoryValueSleepAnalysisAsleepCore", "HKCategoryValueSleepAnalysisAsleepDeep", "HKCategoryValueSleepAnalysisAsleepREM", "1", "3", "4", "5"].includes(a.value)) { ignored++; return; }
    const start = timestamp(a.startDate), end = timestamp(a.endDate);
    if (!start || !end || end.ms < start.ms || start.day > today || end.day > today) { invalid++; return; }
    if (weight) {
      const raw = Number(a.value);
      const kg = a.unit === "kg" ? raw : a.unit === "lb" ? raw * 0.45359237 : a.unit === "g" ? raw / 1000 : NaN;
      if (!a.value?.trim() || !Number.isFinite(kg) || kg < 20 || kg > 500) { invalid++; return; }
      if (start.ms >= (weights.get(start.day) ?? -Infinity)) {
        weights.set(start.day, start.ms);
        get(start.day).weight = Math.round(kg * 10) / 10;
      }
    } else if (asleep) {
      const duration = end.ms - start.ms;
      if (duration <= 0 || duration > 24 * 3_600_000) { invalid++; return; }
      sleep.push({ start, end });
    } else {
      const factor = a.durationUnit === "min" ? 1 : a.durationUnit === "s" ? 1 / 60 : a.durationUnit === "hr" || a.durationUnit === "h" ? 60 : NaN;
      const duration = Number(a.duration) * factor;
      if (!a.workoutActivityType?.startsWith("HKWorkoutActivityType") || !Number.isFinite(duration) || duration <= 0 || duration > 1440) { invalid++; return; }
      const kind = kinds[a.workoutActivityType.slice("HKWorkoutActivityType".length)] ?? "other";
      const id = workoutId(`${a.workoutActivityType}|${start.ms}|${end.ms}|${duration}`);
      const day = get(start.day);
      if (!day.workouts.some((w) => w.id === id)) {
        if (day.workouts.length >= MAX_WORKOUTS_PER_DAY) { invalid++; return; }
        day.workouts.push({ id, kind, minutes: Math.max(1, Math.round(duration)) });
      }
    }
    if (a.sourceName && sources.size < 100) sources.add(a.sourceName.slice(0, 200));
  });
  parser.on("closetag", () => { depth--; });
  return {
    write(chunk: string) { parser.write(chunk); },
    finish(): HealthImport {
      parser.close();
      if (!root) throw new HealthImportError("xml");
      // Union first, then bucket connected sleep sessions. Otherwise overlapping
      // aggregate/stage samples straddling 18:00 can count on two separate dates.
      sleep.sort((a, b) => a.start.ms - b.start.ms || a.end.ms - b.end.ms);
      const totals = new Map<DayKey, number>();
      const save = ({ start, end }: SleepInterval) => {
        const date = start.day === end.day && start.hour >= 18 ? addDays(end.day, 1) : end.day;
        if (date > today) { invalid++; return; }
        totals.set(date, (totals.get(date) ?? 0) + end.ms - start.ms);
      };
      let merged: SleepInterval | undefined;
      for (const interval of sleep) {
        if (!merged) merged = interval;
        else if (interval.start.ms <= merged.end.ms) {
          if (interval.end.ms > merged.end.ms) merged = { start: merged.start, end: interval.end };
        } else { save(merged); merged = interval; }
      }
      if (merged) save(merged);
      for (const [date, total] of totals) {
        if (total > 24 * 3_600_000) { invalid++; continue; }
        get(date).sleep = Math.round(total / 3_600_000 * 100) / 100;
      }
      const result = [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
      if (!result.length) throw new HealthImportError("empty");
      return { days: result, sources: [...sources].sort(), ignored, invalid };
    },
  };
}
