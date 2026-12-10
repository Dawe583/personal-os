import { describe, expect, it } from "vitest";
import { readHuaweiHealthFile } from "./huawei-health";
import { mergeHealthImport } from "./health-import-merge";

const synthetic = {
  startTime: Date.parse("2026-11-21T23:10:00Z"),
  totalTime: 30 * 60_000,
  timeZone: "+0100",
  sportType: 4,
  attribute: "synthetic-route-and-heart-rate-not-imported",
};
const file = (data: unknown) => new File([JSON.stringify(data)], "motion path detail data.json");
const read = (data: unknown) => readHuaweiHealthFile(file(data), "2026-11-22");

describe("Huawei Health motion-path JSON", () => {
  it("uses the recorded offset, keeps only workout summaries, and deduplicates repeated records", async () => {
    const data = await read([synthetic, { ...synthetic, attribute: "different payload" },
      { ...synthetic, startTime: synthetic.startTime + 60_000, sportType: 3 }]);
    expect(data.sources).toEqual(["Huawei Health"]);
    expect(data.ignored).toBe(1);
    expect(data.invalid).toBe(0);
    expect(data.days).toHaveLength(1);
    const [day] = data.days;
    expect(day.date).toBe("2026-11-22");
    expect(day.workouts.map(({ kind, minutes }) => [kind, minutes])).toEqual([["run", 30], ["ride", 30]]);
    expect(JSON.stringify(data)).not.toContain("synthetic-route");
    const options = { from: day.date, to: day.date, replace: false };
    const merged = mergeHealthImport([], data.days, options, "");
    expect(mergeHealthImport(merged.days, (await read([synthetic])).days, options, "").summary.workouts).toBe(0);
  });

  it("applies the sign to a fractional offset, never the device timezone", async () => {
    const data = await read([{ ...synthetic, timeZone: "-0030", startTime: Date.parse("2026-11-22T00:15:00Z") }]);
    expect(data.days[0].date).toBe("2026-11-21");
  });

  it("rejects archives, unsupported shapes, malformed JSON and exports over the JSON cap", async () => {
    await expect(readHuaweiHealthFile(new File(["[]"], "export.zip"), "2026-11-22")).rejects.toMatchObject({ code: "file" });
    await expect(read({ motionPathData: [synthetic] })).rejects.toMatchObject({ code: "format" });
    await expect(read([{ samplePoints: [] }])).rejects.toMatchObject({ code: "format" });
    await expect(readHuaweiHealthFile(new File(["[{unquoted:1}]"], "bad.json"), "2026-11-22")).rejects.toMatchObject({ code: "format" });
    await expect(readHuaweiHealthFile({ name: "large.json", size: 16 * 1024 * 1024 + 1 } as File, "2026-11-22")).rejects.toMatchObject({ code: "size" });
  });

  it("counts out-of-range records and maps unknown sport codes to other without guessing", async () => {
    const data = await read([
      { ...synthetic, startTime: Date.parse("2026-11-23T12:00:00Z") },
      { ...synthetic, startTime: synthetic.startTime / 1000 },
      { ...synthetic, totalTime: -1 },
      { ...synthetic, timeZone: "+1260" },
      { ...synthetic, sportType: 9999 },
    ]);
    expect(data.invalid).toBe(4);
    expect(data.days[0].workouts[0].kind).toBe("other");
    await expect(read([{ ...synthetic, totalTime: 0 }])).rejects.toMatchObject({ code: "empty" });
  });
});
