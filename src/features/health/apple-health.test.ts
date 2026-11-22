import { describe, expect, it } from "vitest";
import { strToU8, zipSync } from "fflate";
import { createBackup, parseBackup } from "@/lib/backup";
import { emptyData } from "@/lib/seed";
import { MAX_WORKOUTS_PER_DAY, type HealthDay } from "@/lib/types";
import { createAppleHealthParser, HealthImportError, MAX_HEALTH_FILE } from "./apple-health";
import { readAppleHealthFile } from "./apple-health-file";
import { mergeHealthImport } from "./health-import-merge";

const TODAY = "2026-11-22";
const time = (date: string, hour: string) => `${date} ${hour}:00 +0100`;
const record = (type: string, value: string, start = time("2026-11-21", "23:00"), end = time(TODAY, "07:00"), unit = "") => `<Record type="${type}" value="${value}" startDate="${start}" endDate="${end}" unit="${unit}" sourceName="Watch &amp; iPhone"/>`;
const sleep = (value: string, start?: string, end?: string) => record("HKCategoryTypeIdentifierSleepAnalysis", value, start, end);
const weight = (value = "80", unit = "kg", date = TODAY, hour = "08:00") => record("HKQuantityTypeIdentifierBodyMass", value, time(date, hour), time(date, hour), unit);
const workout = `<Workout workoutActivityType="HKWorkoutActivityTypeRunning" duration="30" durationUnit="min" startDate="${time(TODAY, "09:00")}" endDate="${time(TODAY, "09:30")}" sourceName="Watch"><WorkoutStatistics type="ignored"/></Workout>`;
const xml = (body: string) => `<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE HealthData [<!ELEMENT HealthData ANY>]><HealthData locale="cs_CZ">${body}</HealthData>`;
function parse(body: string) {
  const parser = createAppleHealthParser(TODAY);
  const source = xml(body);
  // Exercise incremental attributes, entities, DTD and records, not only whole-document parsing.
  for (let i = 0; i < source.length; i += 19) parser.write(source.slice(i, i + 19));
  return parser.finish();
}
const options = { from: "2026-01-01", to: TODAY, replace: false };

describe("Apple Health import", () => {
  it("unions overlapping sleep sources and stages, ignores in-bed/awake, and assigns pre-midnight stages to the morning", () => {
    const result = parse(sleep("HKCategoryValueSleepAnalysisAsleep") + sleep("HKCategoryValueSleepAnalysisAsleepCore") + sleep("HKCategoryValueSleepAnalysisAsleepDeep", time("2026-11-21", "22:00"), time("2026-11-21", "23:00")) + sleep("HKCategoryValueSleepAnalysisInBed") + sleep("HKCategoryValueSleepAnalysisAwake"));
    expect(result.days).toEqual([{ date: TODAY, sleep: 9, workouts: [] }]);
    expect(result.ignored).toBe(2);
    expect(result.sources).toEqual(["Watch & iPhone"]);
  });
  it("uses actual elapsed sleep through a DST change, not clock-hour subtraction", () => {
    expect(parse(sleep("1", "2026-10-24 23:00:00 +0200", "2026-10-25 07:00:00 +0100")).days[0].sleep).toBe(9);
  });
  it("unions connected samples before assigning nap/evening dates regardless of export order", () => {
    const aggregate = sleep("1", time("2026-11-21", "17:50"), time("2026-11-21", "19:00"));
    const stage = sleep("3", time("2026-11-21", "18:10"), time("2026-11-21", "18:40"));
    const evening = sleep("1", time("2026-11-21", "22:00"), time("2026-11-21", "23:00"));
    const expected = [{ date: "2026-11-21", sleep: 1.17, workouts: [] }, { date: TODAY, sleep: 1, workouts: [] }];
    expect(parse(aggregate + stage + evening).days).toEqual(expected);
    expect(parse(evening + stage + aggregate).days).toEqual(expected);
  });
  it("converts pounds/grams, keeps the latest weight regardless of file order and skips invalid/future/unsupported records", () => {
    const result = parse(weight("176.3698", "lb", TODAY, "09:00") + weight("75000", "g", TODAY, "07:00") + weight("82", "stone") + weight("NaN") + weight("80", "kg", "2026-02-30") + weight("80", "kg", "2026-11-23") + record("HKQuantityTypeIdentifierHeartRate", "65"));
    expect(result.days[0].weight).toBe(80);
    expect(result.invalid).toBe(4);
    expect(result.ignored).toBe(1);
  });
  it("maps workouts and creates source-independent deterministic IDs", () => {
    const result = parse(workout + workout.replace('sourceName="Watch"', 'sourceName="iPhone"'));
    expect(result.days[0].workouts).toHaveLength(1);
    expect(result.days[0].workouts[0]).toMatchObject({ kind: "run", minutes: 30 });
    expect(parse(workout).days[0].workouts[0].id).toBe(result.days[0].workouts[0].id);
    expect(parse(workout.replace("Running", "Rowing").replace('duration="30" durationUnit="min"', 'duration="1800" durationUnit="s"')).days[0].workouts[0]).toMatchObject({ kind: "other", minutes: 30 });
  });
  it("rejects a wrong root, truncated XML, custom entities and empty/unsupported-only exports", () => {
    for (const source of ["<Other/>", "<HealthData><Record", '<!DOCTYPE HealthData [<!ENTITY secret SYSTEM "file:///etc/passwd">]><HealthData/>']) {
      expect(() => { const parser = createAppleHealthParser(TODAY); parser.write(source); parser.finish(); }).toThrow(HealthImportError);
    }
    expect(() => parse(record("HKQuantityTypeIdentifierStepCount", "1000"))).toThrow("empty");
  });
  it("reads Apple ZIPs including nested non-self-closing records, but never imports route XML", async () => {
    const packed = zipSync({ "apple_health_export/export.xml": strToU8(xml(weight() + workout)), "apple_health_export/workout-routes/route.xml": strToU8("<route/>") });
    const result = await readAppleHealthFile(new File([Uint8Array.from(packed).buffer], "export.zip"), TODAY);
    expect(result.days[0]).toMatchObject({ date: TODAY, weight: 80, workouts: [{ kind: "run", minutes: 30 }] });
    await expect(readAppleHealthFile(new File([xml(weight())], "export.xml"), TODAY)).resolves.toMatchObject({ days: [{ weight: 80 }] });
    const missing = zipSync({ "route.xml": strToU8("<route/>") });
    await expect(readAppleHealthFile(new File([Uint8Array.from(missing).buffer], "missing.zip"), TODAY)).rejects.toThrow("file");
    await expect(readAppleHealthFile(new File([packed.slice(0, 32)], "truncated.zip"), TODAY)).rejects.toThrow();
    await expect(readAppleHealthFile(new File(["invalid"], "data.json"), TODAY)).rejects.toThrow("file");
    await expect(readAppleHealthFile({ size: MAX_HEALTH_FILE + 1 } as File, TODAY)).rejects.toThrow("size");
  });
});

describe("health import merge", () => {
  it("preserves manual values by default, supports explicit replacement and never duplicates repeated imports", () => {
    const old: HealthDay = { date: TODAY, sleep: 7, weight: 75, workouts: [{ id: "manual", kind: "walk", minutes: 20 }], updatedAt: "2026-11-22T00:00:00Z" };
    const incoming = parse(weight() + sleep("1") + workout).days;
    const first = mergeHealthImport([old], incoming, options, "2026-11-22T10:00:00Z");
    expect(first.days[0]).toMatchObject({ sleep: 7, weight: 75 });
    expect(first.days[0].workouts).toHaveLength(2);
    expect(first.summary).toEqual({ days: 1, measurements: 0, workouts: 1, skipped: 2 });
    expect(old.workouts).toHaveLength(1);
    const repeated = mergeHealthImport(first.days, incoming, options, "new");
    expect(repeated.days[0]).toBe(first.days[0]);
    expect(repeated.summary.days).toBe(0);
    const replaced = mergeHealthImport(first.days, incoming, { ...options, replace: true }, "2026-11-22T11:00:00Z");
    expect(replaced.days[0]).toMatchObject({ sleep: 8, weight: 80 });
    expect(replaced.days[0].workouts).toHaveLength(2);
    // Imported IDs and values survive the existing backup validation, with no schema migration.
    const data = emptyData(); data.health.days = replaced.days;
    expect(parseBackup(JSON.stringify(createBackup(data))).data.health.days).toEqual(replaced.days);
  });
  it("respects the chosen dates and workout cap while preserving unrelated days", () => {
    const day: HealthDay = { date: TODAY, workouts: Array.from({ length: MAX_WORKOUTS_PER_DAY }, (_, i) => ({ id: `manual-${i}`, kind: "walk", minutes: 1 })), updatedAt: "old" };
    const incoming = parse(workout + weight("72", "kg", "2026-11-20")).days;
    const result = mergeHealthImport([day], incoming, { from: TODAY, to: TODAY, replace: true }, "new");
    expect(result.days).toEqual([day]);
    expect(result.summary).toEqual({ days: 0, measurements: 0, workouts: 0, skipped: 1 });
  });
});
