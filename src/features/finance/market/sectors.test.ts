import { describe, expect, it } from "vitest";
import { normalizeCnbcQuotes } from "./normalize";
import { sectorSnapshot } from "./sectors";
import type { MarketQuote } from "./types";

const quote = (id: string, changePct: number, options: Partial<MarketQuote> = {}): MarketQuote => ({
  id,
  name: id,
  assetClass: "etf",
  price: 100 + changePct,
  change: changePct,
  changePct,
  changeBasis: "previousClose",
  previousClose: 100,
  open: null,
  high: null,
  low: null,
  volume: null,
  currency: "USD",
  unit: "share",
  marketState: "closed",
  asOf: "2026-11-20T21:00:00Z",
  ageSeconds: 0,
  stale: false,
  spark: [],
  source: { provider: "cnbc", feedSymbol: id, label: "CNBC", venue: "NYSE Arca" },
  ...options,
});

describe("sectorSnapshot", () => {
  it("ranks comparable moves across date-only and timestamped quotes", () => {
    const dateOnly = normalizeCnbcQuotes({ FormattedQuoteResult: { FormattedQuote: { symbol: "XLE", code: 0, last: "103", last_time: "2026-11-20" } } }, "").get("XLE");
    expect(dateOnly?.sessionDate).toBe("2026-11-20");
    const result = sectorSnapshot({
      XLF: quote("XLF", 0),
      XLE: quote("XLE", 3, { asOf: dateOnly?.asOf, sessionDate: dateOnly?.sessionDate }),
      XLK: quote("XLK", -1),
      XLB: quote("XLB", 9, { asOf: "2026-11-20T00:59:00Z" }),
      XLC: quote("XLC", 5, { stale: true }),
      XLV: quote("XLV", 8),
      XLU: quote("XLU", 7, { previousClose: null }),
    }, new Set(["XLV"]), false);
    expect(result).toMatchObject({ session: Date.UTC(2026, 10, 20) / 1000, up: 1, down: 1, flat: 1 });
    expect(result.changes.filter((row) => row.change !== null).map(({ id, change }) => [id, change])).toEqual([["XLE", 3], ["XLF", 0], ["XLK", -1]]);
  });

  it("does not rank cached quotes when the whole request fails", () => {
    const result = sectorSnapshot({ XLC: quote("XLC", 3) }, new Set(), true);
    expect(result).toMatchObject({ session: null, up: 0, down: 0, flat: 0 });
    expect(result.changes.every((row) => row.change === null)).toBe(true);
  });
});
