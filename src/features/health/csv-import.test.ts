import { describe, expect, it } from "vitest";
import { MAX_WORKOUTS_PER_DAY, type ColumnMap } from "@/lib/types";
import { createBackup, parseBackup } from "@/lib/backup";
import { emptyData } from "@/lib/seed";
import { createRowReader, headerSignature, readCsvHealthFile, workoutKind } from "./csv-import";
import { mergeHealthImport } from "./health-import-merge";

const TODAY = "2026-11-22";
const HEADERS = ["Date", "Slept from", "Slept to", "Activity", "Minutes", "Weight (kg)"];
const MAP: ColumnMap = { date: 0, sleepStart: 1, sleepEnd: 2, workout: 3, minutes: 4, weight: 5 };
const file = (rows: string[], name = "watch.csv", delimiter = ",") =>
  new File([HEADERS.join(delimiter) + "\n" + rows.join("\n")], name);
const dayRows = [
  "2026-11-21,2026-11-20 23:10,2026-11-21 07:05,walk,42,80.2",
  "2026-11-22,2026-11-21 23:30,2026-11-22 06:50,Run,30,79.5",
  "2026-11-22,,,Cycling,55,",
];
const parse = async (rows = dayRows, mapping: ColumnMap | undefined = MAP, extra: Parameters<typeof readCsvHealthFile>[2] = {}) => {
  const outcome = await readCsvHealthFile(file(rows), TODAY, { mapping, ...extra });
  if ("needsMapping" in outcome) throw new Error("unexpected needsMapping");
  return outcome.result;
};

describe("watch/band CSV import", () => {
  it("imports sleep, weight and workouts into shared ImportDay rows", async () => {
    const result = await parse();
    expect(result.days).toEqual([
      { date: "2026-11-21", sleep: 7.92, weight: 80.2, workouts: [{ id: expect.any(String), kind: "walk", minutes: 42 }] },
      { date: "2026-11-22", sleep: 7.33, weight: 79.5, workouts: expect.arrayContaining([
        { id: expect.any(String), kind: "run", minutes: 30 },
        { id: expect.any(String), kind: "ride", minutes: 55 },
      ]) },
    ]);
    expect(result.days[1].workouts).toHaveLength(2);
  });
  it("buckets sleep by the morning it ends and unions overlapping intervals", async () => {
    const result = await parse([
      "2026-11-21,2026-11-20 23:00,2026-11-21 03:00,,,",
      "2026-11-21,2026-11-21 02:30,2026-11-21 07:00,,,",
      "2026-11-21,2026-11-21 13:00,2026-11-21 14:00,,,",
    ]);
    expect(result.days).toEqual([{ date: "2026-11-21", sleep: 9, workouts: [] }]);
  });
  it("rejects future days and invalid cells without failing the import", async () => {
    const result = await parse([
      "2026-11-23,2026-11-22 23:00,2026-11-23 07:00,run,30,80",
      "not-a-date,,,,,",
      "2026-11-21,,,run,xx,",
      "2026-11-21,,,run,0,",
      "2026-11-21,,,run,3000,",
      "2026-11-21,,,,,900",
      "2026-11-21,,,,,",
      "2026-11-21,,,run,30,",
    ]);
    expect(result.days).toEqual([{ date: "2026-11-21", workouts: [{ id: expect.any(String), kind: "run", minutes: 30 }] }]);
    expect(result.invalid).toBe(6);
    expect(result.ignored).toBe(1);
  });
  it("maps free-text workout kinds in Czech and English, unknown to other", () => {
    expect(workoutKind("Běh")).toBe("run");
    expect(workoutKind("Túra")).toBe("walk");
    expect(workoutKind("Jízda na kole")).toBe("ride");
    expect(workoutKind("Swimming")).toBe("swim");
    expect(workoutKind("Silový trénink")).toBe("strength");
    expect(workoutKind("Jóga")).toBe("yoga");
    expect(workoutKind("Road Biking")).toBe("ride");
    expect(workoutKind("Mountain Biking")).toBe("ride");
    expect(workoutKind("Ride")).toBe("ride");
    expect(workoutKind("Veslování")).toBe("other");
  });
  it("keeps two identical sessions in one file and still dedupes the re-import", async () => {
    const rows = ["2026-11-21,,,walk,42,", "2026-11-21,,,walk,42,"];
    const first = await parse(rows);
    expect(first.days[0].workouts).toHaveLength(2);
    expect(first.days[0].workouts[0].id).not.toBe(first.days[0].workouts[1].id);
    const again = await parse(rows);
    const merged = mergeHealthImport(
      first.days.map((d) => ({ ...d, updatedAt: "2026-11-22T00:00:00.000Z" })),
      again.days, { from: "2026-01-01", to: TODAY, replace: true }, "");
    expect(merged.summary.workouts).toBe(0);
  });
  it("keeps timed same-duration sessions across files, day-only rows still dedupe", async () => {
    const morning = await parse(["2026-11-21 07:00,,,run,30,"]);
    const evening = await parse(["2026-11-21 17:00,,,run,30,"]);
    const stamped = (days: typeof morning.days) => days.map((d) => ({ ...d, updatedAt: "2026-11-22T00:00:00.000Z" }));
    const merged = mergeHealthImport(stamped(morning.days), evening.days, { from: "2026-01-01", to: TODAY, replace: true }, "");
    expect(merged.summary.workouts).toBe(1);
    const once = await parse(["2026-11-21,,,run,30,"]);
    const twice = await parse(["2026-11-21,,,run,30,"]);
    const remerged = mergeHealthImport(stamped(once.days), twice.days, { from: "2026-01-01", to: TODAY, replace: true }, "");
    expect(remerged.summary.workouts).toBe(0);
  });
  it("accepts watch durations like 0:42:30 and 42:30 as minutes", async () => {
    const result = await parse(["2026-11-21,,,run,0:42:30,", "2026-11-21,,,walk,10:30,"]);
    expect(result.days[0].workouts).toEqual([
      { id: expect.any(String), kind: "run", minutes: 43 },
      { id: expect.any(String), kind: "walk", minutes: 11 },
    ]);
  });
  it("creates deterministic IDs so a re-import dedupes workouts", async () => {
    const first = await parse();
    const again = await parse();
    const merged = mergeHealthImport(
      first.days.map((d) => ({ ...d, updatedAt: "2026-11-22T00:00:00.000Z" })),
      again.days, { from: "2026-01-01", to: TODAY, replace: true }, "");
    expect(merged.summary.workouts).toBe(0);
    expect(merged.summary.skipped).toBeGreaterThan(0);
  });
  it("caps workouts per day", async () => {
    const rows = Array.from({ length: MAX_WORKOUTS_PER_DAY + 1 }, (_, i) => `2026-11-21,,,run${i},${i + 1},`);
    const result = await parse(rows);
    expect(result.days[0].workouts).toHaveLength(MAX_WORKOUTS_PER_DAY);
  });
  it("streams semicolon and quoted files with quoted newlines", async () => {
    const reader = createRowReader(";");
    expect(reader.push('"a\nb";c\nx;y', false)).toEqual([["a\nb", "c"]]);
    expect(reader.push("", true)).toEqual([["x", "y"]]);
    const semicolon = new File([HEADERS.map((h) => h.replace(/[,.]/g, "")).join(";") + "\n" + dayRows.join("\n").replace(/,/g, ";")], "watch.csv");
    const outcome = await readCsvHealthFile(semicolon, TODAY, { mapping: MAP });
    if ("needsMapping" in outcome) throw new Error("unexpected needsMapping");
    expect(outcome.result.days).toHaveLength(2);
  });
  it("asks for a column mapping by signature, then parses with it and reuses a saved one", async () => {
    const csv = file(["2026-11-21,,,,,79"]);
    const outcome = await readCsvHealthFile(csv, TODAY, {});
    if (!("needsMapping" in outcome)) throw new Error("expected needsMapping");
    expect(outcome.needsMapping.headers).toEqual(HEADERS);
    expect(outcome.needsMapping.sample).toEqual([["2026-11-21", "", "", "", "", "79"]]);
    const signature = outcome.needsMapping.signature;
    expect(signature).toBe(headerSignature(HEADERS, ","));
    const mapped = await readCsvHealthFile(csv, TODAY, { saved: { [signature]: { date: 0, weight: 5 } } });
    if ("needsMapping" in mapped) throw new Error("unexpected needsMapping");
    expect(mapped.result.days).toEqual([{ date: "2026-11-21", weight: 79, workouts: [] }]);
  });
  it("fails loudly on wrong file kinds, bad mappings and empty results", async () => {
    await expect(readCsvHealthFile(new File(["x"], "watch.json"), TODAY, {})).rejects.toMatchObject({ code: "file" });
    await expect(readCsvHealthFile(new File([""], "watch.csv"), TODAY, {})).rejects.toMatchObject({ code: "format" });
    await expect(readCsvHealthFile(file(dayRows), TODAY, { mapping: { workout: 3 } })).rejects.toMatchObject({ code: "mapping" });
    await expect(readCsvHealthFile(file(["2026-11-21,,,,,"]), TODAY, { mapping: { date: 0 } })).rejects.toMatchObject({ code: "mapping" });
    await expect(readCsvHealthFile(file(dayRows), TODAY, { mapping: { date: 0, workout: 3 } })).rejects.toMatchObject({ code: "mapping" });
    await expect(readCsvHealthFile(file(dayRows), TODAY, { mapping: { date: 0, sleepEnd: 2, weight: 5 } })).rejects.toMatchObject({ code: "mapping" });
    await expect(readCsvHealthFile(file(["not-a-date,,,,,"]), TODAY, { mapping: MAP })).rejects.toMatchObject({ code: "empty" });
  });
  it("survives a backup roundtrip as imported health days", async () => {
    const result = await parse();
    const data = emptyData();
    data.health.days = result.days.map((d) => ({ ...d, updatedAt: "2026-11-22T00:00:00.000Z" }));
    expect(parseBackup(JSON.stringify(createBackup(data))).data.health.days).toEqual(data.health.days);
  });
  it("keeps saved column mappings in a backup roundtrip", async () => {
    const data = emptyData();
    data.settings.healthImportMaps = { ";date|weight": { date: 0, weight: 5 } };
    expect(parseBackup(JSON.stringify(createBackup(data))).data.settings.healthImportMaps).toEqual(data.settings.healthImportMaps);
  });
});
