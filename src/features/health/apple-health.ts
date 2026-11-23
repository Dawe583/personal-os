import { SaxesParser } from "saxes";
import type { DayKey, WorkoutKind } from "@/lib/types";
import {
  assignSleep, dayCollector, HealthImportError, MAX_HEALTH_RECORDS,
  pushWorkout, stableWorkoutId,
  type SleepInterval,
} from "./import";

export { HealthImportError, MAX_HEALTH_FILE, MAX_HEALTH_XML } from "./import";
export type { HealthImportErrorCode, HealthImport, ImportDay, ImportOptions, ImportSummary } from "./import";

const kinds: Record<string, WorkoutKind> = {
  Running: "run", Walking: "walk", Hiking: "walk", Cycling: "ride", Swimming: "swim",
  TraditionalStrengthTraining: "strength", FunctionalStrengthTraining: "strength", Yoga: "yoga",
};

/** Apple writes `YYYY-MM-DD HH:MM:SS ±HHMM`; the zone offsets are applied, not the browser's. */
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

/** Streaming SAX avoids a second full-size DOM for multi-year Apple exports. */
export function createAppleHealthParser(today: DayKey) {
  const parser = new SaxesParser();
  const { get, sorted } = dayCollector();
  const weights = new Map<DayKey, number>();
  const sleep: SleepInterval[] = [];
  const sources = new Set<string>();
  let depth = 0, root = false, ignored = 0, invalid = 0, records = 0;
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
    if (++records > MAX_HEALTH_RECORDS) throw new HealthImportError("size");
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
      const id = stableWorkoutId("apple-health", `${a.workoutActivityType}|${start.ms}|${end.ms}|${duration}`);
      if (pushWorkout(get(start.day), { id, kind, minutes: Math.max(1, Math.round(duration)) }) === "full") { invalid++; return; }
    }
    if (a.sourceName && sources.size < 100) sources.add(a.sourceName.slice(0, 200));
  });
  parser.on("closetag", () => { depth--; });
  return {
    write(chunk: string) { parser.write(chunk); },
    finish() {
      parser.close();
      if (!root) throw new HealthImportError("xml");
      assignSleep(sleep, today, get, () => invalid++);
      const result = sorted();
      if (!result.length) throw new HealthImportError("empty");
      return { days: result, sources: [...sources].sort(), ignored, invalid };
    },
  };
}
