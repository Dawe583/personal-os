import type { WorkoutKind } from "@/lib/types";
import { dayCollector, HealthImportError, MAX_HEALTH_RECORDS, pushWorkout, stableWorkoutId, type HealthImport } from "./import";

// JSON is parsed as one bounded value inside the worker, unlike the streaming XML/CSV adapters.
export const MAX_HUAWEI_HEALTH_FILE = 16 * 1024 * 1024;
const MIN_START = Date.UTC(2000, 0, 1);
const MINUTE = 60_000;
const SPORT = new Map<number, WorkoutKind>([
  [3, "ride"], [103, "ride"], [4, "run"], [101, "run"], [118, "run"],
  [5, "walk"], [102, "swim"], [104, "swim"], [262, "swim"],
]);

function offsetMinutes(value: unknown): number | null {
  const match = typeof value === "string" && /^([+-])(\d{2})(\d{2})$/.exec(value);
  if (!match) return null;
  const hours = +match[2], minutes = +match[3];
  if (minutes > 59 || hours * 60 + minutes > 14 * 60) return null;
  return (match[1] === "-" ? -1 : 1) * (hours * 60 + minutes);
}

/**
 * Reads only flat workout records from a valid motion path detail JSON chunk.
 * Huawei documents the export in es-es15919588; the public Hitrava HiJson
 * parser describes this record shape, signed offsets and millisecond units.
 * GPS tracks, raw IDs, health metrics and legacy archive shapes stay out.
 */
export async function readHuaweiHealthFile(file: File, today: string): Promise<HealthImport> {
  if (!/\.json$/i.test(file.name)) throw new HealthImportError("file");
  if (file.size > MAX_HUAWEI_HEALTH_FILE) throw new HealthImportError("size");
  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer()));
  } catch {
    throw new HealthImportError("format");
  }
  if (!Array.isArray(raw)) throw new HealthImportError("format");
  if (raw.length > MAX_HEALTH_RECORDS) throw new HealthImportError("size");

  const { get, sorted } = dayCollector();
  let ignored = 0, invalid = 0, recognized = raw.length === 0;
  const endOfToday = Date.parse(`${today}T23:59:59.999Z`);
  for (const candidate of raw) {
    if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)
      || !["startTime", "totalTime", "timeZone", "sportType"].every((key) => Object.hasOwn(candidate, key))) {
      invalid++;
      continue;
    }
    recognized = true;
    const { startTime, totalTime, timeZone, sportType } = candidate as Record<string, unknown>;
    const offset = offsetMinutes(timeZone);
    if (typeof startTime !== "number" || !Number.isSafeInteger(startTime) || startTime < MIN_START
      || typeof totalTime !== "number" || !Number.isSafeInteger(totalTime) || totalTime <= 0 || totalTime > 1440 * MINUTE
      || typeof sportType !== "number" || !Number.isSafeInteger(sportType) || sportType < 0 || offset === null) {
      invalid++;
      continue;
    }
    const localStart = startTime + offset * MINUTE;
    if (localStart > endOfToday) { invalid++; continue; }
    const day = new Date(localStart).toISOString().slice(0, 10);
    // Repeated rows can vary in GPS detail. Identity uses only the workout summary.
    const outcome = pushWorkout(get(day), {
      id: stableWorkoutId("huawei-health", `${startTime}|${sportType}|${totalTime}`),
      kind: SPORT.get(sportType) ?? "other",
      minutes: Math.max(1, Math.round(totalTime / MINUTE)),
    });
    if (outcome === "duplicate") ignored++;
    if (outcome === "full") invalid++;
  }
  if (!recognized) throw new HealthImportError("format");
  const days = sorted();
  if (!days.length) throw new HealthImportError("empty");
  return { days, sources: ["Huawei Health"], ignored, invalid };
}
