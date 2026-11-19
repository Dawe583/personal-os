import { describe, expect, it } from "vitest";
import { createCache } from "./cache";
import { normalizeId, proxyTarget, resolve } from "./instruments";
import { MarketFailure, newYorkTime, normalizeCnbcBars, normalizeCnbcQuotes, normalizeCnbcSearch, normalizeKrakenOhlc, normalizeNasdaqHistory, normalizeNasdaqQuote, parseNumber, rollingDayQuote, sanitizeCandles, visibleStart } from "./normalize";
import type { Candle } from "./types";

const NOW = "2026-11-20T00:00:00.000Z";
const cnbcBar = (tradeTime: string, mills: number, o: string, h: string, l: string, c: string, volume = 0) => ({ open: o, high: h, low: l, close: c, volume, tradeTime, tradeTimeinMills: mills });

describe("parseNumber", () => {
  it("reads provider-formatted numbers", () => {
    expect(parseNumber("7,175.83")).toBe(7175.83);
    expect(parseNumber("$351.00")).toBe(351);
    expect(parseNumber("-2.02%")).toBe(-2.02);
    expect(parseNumber("+1.79")).toBe(1.79);
    expect(parseNumber(42)).toBe(42);
  });

  it("returns null for placeholders instead of zero", () => {
    for (const v of ["UNCH", "--", "", "N/A", null, undefined, NaN, Infinity]) expect(parseNumber(v)).toBeNull();
  });
});

describe("sanitizeCandles", () => {
  it("drops impossible bars, sorts by time and keeps the last duplicate", () => {
    const out = sanitizeCandles([
      { time: 30, open: 3, high: 4, low: 2, close: 3 },
      { time: 10, open: 1, high: 2, low: 1, close: 2, volume: 5 },
      { time: 20, open: 0, high: 2, low: 1, close: 2 },
      { time: 25, open: 2, high: 1, low: 3, close: 2 },
      { time: 26, open: NaN, high: 1, low: 3, close: 2 },
      { time: 30, open: 3, high: 5, low: 2, close: 4, volume: -1 },
    ]);
    expect(out).toEqual([
      { time: 10, open: 1, high: 2, low: 1, close: 2, volume: 5 },
      { time: 30, open: 3, high: 5, low: 2, close: 4 },
    ]);
  });

  it("widens a high or low that does not bracket the open and close", () => {
    expect(sanitizeCandles([{ time: 1, open: 10, high: 9, low: 8.5, close: 8 }])).toEqual([{ time: 1, open: 10, high: 10, low: 8, close: 8 }]);
  });
});

describe("CNBC bars", () => {
  const payload = {
    barData: {
      priceBars: [
        cnbcBar("20261113000000", 1794546000000, "3876.9375", "3899.0000", "3850.0000", "3880.0400"),
        cnbcBar("20261114000000", 1794632400000, "3880.0400", "3880.0400", "3880.0400", "3880.0400"),
        cnbcBar("20261115000000", 1794718800000, "3880.0400", "3880.0400", "3880.0400", "3880.0400"),
        cnbcBar("20261116000000", 1794805200000, "3868.6000", "3890.0000", "3840.0000", "3855.3600", 1200),
      ],
    },
  };

  it("keys daily bars by trade date at UTC midnight and drops the flat weekend padding of spot markets", () => {
    const out = normalizeCnbcBars(payload, { daily: true, dropWeekends: true, keepVolume: true });
    expect(out.map((c) => new Date(c.time * 1000).toISOString())).toEqual(["2026-11-13T00:00:00.000Z", "2026-11-16T00:00:00.000Z"]);
    expect(out[0]).toEqual({ time: Date.UTC(2026, 10, 13) / 1000, open: 3876.9375, high: 3899, low: 3850, close: 3880.04, volume: 0 });
    expect(out[1].volume).toBe(1200);
  });

  it("keys intraday bars by timestamp and leaves out their volume", () => {
    const out = normalizeCnbcBars(payload, { daily: false, dropWeekends: false, keepVolume: false });
    expect(out).toHaveLength(4);
    expect(out[3]).toEqual({ time: 1794805200, open: 3868.6, high: 3890, low: 3840, close: 3855.36 });
  });

  it("turns the feed's error envelope into a typed failure", () => {
    const unknown = { status: "ERROR", statusMessage: "Error in getting bars for symbol: ZZZZ and barType: ONE_DAY Security Master not found" };
    expect(() => normalizeCnbcBars(unknown, { daily: true, dropWeekends: false, keepVolume: true })).toThrowError(expect.objectContaining({ code: "unknown_symbol" }));
    expect(() => normalizeCnbcBars("<html>", { daily: true, dropWeekends: false, keepVolume: true })).toThrowError(MarketFailure);
  });
});

describe("CNBC quotes", () => {
  const payload = {
    FormattedQuoteResult: {
      FormattedQuote: [
        { symbol: ".SPX", code: 0, name: "S&P 500 Index", last: "7,175.83", last_time: "2026-11-19T16:59:18.000-0500", type: "INDEX", subType: "Index", exchange: "INDEX", open: "7,389.26", high: "7,415.64", low: "7,173.63", change: "-147.80", change_pct: "-2.02%", currencyCode: "USD", previous_day_closing: "7,323.63", curmktstatus: "REG_MKT" },
        { symbol: ".DXY", code: 0, name: "ICE U.S. Dollar Index", last: "103.895", last_time: "2026-11-19", type: "INDEX", subType: "Index", exchange: "Exchange", open: "0.00", high: "0.00", low: "0.00", change: "UNCH", change_pct: "UNCH", currencyCode: "USD", previous_day_closing: "103.895", curmktstatus: "REG_MKT" },
        {
          symbol: "NVDA",
          code: 0,
          name: "NVIDIA Corporation",
          last: "145.98",
          last_time: "2026-11-19T16:00:00.000-0500",
          type: "STOCK",
          subType: "Common Stock",
          exchange: "NASDAQ",
          change: "-4.98",
          change_pct: "-3.30%",
          currencyCode: "USD",
          volume: "282,111,944",
          previous_day_closing: "150.96",
          curmktstatus: "POST_MKT",
          ExtendedMktQuote: { type: "POST_MKT", last: "145.97", last_time: "2026-11-19T18:47:55.914-0500", change: "-0.01", change_pct: "-0.01%" },
        },
        { symbol: "GLD", code: 0, name: "SPDR Gold Shares", last: "335.18", type: "STOCK", subType: "Exchange Traded Fund", exchange: "NYSE Arca", change: "-6.00", change_pct: "-1.76%", curmktstatus: "POST_MKT" },
        { symbol: "ZZZZQQ", code: 1 },
      ],
    },
  };
  const quotes = normalizeCnbcQuotes(payload, NOW);

  it("normalizes price, change, time and market state", () => {
    expect(quotes.get(".SPX")).toMatchObject({ price: 7175.83, change: -147.8, changePct: -2.02, previousClose: 7323.63, open: 7389.26, assetClass: "index", marketState: "open", asOf: "2026-11-19T21:59:18.000Z", volume: null });
    expect(quotes.get("NVDA")).toMatchObject({ assetClass: "stock", exchange: "NASDAQ", volume: 282111944, marketState: "post", extended: { session: "post", price: 145.97, changePct: -0.01, asOf: "2026-11-19T23:47:55.914Z" } });
  });

  it("derives an unchanged quote from the previous close and treats 0.00 day ranges as missing", () => {
    expect(quotes.get(".DXY")).toMatchObject({ price: 103.895, change: 0, changePct: 0, open: null, high: null, low: null, asOf: "2026-11-19T00:00:00.000Z" });
  });

  it("classifies ETFs and omits symbols the feed does not know", () => {
    expect(quotes.get("GLD")).toMatchObject({ assetClass: "etf", asOf: NOW });
    expect(quotes.has("ZZZZQQ")).toBe(false);
  });

  it("accepts a single quote object and rejects anything else", () => {
    const single = normalizeCnbcQuotes({ FormattedQuoteResult: { FormattedQuote: { symbol: "AAPL", code: 0, last: "351.00", type: "STOCK" } } }, NOW);
    expect(single.get("AAPL")?.price).toBe(351);
    expect(() => normalizeCnbcQuotes({ nope: true }, NOW)).toThrowError(MarketFailure);
  });
});

describe("CNBC search", () => {
  it("keeps chartable instrument types, maps feed symbols to built-in ids and flags ETF proxies", () => {
    const out = normalizeCnbcSearch([
      { TotalMatchAvailable: "5" },
      { symbolName: ".SPX", companyName: "S&P 500 Index", issueType: "INDEX", countryCode: "US", exchangeName: "INDEX" },
      { symbolName: "@SP.1", companyName: "S&P 500 Fut", issueType: "DERIVATIVE", countryCode: "US", exchangeName: "CME" },
      { symbolName: "GLD", companyName: "SPDR Gold Shares", issueType: "ETF", countryCode: "US", exchangeName: "NYSE Arca" },
      { symbolName: "BIXIW", companyName: "Warrants", issueType: "WT", countryCode: "US", exchangeName: "NASDAQ" },
      { symbolName: "NVDA", companyName: "NVIDIA Corporation", issueType: "STOCK", countryCode: "US", exchangeName: "NASDAQ" },
    ]);
    expect(out).toEqual([
      { id: "SPX", name: "S&P 500 Index", assetClass: "index", exchange: "", country: "US", provider: "cnbc" },
      { id: "GLD", name: "SPDR Gold Shares", assetClass: "etf", exchange: "NYSE Arca", country: "US", provider: "cnbc", proxyFor: "gold" },
      { id: "NVDA", name: "NVIDIA Corporation", assetClass: "stock", exchange: "NASDAQ", country: "US", provider: "cnbc" },
    ]);
  });
});

describe("Kraken", () => {
  it("normalizes OHLC rows and ignores the paging cursor", () => {
    const out = normalizeKrakenOhlc({ error: [], result: { XXBTZUSD: [[1732838400, "95637.8", "98670.1", "95385.7", "97478.7", "97171.8", "2810.05076582", 39756], ["bad"]], last: 1794441600 } });
    expect(out).toEqual([{ time: 1732838400, open: 95637.8, high: 98670.1, low: 95385.7, close: 97478.7, volume: 2810.05076582 }]);
  });

  it("maps API errors to typed failures", () => {
    expect(() => normalizeKrakenOhlc({ error: ["EQuery:Unknown asset pair"] })).toThrowError(expect.objectContaining({ code: "unknown_symbol" }));
    expect(() => normalizeKrakenOhlc({ error: ["EGeneral:Too many requests"] })).toThrowError(expect.objectContaining({ code: "rate_limited" }));
  });

  it("builds a 24-hour quote from hourly bars", () => {
    const hourly: Candle[] = Array.from({ length: 30 }, (_, i) => ({ time: 1_000_000 + i * 3600, open: 100 + i, high: 102 + i, low: 99 + i, close: 101 + i, volume: 2 }));
    const quote = rollingDayQuote(hourly)!;
    // Last bar is index 29 (close 130); the bar 24 hours earlier is index 5 (close 106).
    expect(quote).toMatchObject({ price: 130, reference: 106, change: 24, high: 131, low: 105, volume: 48 });
    expect(quote.changePct).toBeCloseTo((130 / 106 - 1) * 100, 10);
    expect(quote.spark).toHaveLength(25);
    expect(rollingDayQuote(hourly.slice(0, 10))).toBeNull();
  });
});

describe("Nasdaq fallback", () => {
  it("normalizes a quote, deriving the previous close when it is not listed", () => {
    const quote = normalizeNasdaqQuote({ data: { symbol: "AAPL", companyName: "Apple Inc. Common Stock", exchange: "NASDAQ-GS", marketStatus: "After-Hours", primaryData: { lastSalePrice: "$351.00", netChange: "+1.79", percentageChange: "+0.51%", lastTradeTimestamp: "Nov 19, 2026 6:50 PM ET", volume: "40,838,543" }, keyStats: {} } }, NOW);
    expect(quote).toMatchObject({ price: 351, change: 1.79, changePct: 0.51, volume: 40838543, marketState: "post", asOf: "2026-11-19T23:50:00.000Z" });
    expect(quote.previousClose).toBeCloseTo(349.21, 10);
    expect(() => normalizeNasdaqQuote({ data: null, status: { rCode: 400 } }, NOW)).toThrowError(expect.objectContaining({ code: "unknown_symbol" }));
  });

  it("normalizes daily rows into ascending candles", () => {
    const out = normalizeNasdaqHistory({ data: { tradesTable: { rows: [{ date: "11/18/2026", close: "$352.45", volume: "34,209,930", open: "$351.94", high: "$356.42", low: "$351.4706" }, { date: "11/17/2026", close: "27,116.26", volume: "--", open: "27,177.41", high: "27,236.12", low: "26,848.92" }] } } });
    expect(out).toEqual([
      { time: Date.UTC(2026, 10, 17) / 1000, open: 27177.41, high: 27236.12, low: 26848.92, close: 27116.26 },
      { time: Date.UTC(2026, 10, 18) / 1000, open: 351.94, high: 356.42, low: 351.4706, close: 352.45, volume: 34209930 },
    ]);
  });

  it("reads New York wall-clock time in winter and summer", () => {
    expect(new Date(newYorkTime("Nov 19, 2026 4:00 PM")).toISOString()).toBe("2026-11-19T21:00:00.000Z");
    expect(new Date(newYorkTime("Jul 1, 2026 4:00 PM")).toISOString()).toBe("2026-07-01T20:00:00.000Z");
  });
});

describe("visible range", () => {
  const at = (iso: string): Candle => ({ time: Date.parse(iso) / 1000, open: 1, high: 1, low: 1, close: 1 });

  it("starts 1D at the latest New York session for markets with a session", () => {
    const candles = [at("2026-11-18T20:55:00Z"), at("2026-11-19T00:55:00Z"), at("2026-11-19T09:00:00Z"), at("2026-11-19T21:00:00Z")];
    // 00:55 UTC is still 18 November in New York; 09:00 UTC is the first bar of 19 November.
    expect(visibleStart(candles, "1D", true)).toBe(candles[2].time);
    expect(visibleStart(candles, "1D", false)).toBe(candles[1].time);
  });

  it("uses a trailing window for longer ranges and everything for ALL", () => {
    const daily = Array.from({ length: 400 }, (_, i) => ({ time: i * 86_400 + 86_400, open: 1, high: 1, low: 1, close: 1 }));
    expect(visibleStart(daily, "1M", false)).toBe(daily[399].time - 30 * 86_400);
    expect(visibleStart(daily, "ALL", false)).toBe(daily[0].time);
    expect(visibleStart([], "1M", false)).toBe(0);
  });
});

describe("instruments", () => {
  it("validates ids so only a safe alphabet reaches a provider URL", () => {
    expect(normalizeId(" aapl ")).toBe("AAPL");
    expect(normalizeId("BRK.B")).toBe("BRK.B");
    for (const bad of ["", "http://x", "A/B", "A B", "../etc", "A".repeat(16), "A?x=1"]) expect(normalizeId(bad)).toBeNull();
  });

  it("routes spot metals, the dollar index and crypto to direct feeds, never to ETFs", () => {
    expect(resolve("XAUUSD")).toMatchObject({ provider: "cnbc", feedSymbol: "XAU=" });
    expect(resolve("XAGUSD")).toMatchObject({ provider: "cnbc", feedSymbol: "XAG=" });
    expect(resolve("DXY")).toMatchObject({ provider: "cnbc", feedSymbol: ".DXY", venue: "ICE" });
    expect(resolve("BTCUSD")).toMatchObject({ provider: "kraken", feedSymbol: "XBTUSD" });
    expect(resolve("TSM")).toMatchObject({ provider: "cnbc", feedSymbol: "TSM", known: null });
  });

  it("knows which ETFs are stand-ins for a benchmark", () => {
    expect([proxyTarget("GLD"), proxyTarget("slv"), proxyTarget("UUP"), proxyTarget("AAPL")]).toEqual(["gold", "silver", "dollar", undefined]);
  });
});

describe("cache", () => {
  it("serves fresh hits, shares concurrent loads and falls back to a stale value when a refresh fails", async () => {
    let now = 0;
    let calls = 0;
    const cache = createCache(() => now);
    const ok = async () => ++calls;
    const [a, b] = await Promise.all([cache.load("k", 1000, 5000, ok), cache.load("k", 1000, 5000, ok)]);
    expect([a.value, b.value, calls]).toEqual([1, 1, 1]);
    now = 500;
    expect(await cache.load("k", 1000, 5000, ok)).toEqual({ value: 1, stale: false, ageSeconds: 1 });
    now = 3000;
    const failing = () => Promise.reject(new Error("down"));
    expect(await cache.load("k", 1000, 5000, failing)).toEqual({ value: 1, stale: true, ageSeconds: 3 });
    now = 7000;
    await expect(cache.load("k", 1000, 5000, failing)).rejects.toThrow("down");
  });
});
