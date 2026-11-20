import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as history } from "@/app/api/market/history/route";
import { GET as quotes } from "@/app/api/market/quotes/route";
import { GET as search } from "@/app/api/market/search/route";
import { clearMarketCache } from "./service";
import type { HistoryResponse, QuotesResponse, SearchResponse } from "./types";

// The handlers wait for `connection()`, which only exists inside a Next.js request.
vi.mock("next/server", () => ({ connection: async () => undefined }));

const NOW = Date.parse("2026-11-20T00:00:00Z");
const get = (path: string) => new Request(`http://localhost${path}`);
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** Hourly Kraken rows ending at NOW, rising one dollar per hour. */
const krakenRows = (count: number, stepSeconds: number) => Array.from({ length: count }, (_, i) => [NOW / 1000 - (count - 1 - i) * stepSeconds, `${100 + i}`, `${101 + i}`, `${99 + i}`, `${100.5 + i}`, "0", "3", 10]);

const cnbcQuote = {
  FormattedQuoteResult: {
    FormattedQuote: [
      { symbol: "AAPL", code: 0, name: "Apple Inc", last: "351.00", last_time: "2026-11-19T16:00:00.000-0500", type: "STOCK", subType: "Common Stock", exchange: "NASDAQ", change: "+1.79", change_pct: "+0.51%", previous_day_closing: "349.21", volume: "34,209,930", curmktstatus: "POST_MKT", currencyCode: "USD" },
      { symbol: "XAU=", code: 0, name: "Gold / US Dollar Spot", last: "3,604.50", last_time: "2026-11-19T18:47:02.028-0500", type: "INDEX", subType: "CNBC Synthetic", exchange: "Exchange", change: "-17.20", change_pct: "-0.47%", previous_day_closing: "3,621.70", curmktstatus: "REG_MKT", currencyCode: "USD" },
      { symbol: "GLD", code: 0, name: "SPDR Gold Shares", last: "335.18", last_time: "2026-11-19T16:10:00.000-0500", type: "STOCK", subType: "Exchange Traded Fund", exchange: "NYSE Arca", change: "-6.00", change_pct: "-1.76%", previous_day_closing: "341.18", curmktstatus: "POST_MKT", currencyCode: "USD" },
      { symbol: "ZZZZ", code: 1 },
    ],
  },
};

/** Half-hour bars for the 60 hours before NOW; gold falls from 3700 by one dollar per bar. */
const cnbcIntraday = { barData: { priceBars: Array.from({ length: 120 }, (_, i) => ({ open: `${3700 - i}`, high: `${3702 - i}`, low: `${3698 - i}`, close: `${3699 - i}`, volume: 999, tradeTime: "x", tradeTimeinMills: NOW - (120 - i) * 1_800_000 })) } };
const cnbcDaily = { barData: { priceBars: Array.from({ length: 300 }, (_, i) => {
  const day = new Date(NOW - (300 - i) * 86_400_000).toISOString().slice(0, 10).replace(/-/g, "");
  return { open: `${200 + i}`, high: `${203 + i}`, low: `${199 + i}`, close: `${201 + i}`, volume: 1000 + i, tradeTime: `${day}000000`, tradeTimeinMills: 0 };
}) } };

let upstream: (url: string) => Response | Promise<Response>;
const calls: string[] = [];

beforeEach(() => {
  clearMarketCache();
  calls.length = 0;
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    return upstream(url);
  });
  upstream = (url) => {
    if (url.includes("quote.cnbc.com")) return json(cnbcQuote);
    if (url.includes("ts-api.cnbc.com")) return json(/\/(1D|1W)\//.test(url) ? cnbcDaily : cnbcIntraday);
    if (url.includes("api.kraken.com")) return json({ error: [], result: { XXBTZUSD: krakenRows(60, 3600), last: 1 } });
    if (url.includes("symlookup.cnbc.com")) return json([{ TotalMatchAvailable: "1" }, { symbolName: "SLV", companyName: "iShares Silver Trust", issueType: "ETF", countryCode: "US", exchangeName: "NYSE Arca" }]);
    return json({}, 404);
  };
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("GET /api/market/quotes", () => {
  it("returns normalized quotes with source metadata and reports unknown symbols without failing the rest", async () => {
    const res = await quotes(get("/api/market/quotes?symbols=aapl,XAUUSD,BTCUSD,GLD,ZZZZ"));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("s-maxage=15");
    const body = (await res.json()) as QuotesResponse;
    expect(body.quotes.map((q) => q.id)).toEqual(["AAPL", "XAUUSD", "BTCUSD", "GLD"]);
    expect(body.errors).toEqual([{ id: "ZZZZ", code: "unknown_symbol", message: "No quote for ZZZZ" }]);

    const [aapl, gold, btc, gld] = body.quotes;
    expect(aapl).toMatchObject({ name: "Apple", assetClass: "stock", price: 351, changePct: 0.51, changeBasis: "previousClose", currency: "USD", unit: "share", marketState: "post", stale: false, source: { provider: "cnbc", label: "CNBC", venue: "NASDAQ", feedSymbol: "AAPL" } });
    expect(aapl.spark).toHaveLength(48);

    // Spot gold comes from the spot feed symbol, in dollars per troy ounce, with a trailing 24-hour change from its own bars.
    expect(gold).toMatchObject({ assetClass: "metal", unit: "ozt", marketState: "24h", changeBasis: "24h", price: 3604.5, previousClose: 3628, source: { provider: "cnbc", venue: "Spot (OTC)", feedSymbol: "XAU=" } });
    // The last bar opens 30 minutes before NOW; the bar 24 hours (48 bars) earlier closed at 3699 - 71 = 3628.
    expect(gold.changePct).toBeCloseTo((3604.5 / 3628 - 1) * 100, 8);
    expect(gold.proxyFor).toBeUndefined();

    expect(btc).toMatchObject({ assetClass: "crypto", unit: "coin", price: 159.5, previousClose: 135.5, changeBasis: "24h", marketState: "24h", volume: 72, source: { provider: "kraken", venue: "Kraken spot", feedSymbol: "XBTUSD" } });

    // An ETF the user adds is priced as the ETF and flagged as a proxy; it is never relabelled as gold.
    expect(gld).toMatchObject({ assetClass: "etf", name: "SPDR Gold Shares", unit: "share", proxyFor: "gold", price: 335.18 });
  });

  it("asks only fixed provider hosts and batches the quote feed", async () => {
    await quotes(get("/api/market/quotes?symbols=AAPL,XAUUSD,BTCUSD&spark=0"));
    expect(calls.every((u) => /^https:\/\/(quote\.cnbc\.com|ts-api\.cnbc\.com|api\.kraken\.com)\//.test(u))).toBe(true);
    expect(calls.filter((u) => u.includes("quote.cnbc.com"))).toHaveLength(1);
    expect(calls.find((u) => u.includes("quote.cnbc.com"))).toContain("symbols=AAPL%7CXAU%3D");
  });

  it("serves the last good quote marked stale when the provider goes down, and caches repeat calls", async () => {
    await quotes(get("/api/market/quotes?symbols=BTCUSD"));
    await quotes(get("/api/market/quotes?symbols=BTCUSD"));
    expect(calls).toHaveLength(1);
    upstream = () => json({}, 500);
    vi.setSystemTime(NOW + 60_000);
    const body = (await (await quotes(get("/api/market/quotes?symbols=BTCUSD"))).json()) as QuotesResponse;
    expect(body.quotes[0]).toMatchObject({ id: "BTCUSD", price: 159.5, stale: true, ageSeconds: 60 });
  });

  it("falls back to Nasdaq for US stocks when the primary feed is down, and says so", async () => {
    upstream = (url) =>
      url.includes("api.nasdaq.com") ? json({ data: { symbol: "AAPL", companyName: "Apple Inc. Common Stock", exchange: "NASDAQ-GS", marketStatus: "Closed", primaryData: { lastSalePrice: "$350.00", netChange: "-1.00", percentageChange: "-0.28%", lastTradeTimestamp: "Nov 19, 2026 4:00 PM ET", volume: "1,000" } } }) : json({}, 503);
    const body = (await (await quotes(get("/api/market/quotes?symbols=AAPL,XAUUSD"))).json()) as QuotesResponse;
    expect(body.quotes).toHaveLength(1);
    expect(body.quotes[0]).toMatchObject({ id: "AAPL", price: 350, source: { provider: "nasdaq", label: "Nasdaq" }, marketState: "closed" });
    // There is no second source for spot gold, so it is an error rather than a substitute.
    expect(body.errors).toEqual([{ id: "XAUUSD", code: "upstream", message: "CNBC quote: HTTP 503" }]);
  });

  it("names a feed that refuses the server, and still falls back where a second source exists", async () => {
    const page = () => new Response("<html>Access denied</html>", { status: 403, headers: { "content-type": "text/html" } });
    upstream = page;
    const refused = (await (await quotes(get("/api/market/quotes?symbols=XAUUSD"))).json()) as QuotesResponse;
    expect(refused.quotes).toEqual([]);
    expect(refused.errors).toEqual([{ id: "XAUUSD", code: "blocked", message: "CNBC quote: refused this server (HTTP 403)" }]);

    clearMarketCache();
    upstream = (url) =>
      url.includes("api.nasdaq.com") ? json({ data: { symbol: "AAPL", companyName: "Apple Inc. Common Stock", exchange: "NASDAQ-GS", marketStatus: "Closed", primaryData: { lastSalePrice: "$350.00", netChange: "-1.00", percentageChange: "-0.28%", lastTradeTimestamp: "Nov 19, 2026 4:00 PM ET", volume: "1,000" } } }) : page();
    const body = (await (await quotes(get("/api/market/quotes?symbols=AAPL"))).json()) as QuotesResponse;
    expect(body.quotes[0]).toMatchObject({ id: "AAPL", price: 350, source: { provider: "nasdaq" } });
  });

  it("rejects bad input with a JSON error", async () => {
    for (const path of ["/api/market/quotes", "/api/market/quotes?symbols=", "/api/market/quotes?symbols=http://evil.test/x", `/api/market/quotes?symbols=${Array.from({ length: 41 }, (_, i) => `S${i}`).join(",")}`]) {
      const res = await quotes(get(path));
      expect(res.status).toBe(400);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(((await res.json()) as { error: { code: string } }).error.code).toBe("bad_request");
    }
    expect(calls).toHaveLength(0);
  });
});

describe("GET /api/market/history", () => {
  it("returns daily OHLCV with warm-up bars before the visible range", async () => {
    const res = await history(get("/api/market/history?symbol=AAPL&range=3M"));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("s-maxage=300");
    const body = (await res.json()) as HistoryResponse;
    expect(body).toMatchObject({ id: "AAPL", range: "3M", interval: "1d", hasVolume: true, truncated: false, currency: "USD", unit: "share", stale: false, source: { provider: "cnbc", feedSymbol: "AAPL" } });
    expect(body.candles).toHaveLength(300);
    expect(body.candles.at(-1)).toEqual({ time: (NOW - 86_400_000) / 1000, open: 499, high: 502, low: 498, close: 500, volume: 1299 });
    expect(body.visibleFrom).toBe(body.candles.at(-1)!.time - 92 * 86_400);
    expect(body.candles.filter((c) => c.time < body.visibleFrom).length).toBeGreaterThanOrEqual(200);
    expect(body.volumeNote).toBeUndefined();
  });

  it("adds the current session from the quote feed when the daily bar feed is a session behind", async () => {
    const quote = { symbol: "MSFT", code: 0, name: "Microsoft", last: "498.30", last_time: "2026-11-19T16:00:00.000-0500", type: "STOCK", subType: "Common Stock", exchange: "NASDAQ", open: "505.00", high: "507.10", low: "497.90", change: "-9.05", change_pct: "-1.78%", previous_day_closing: "507.35", volume: "21,000,000", curmktstatus: "POST_MKT" };
    // The bar feed stops at 18 November.
    upstream = (url) => (url.includes("quote.cnbc.com") ? json({ FormattedQuoteResult: { FormattedQuote: [quote] } }) : json({ barData: { priceBars: cnbcDaily.barData.priceBars.slice(0, -1) } }));
    const body = (await (await history(get("/api/market/history?symbol=MSFT&range=3M"))).json()) as HistoryResponse;
    expect(body.candles).toHaveLength(300);
    expect(body.candles.at(-1)).toEqual({ time: Date.UTC(2026, 10, 19) / 1000, open: 505, high: 507.1, low: 497.9, close: 498.3, volume: 21000000 });
    expect(body.candles.at(-2)?.time).toBe(Date.UTC(2026, 10, 18) / 1000);
  });

  it("does not report an index as open on a quote that stopped updating", async () => {
    const spx = (last_time: string) => ({ FormattedQuoteResult: { FormattedQuote: [{ symbol: ".SPX", code: 0, name: "S&P 500 Index", last: "7,175.83", last_time, type: "INDEX", subType: "Index", change: "-147.80", change_pct: "-2.02%", previous_day_closing: "7,323.63", curmktstatus: "REG_MKT" }] } });
    upstream = () => json(spx("2026-11-19T16:59:18.000-0500"));
    expect(((await (await quotes(get("/api/market/quotes?symbols=SPX&spark=0"))).json()) as QuotesResponse).quotes[0].marketState).toBe("closed");
    clearMarketCache();
    upstream = () => json(spx("2026-11-19T18:55:00.000-0500"));
    expect(((await (await quotes(get("/api/market/quotes?symbols=SPX&spark=0"))).json()) as QuotesResponse).quotes[0].marketState).toBe("open");
  });

  it("does not pass on intraday volume it cannot verify", async () => {
    const body = (await (await history(get("/api/market/history?symbol=AAPL&range=1D"))).json()) as HistoryResponse;
    expect(body).toMatchObject({ interval: "5m", hasVolume: false, volumeNote: "intraday_unverified" });
    expect(body.candles.every((c) => c.volume === undefined)).toBe(true);
  });

  it("drops weekend padding and reports missing volume for spot metals", async () => {
    const body = (await (await history(get("/api/market/history?symbol=XAUUSD&range=1Y"))).json()) as HistoryResponse;
    expect(body).toMatchObject({ unit: "ozt", hasVolume: true, source: { feedSymbol: "XAU=", venue: "Spot (OTC)" } });
    expect(body.candles.every((c) => ![0, 6].includes(new Date(c.time * 1000).getUTCDay()))).toBe(true);
    expect(body.candles.length).toBeLessThan(300);
  });

  it("ignores a volume column the feed fills only now and then", async () => {
    const rows = cnbcDaily.barData.priceBars.map((bar, i) => ({ ...bar, volume: i % 5 === 0 ? 2_800_000_000_000 : 0 }));
    upstream = () => json({ barData: { priceBars: rows } });
    const body = (await (await history(get("/api/market/history?symbol=SPX&range=1Y"))).json()) as HistoryResponse;
    expect(body).toMatchObject({ hasVolume: false, volumeNote: "not_reported", unit: "pts" });
    expect(body.candles.every((c) => c.volume === undefined)).toBe(true);
  });

  it("uses Kraken's interval for the range and flags a window the venue cannot extend", async () => {
    upstream = () => json({ error: [], result: { XXBTZUSD: krakenRows(720, 604_800), last: 1 } });
    const body = (await (await history(get("/api/market/history?symbol=BTCUSD&range=ALL"))).json()) as HistoryResponse;
    expect(calls[0]).toBe("https://api.kraken.com/0/public/OHLC?pair=XBTUSD&interval=10080");
    expect(body).toMatchObject({ interval: "1w", truncated: true, hasVolume: true, unit: "coin", source: { provider: "kraken" } });
    expect(body.visibleFrom).toBe(body.candles[0].time);
  });

  it("falls back to Nasdaq daily bars for stocks only on daily ranges", async () => {
    upstream = (url) => (url.includes("api.nasdaq.com") ? json({ data: { tradesTable: { rows: [{ date: "11/18/2026", close: "$352.45", volume: "34,209,930", open: "$351.94", high: "$356.42", low: "$351.47" }] } } }) : json({}, 502));
    const daily = await history(get("/api/market/history?symbol=AAPL&range=1Y"));
    expect(await daily.json()).toMatchObject({ interval: "1d", source: { provider: "nasdaq" }, candles: [{ close: 352.45, volume: 34209930 }] });
    const intraday = await history(get("/api/market/history?symbol=AAPL&range=1D"));
    expect(intraday.status).toBe(502);
    expect(await intraday.json()).toEqual({ error: { code: "upstream", message: "CNBC bars: HTTP 502" } });
  });

  it("answers with typed JSON errors", async () => {
    expect((await history(get("/api/market/history?range=1M"))).status).toBe(400);
    expect((await history(get("/api/market/history?symbol=AAPL&range=2Y"))).status).toBe(400);
    const unknown = await history(get("/api/market/history?symbol=ZZZZ&range=1M"));
    expect(unknown.status).toBe(404);
    expect(await unknown.json()).toEqual({ error: { code: "unknown_symbol", message: "Unknown symbol ZZZZ" } });
    upstream = () => new Response("<html>challenge</html>", { status: 200 });
    expect((await history(get("/api/market/history?symbol=MSFT&range=1M"))).status).toBe(502);
    upstream = () => new Response("<html>Just a moment...</html>", { status: 200, headers: { "content-type": "text/html; charset=utf-8" } });
    const challenged = await history(get("/api/market/history?symbol=ETHUSD&range=1M"));
    expect([challenged.status, challenged.headers.get("cache-control"), ((await challenged.json()) as { error: { code: string } }).error.code]).toEqual([502, "no-store", "blocked"]);
    upstream = () => json({}, 429);
    const limited = await history(get("/api/market/history?symbol=NVDA&range=1M"));
    expect([limited.status, limited.headers.get("retry-after")]).toEqual([503, "30"]);
    upstream = () => Promise.reject(Object.assign(new Error("timed out"), { name: "TimeoutError" }));
    expect((await history(get("/api/market/history?symbol=TSLA&range=1M"))).status).toBe(504);
  });
});

describe("GET /api/market/search", () => {
  it("merges Kraken pairs with feed results and flags proxies", async () => {
    const body = (await (await search(get("/api/market/search?q=sl"))).json()) as SearchResponse;
    expect(body.results).toEqual([{ id: "SLV", name: "iShares Silver Trust", assetClass: "etf", exchange: "NYSE Arca", country: "US", provider: "cnbc", proxyFor: "silver" }]);
    const crypto = (await (await search(get("/api/market/search?q=sol"))).json()) as SearchResponse;
    expect(crypto.results[0]).toMatchObject({ id: "SOLUSD", assetClass: "crypto", provider: "kraken" });
  });

  it("requires a query", async () => {
    expect((await search(get("/api/market/search?q=%20"))).status).toBe(400);
  });
});
