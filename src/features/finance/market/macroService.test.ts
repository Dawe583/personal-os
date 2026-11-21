import { describe, expect, it, vi } from "vitest";
import { createCache } from "./cache";
import { macroChange } from "./macroSeries";
import { getMacro, parseBls, parseEcb, parseNyFed, parseTreasury } from "./macroService";

const treasury = (...rows: string[]) => [
  '"Series Description","Yield at 2 years","Yield at 10 years","Yield at 30 years"',
  '"Time Period","RIFLGFCY02_N.B","RIFLGFCY10_N.B","RIFLGFCY30_N.B"',
  ...rows,
].join("\r\n");
const rateText = "KEY,CURRENCY,TIME_PERIOD,OBS_VALUE\r\nEXR.D.CZK.EUR.SP00.A,CZK,2026-11-19,24.600\r\nEXR.D.CZK.EUR.SP00.A,CZK,2026-11-18,24.500";
const observation = (date: string, value: number) => ({ date, value });

describe("macro feeds", () => {
  it("calculates the Treasury spread only from valid same-day yields", () => {
    expect(parseTreasury(treasury("2026-11-18,4.76,5.04,ND", "2026-11-19,,4.98,ND"))).toEqual({
      us2y: [observation("2026-11-18", 4.76)],
      us10y: [observation("2026-11-18", 5.04), observation("2026-11-19", 4.98)],
      curve: [observation("2026-11-18", 28)],
    });
    expect(parseTreasury(treasury("2026-11-19,5,4.98")).curve?.[0].value).toBe(-2);
  });

  it("accepts only configured ECB currency rows with valid data", () => {
    expect(parseEcb(rateText + "\r\nEXR,JPY,2026-11-19,NaN\r\nEXR,EUR,2026-11-19,1")).toEqual({
      eurczk: [observation("2026-11-19", 24.6), observation("2026-11-18", 24.5)],
    });
    expect(parseEcb("<html>")).toEqual({});
  });

  it("validates New York Fed rates against the requested series", () => {
    const data = { refRates: [
      { type: "EFFR", effectiveDate: "2026-11-19", percentRate: 3.88 },
      { type: "SOFR", effectiveDate: "2026-11-19", percentRate: 3.91 },
      { type: "EFFR", effectiveDate: "wrong", percentRate: 0 },
    ] };
    expect(parseNyFed(data, "effr")).toEqual({ effr: [observation("2026-11-19", 3.88)] });
  });

  it("compares CPI against the exact year-ago month and ignores annual averages", () => {
    const data = { status: "REQUEST_SUCCEEDED", Results: { series: [{ seriesID: "CUUR0000SA0", data: [
      { year: "2026", period: "M01", value: "315" },
      { year: "2026", period: "M02", value: "312" },
      { year: "2025", period: "M01", value: "300" },
      { year: "2026", period: "M13", value: "316" },
      { year: "2025", period: "M13", value: "310" },
    ] }] } };
    expect(parseBls(data, "inflation")).toEqual({ inflation: [observation("2026-01", 5)] });
    expect(parseBls({ ...data, status: "REQUEST_NOT_PROCESSED" }, "inflation")).toEqual({});
  });

  it("distinguishes percentage moves, rate deltas and spread deltas", () => {
    expect(macroChange("eurusd", 1.1, 1)).toBeCloseTo(10);
    expect(macroChange("us10y", 4.99, 5.04)).toBe(-5);
    expect(macroChange("curve", -12, -30)).toBe(18);
    expect(macroChange("eurusd", 1.1, 0)).toBeNull();
  });

  it("keeps partial results, sorts observations, and marks fallback data stale", async () => {
    let now = Date.parse("2026-11-20");
    let offline = false;
    const fetch = vi.fn(async (url: string) => {
      if (offline) throw new Error("offline");
      if (url.includes("data-api.ecb")) return new Response(rateText);
      if (url.includes("federalreserve.gov")) return new Response(treasury("2026-11-19,5,5.04"));
      return new Response(null, { status: 503 });
    });
    const deps = { fetch: fetch as typeof globalThis.fetch, now: () => now, cache: createCache(() => now) };
    const first = await getMacro(deps);
    expect(first.readings.eurczk).toMatchObject({
      latest: observation("2026-11-19", 24.6), previous: observation("2026-11-18", 24.5), stale: false,
    });
    expect(first.readings.curve).toMatchObject({ latest: observation("2026-11-19", 4), stale: false });
    expect(first.readings.inflation).toBeUndefined();
    now += 3_600_000;
    offline = true;
    const fallback = await getMacro(deps);
    expect(fallback.readings.eurczk?.stale).toBe(true);
    expect(fallback.readings.curve?.stale).toBe(true);
    deps.cache.clear();
    await expect(getMacro(deps)).rejects.toMatchObject({ code: "upstream" });
  });
});
