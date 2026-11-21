import { createCache, type Cached, type MarketCache } from "./cache";
import { hasSession, KRAKEN_PAIRS, proxyTarget, resolve, sourceInfo, unitFor, type Resolved } from "./instruments";
import { MarketFailure, newYorkDate, normalizeCnbcBars, normalizeCnbcQuotes, normalizeCnbcSearch, normalizeKrakenOhlc, normalizeNasdaqHistory, normalizeNasdaqQuote, rollingDayQuote, visibleStart, type FeedQuote } from "./normalize";
import type { AssetClass, Candle, HistoryResponse, Interval, MarketError, MarketQuote, QuotesResponse, RangeId, SearchResult } from "./types";

/**
 * Server-side market data. Every upstream URL is built here from a fixed host and a validated symbol;
 * nothing a client sends is ever fetched as a URL.
 */

const DAY = 86_400_000;
const MIN = 60_000;
const USER_AGENT = "Mozilla/5.0 (compatible; PersonalOS/1.0; +https://github.com/Dawe583/personal-os)";
/** Nasdaq's API never answers clients that don't look like a mainstream browser. */
const BROWSER_USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
const userAgentFor = (url: string) => (new URL(url).hostname === "api.nasdaq.com" ? BROWSER_USER_AGENT : USER_AGENT);

interface RangePlan {
  cnbcBar: string;
  cnbcInterval: Interval;
  /** How far back to ask the feed, including warm-up for the slowest indicator (EMA 200). Null asks for everything. */
  lookbackDays: number | null;
  krakenMinutes: number;
  krakenInterval: Interval;
  ttlMs: number;
}

export const RANGE_PLAN: Record<RangeId, RangePlan> = {
  "1D": { cnbcBar: "5M", cnbcInterval: "5m", lookbackDays: 6, krakenMinutes: 5, krakenInterval: "5m", ttlMs: MIN },
  "1W": { cnbcBar: "30M", cnbcInterval: "30m", lookbackDays: 30, krakenMinutes: 30, krakenInterval: "30m", ttlMs: 5 * MIN },
  "1M": { cnbcBar: "1H", cnbcInterval: "1h", lookbackDays: 100, krakenMinutes: 240, krakenInterval: "4h", ttlMs: 10 * MIN },
  "3M": { cnbcBar: "1D", cnbcInterval: "1d", lookbackDays: 92 + 320, krakenMinutes: 1440, krakenInterval: "1d", ttlMs: 30 * MIN },
  "1Y": { cnbcBar: "1D", cnbcInterval: "1d", lookbackDays: 366 + 320, krakenMinutes: 1440, krakenInterval: "1d", ttlMs: 30 * MIN },
  ALL: { cnbcBar: "1W", cnbcInterval: "1w", lookbackDays: null, krakenMinutes: 10080, krakenInterval: "1w", ttlMs: 6 * 60 * MIN },
};

const QUOTE_TTL = 15_000;
const SPARK_TTL = 5 * MIN;
const STALE_QUOTE = 10 * MIN;
const STALE_HISTORY = 24 * 60 * MIN;
/** Kraken serves at most this many bars per request, whatever the interval. */
const KRAKEN_MAX_BARS = 720;
const SPARK_POINTS = 48;
const VOLUME_SAMPLE = 250;
/** The feed keeps reporting an index as in session after the close; a quote this old means the session is over. */
const OPEN_QUOTE_MAX_AGE = 20 * MIN;

export interface MarketDeps {
  fetch: typeof fetch;
  now: () => number;
  cache: MarketCache;
}

const defaults: MarketDeps = { fetch: (...args) => fetch(...args), now: () => Date.now(), cache: createCache(() => Date.now()) };

/** Drops everything cached by this server instance. */
export function clearMarketCache(): void {
  defaults.cache.clear();
}

/**
 * One upstream call may take this long. A request tries at most two sources in a row for a symbol,
 * which stays well inside the `maxDuration` the market routes ask the host for.
 */
export const UPSTREAM_TIMEOUT_MS = 8000;

/** Statuses a feed uses to refuse a caller outright, as public feeds do with some datacenter addresses. */
const REFUSED = new Set([401, 403, 451]);

export async function getJson(deps: MarketDeps, url: string, label: string): Promise<unknown> {
  let res: Response;
  try {
    res = await deps.fetch(url, { headers: { accept: "application/json, text/plain, */*", "accept-language": "en-US,en;q=0.9", "user-agent": userAgentFor(url) }, signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS), cache: "no-store" });
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    throw new MarketFailure(name === "TimeoutError" || name === "AbortError" ? "timeout" : "upstream", `${label}: ${name || "network error"}`);
  }
  if (res.status === 429) throw new MarketFailure("rate_limited", `${label}: rate limited`);
  if (REFUSED.has(res.status)) throw new MarketFailure("blocked", `${label}: refused this server (HTTP ${res.status})`);
  if (!res.ok) throw new MarketFailure("upstream", `${label}: HTTP ${res.status}`);
  try {
    return await res.json();
  } catch {
    // A bot challenge or an HTML error page is not market data.
    const html = (res.headers.get("content-type") ?? "").includes("html");
    throw new MarketFailure(html ? "blocked" : "upstream", `${label}: ${html ? "answered with a web page instead of data" : "response was not JSON"}`);
  }
}

export function toMarketError(error: unknown): MarketError {
  if (error instanceof MarketFailure) return { code: error.code, message: error.message };
  return { code: "upstream", message: "Unexpected market data error" };
}

/* ---------- Providers ---------- */

/** Whole days only: the feed aligns intraday bars to the start time it is given. */
function cnbcStamp(ms: number): string {
  return `${new Date(ms).toISOString().slice(0, 10).replace(/-/g, "")}000000`;
}

async function cnbcBars(deps: MarketDeps, feedSymbol: string, bar: string, fromMs: number, options: { dropWeekends: boolean }): Promise<Candle[]> {
  const daily = bar === "1D" || bar === "1W";
  const url = `https://ts-api.cnbc.com/harmony/app/bars/${encodeURIComponent(feedSymbol)}/${bar}/${cnbcStamp(fromMs)}/${cnbcStamp(deps.now() + 2 * DAY)}/adjusted/EST5EDT.json`;
  const candles = normalizeCnbcBars(await getJson(deps, url, "CNBC bars"), { daily, dropWeekends: options.dropWeekends && bar === "1D", keepVolume: daily });
  if (candles.length === 0) throw new MarketFailure("no_data", "CNBC bars: empty");
  return candles;
}

async function cnbcQuotes(deps: MarketDeps, feedSymbols: string[]): Promise<Cached<Map<string, FeedQuote>>> {
  const symbols = [...new Set(feedSymbols)].sort();
  return deps.cache.load(`cnbc:q:${symbols.join("|")}`, QUOTE_TTL, STALE_QUOTE, async () => {
    const url = `https://quote.cnbc.com/quote-html-webservice/restQuote/symbolType/symbol?symbols=${symbols.map(encodeURIComponent).join("%7C")}&requestMethod=itv&noform=1&partnerId=2&fund=1&exthrs=1&output=json`;
    return normalizeCnbcQuotes(await getJson(deps, url, "CNBC quote"), new Date(deps.now()).toISOString());
  });
}

async function krakenBars(deps: MarketDeps, pair: string, minutes: number): Promise<Candle[]> {
  const candles = normalizeKrakenOhlc(await getJson(deps, `https://api.kraken.com/0/public/OHLC?pair=${encodeURIComponent(pair)}&interval=${minutes}`, "Kraken OHLC"));
  if (candles.length === 0) throw new MarketFailure("no_data", "Kraken OHLC: empty");
  return candles;
}

function nasdaqClass(assetClass: AssetClass): string {
  return assetClass === "index" ? "index" : assetClass === "etf" ? "etf" : "stocks";
}

/** Nasdaq's public quote API covers US-listed stocks, ETFs and Nasdaq's own indices; it is the second source for those. */
function nasdaqCovers(r: Resolved, assetClass: AssetClass): boolean {
  return r.provider === "cnbc" && (assetClass === "stock" || assetClass === "etf" || r.id === "NDX") && /^[A-Z]{1,5}$/.test(r.id);
}

const retryable = (error: unknown) => error instanceof MarketFailure && (error.code === "upstream" || error.code === "blocked" || error.code === "timeout" || error.code === "rate_limited");

/* ---------- Quotes ---------- */

/** Recent half-hour bars: the sparkline, and for round-the-clock markets the 24-hour change. */
function cnbcRecent(deps: MarketDeps, r: Resolved): Promise<Candle[]> {
  return deps.cache
    .load(`cnbc:recent:${r.feedSymbol}`, SPARK_TTL, STALE_HISTORY, () => cnbcBars(deps, r.feedSymbol, "30M", deps.now() - 6 * DAY, { dropWeekends: false }))
    .then((x) => x.value)
    .catch(() => []);
}

/**
 * Spot metals and the dollar index trade around the clock, so their change is measured over the trailing
 * 24 hours of bars, like crypto, instead of against a "previous close" the feed defines loosely.
 */
function withRollingDay(quote: MarketQuote, recent: Candle[]): MarketQuote {
  const day = rollingDayQuote(recent);
  const last = recent.at(-1);
  if (!day || !last) return quote;
  const barIsNewer = last.time * 1000 > Date.parse(quote.asOf);
  const price = barIsNewer ? day.price : quote.price;
  return {
    ...quote,
    price,
    change: price - day.reference,
    changePct: (price / day.reference - 1) * 100,
    changeBasis: "24h",
    previousClose: day.reference,
    high: Math.max(day.high, price),
    low: Math.min(day.low, price),
    asOf: barIsNewer ? new Date(last.time * 1000).toISOString() : quote.asOf,
    spark: [...day.spark.slice(0, -1), price].slice(-SPARK_POINTS - 1),
  };
}

function fromFeed(r: Resolved, feed: FeedQuote, cached: { stale: boolean; ageSeconds: number }, spark: number[], now: number, provider: "cnbc" | "nasdaq" = "cnbc"): MarketQuote {
  const assetClass = r.known?.assetClass ?? feed.assetClass;
  const proxyFor = assetClass === "etf" ? proxyTarget(r.id) : undefined;
  const exchange = r.known?.exchange ?? feed.exchange;
  return {
    id: r.id,
    name: r.known?.name ?? feed.name,
    assetClass,
    price: feed.price,
    change: feed.change,
    changePct: feed.changePct,
    changeBasis: "previousClose",
    previousClose: feed.previousClose,
    open: feed.open,
    high: feed.high,
    low: feed.low,
    volume: feed.volume,
    currency: r.known?.currency ?? feed.currency,
    unit: r.known?.unit ?? unitFor(assetClass),
    marketState: !hasSession(assetClass) ? "24h" : feed.marketState === "open" && now - Date.parse(feed.asOf) > OPEN_QUOTE_MAX_AGE ? "closed" : feed.marketState,
    asOf: feed.asOf,
    ...(feed.sessionDate ? { sessionDate: feed.sessionDate } : {}),
    source: sourceInfo(provider, provider === "cnbc" ? r.feedSymbol : r.id, r.venue ?? exchange),
    stale: cached.stale,
    ageSeconds: cached.ageSeconds,
    spark,
    ...(exchange ? { exchange } : {}),
    ...(proxyFor ? { proxyFor } : {}),
    ...(feed.extended ? { extended: feed.extended } : {}),
  };
}

async function nasdaqQuote(deps: MarketDeps, r: Resolved, assetClass: AssetClass): Promise<MarketQuote> {
  const cached = await deps.cache.load(`nasdaq:q:${r.id}`, QUOTE_TTL, STALE_QUOTE, async () =>
    normalizeNasdaqQuote(await getJson(deps, `https://api.nasdaq.com/api/quote/${encodeURIComponent(r.id)}/info?assetclass=${nasdaqClass(assetClass)}`, "Nasdaq quote"), new Date(deps.now()).toISOString()),
  );
  return fromFeed(r, { ...cached.value, feedSymbol: r.id, assetClass, currency: "USD" }, cached, [], deps.now(), "nasdaq");
}

async function krakenQuote(deps: MarketDeps, r: Resolved): Promise<MarketQuote> {
  const cached = await deps.cache.load(`kraken:h:${r.feedSymbol}`, QUOTE_TTL, STALE_QUOTE, () => krakenBars(deps, r.feedSymbol, 60));
  const day = rollingDayQuote(cached.value);
  if (!day) throw new MarketFailure("no_data", "Kraken: less than a day of bars");
  const known = r.known!;
  return {
    id: r.id,
    name: known.name,
    assetClass: "crypto",
    price: day.price,
    change: day.change,
    changePct: day.changePct,
    changeBasis: "24h",
    previousClose: day.reference,
    open: null,
    high: day.high,
    low: day.low,
    volume: day.volume,
    currency: "USD",
    unit: "coin",
    marketState: "24h",
    // The last hourly bar is still forming, so its close is the latest trade at fetch time.
    asOf: new Date(deps.now() - cached.ageSeconds * 1000).toISOString(),
    source: sourceInfo("kraken", r.feedSymbol, r.venue),
    stale: cached.stale,
    ageSeconds: cached.ageSeconds,
    spark: day.spark.slice(-SPARK_POINTS),
  };
}

export async function getQuotes(ids: string[], options: { spark?: boolean } = {}, deps: MarketDeps = defaults): Promise<QuotesResponse> {
  const resolved = ids.map(resolve);
  const cnbc = resolved.filter((r) => r.provider === "cnbc");
  const quotes = new Map<string, MarketQuote>();
  const errors: QuotesResponse["errors"] = [];
  const fail = (id: string, error: unknown) => errors.push({ id, ...toMarketError(error) });

  const cnbcJob = async () => {
    if (cnbc.length === 0) return;
    let batch: Cached<Map<string, FeedQuote>> | null = null;
    let batchError: unknown = null;
    try {
      batch = await cnbcQuotes(
        deps,
        cnbc.map((r) => r.feedSymbol),
      );
    } catch (error) {
      batchError = error;
    }
    await Promise.all(
      cnbc.map(async (r) => {
        try {
          const feed = batch?.value.get(r.feedSymbol);
          if (batch && feed) {
            const assetClass = r.known?.assetClass ?? feed.assetClass;
            const session = hasSession(assetClass);
            const recent = options.spark === false && session ? [] : await cnbcRecent(deps, r);
            const quote = fromFeed(
              r,
              feed,
              batch,
              recent.slice(-SPARK_POINTS).map((c) => c.close),
              deps.now(),
            );
            quotes.set(r.id, session ? quote : withRollingDay(quote, recent));
            return;
          }
          if (batch && !feed) throw new MarketFailure("unknown_symbol", `No quote for ${r.id}`);
          const assetClass = r.known?.assetClass ?? "stock";
          if (!retryable(batchError) || !nasdaqCovers(r, assetClass)) throw batchError;
          quotes.set(r.id, await nasdaqQuote(deps, r, assetClass));
        } catch (error) {
          fail(r.id, error);
        }
      }),
    );
  };

  const krakenJobs = resolved
    .filter((r) => r.provider === "kraken")
    .map(async (r) => {
      try {
        quotes.set(r.id, await krakenQuote(deps, r));
      } catch (error) {
        fail(r.id, error);
      }
    });

  await Promise.all([cnbcJob(), ...krakenJobs]);
  return { quotes: ids.flatMap((id) => quotes.get(id) ?? []), errors, asOf: new Date(deps.now()).toISOString() };
}

/* ---------- History ---------- */

type HistoryCore = Pick<HistoryResponse, "interval" | "candles" | "hasVolume" | "volumeNote" | "truncated" | "source">;

function withVolume(candles: Candle[], intraday: boolean): Pick<HistoryResponse, "hasVolume" | "volumeNote"> {
  const hasVolume = candles.some((c) => (c.volume ?? 0) > 0);
  return hasVolume ? { hasVolume } : { hasVolume, volumeNote: intraday ? "intraday_unverified" : "not_reported" };
}

async function cnbcHistory(deps: MarketDeps, r: Resolved, range: RangeId, assetClass: AssetClass): Promise<HistoryCore> {
  const plan = RANGE_PLAN[range];
  const from = plan.lookbackDays === null ? Date.UTC(1970, 0, 1) : deps.now() - plan.lookbackDays * DAY;
  let candles = await cnbcBars(deps, r.feedSymbol, plan.cnbcBar, from, { dropWeekends: !hasSession(assetClass) });
  const daily = plan.cnbcBar === "1D" || plan.cnbcBar === "1W";
  // Spot markets report a zero volume column and some indices only a sporadic one. Volume is passed on
  // only when the recent bars carry it consistently; a zero is then a missing value, not "no trades".
  const recent = candles.slice(-VOLUME_SAMPLE);
  const reported = recent.filter((c) => (c.volume ?? 0) > 0).length >= recent.length * 0.95;
  candles = candles.map(({ volume, ...c }) => (reported && volume ? { ...c, volume } : c));
  return { interval: plan.cnbcInterval, candles, ...withVolume(candles, !daily && hasSession(assetClass) && assetClass !== "index"), truncated: false, source: sourceInfo("cnbc", r.feedSymbol, r.venue) };
}

/** Daily bars only, and at most ten years of them: enough to stand in for the 3M, 1Y and ALL ranges. */
async function nasdaqHistory(deps: MarketDeps, r: Resolved, range: RangeId, assetClass: AssetClass): Promise<HistoryCore> {
  const days = RANGE_PLAN[range].lookbackDays ?? 3660;
  const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const url = `https://api.nasdaq.com/api/quote/${encodeURIComponent(r.id)}/historical?assetclass=${nasdaqClass(assetClass)}&fromdate=${day(deps.now() - days * DAY)}&todate=${day(deps.now() + DAY)}&limit=5000`;
  const candles = normalizeNasdaqHistory(await getJson(deps, url, "Nasdaq history"));
  if (candles.length === 0) throw new MarketFailure("no_data", "Nasdaq history: empty");
  return { interval: "1d", candles, ...withVolume(candles, false), truncated: range === "ALL", source: sourceInfo("nasdaq", r.id, r.venue) };
}

async function krakenHistory(deps: MarketDeps, r: Resolved, range: RangeId): Promise<HistoryCore> {
  const plan = RANGE_PLAN[range];
  const candles = await krakenBars(deps, r.feedSymbol, plan.krakenMinutes);
  // A full page on the ALL range means the pair is older than the venue's window.
  return { interval: plan.krakenInterval, candles, ...withVolume(candles, false), truncated: range === "ALL" && candles.length >= KRAKEN_MAX_BARS, source: sourceInfo("kraken", r.feedSymbol, r.venue) };
}

export async function getHistory(id: string, range: RangeId, deps: MarketDeps = defaults): Promise<HistoryResponse> {
  const r = resolve(id);
  let assetClass = r.known?.assetClass;
  let currency = r.known?.currency ?? "USD";
  if (!assetClass) {
    // A ticker we have no record of: its quote says what it is, and whether it exists at all.
    const feed = (await cnbcQuotes(deps, [r.feedSymbol])).value.get(r.feedSymbol);
    if (!feed) throw new MarketFailure("unknown_symbol", `Unknown symbol ${id}`);
    assetClass = feed.assetClass;
    currency = feed.currency;
  }
  const klass = assetClass;
  const plan = RANGE_PLAN[range];
  const cached = await deps.cache.load(`history:${id}:${range}`, plan.ttlMs, STALE_HISTORY, async () => {
    if (r.provider === "kraken") return krakenHistory(deps, r, range);
    try {
      return await cnbcHistory(deps, r, range, klass);
    } catch (error) {
      const dailyRange = range === "3M" || range === "1Y" || range === "ALL";
      if (!retryable(error) || !dailyRange || !nasdaqCovers(r, klass)) throw error;
      return nasdaqHistory(deps, r, range, klass);
    }
  });
  let core = cached.value;
  if (core.source.provider === "cnbc" && hasSession(klass) && (core.interval === "1d" || core.interval === "1w")) {
    // The daily feed publishes a session's bar late; until then the quote feed's own open, high, low and last stand in for it.
    const feed = await cnbcQuotes(deps, [r.feedSymbol])
      .then((x) => x.value.get(r.feedSymbol))
      .catch(() => undefined);
    if (feed) core = { ...core, candles: withSessionBar(core.candles, feed, core.interval) };
  }
  return {
    id,
    range,
    ...core,
    visibleFrom: visibleStart(core.candles, range, hasSession(klass)),
    currency,
    unit: r.known?.unit ?? unitFor(klass),
    asOf: new Date(deps.now() - cached.ageSeconds * 1000).toISOString(),
    stale: cached.stale,
    ageSeconds: cached.ageSeconds,
  };
}

/** Adds or refreshes the bar of the quote's trading day (or its week) when the bar feed has not caught up with it. */
export function withSessionBar(candles: Candle[], feed: FeedQuote, interval: Interval): Candle[] {
  const last = candles.at(-1);
  const day = feed.sessionDate ? Date.parse(feed.sessionDate) / 1000 : newYorkDate(Date.parse(feed.asOf));
  if (!last || day === null || feed.open === null || feed.high === null || feed.low === null || day <= last.time) return candles;
  const session: Candle = { time: day, open: feed.open, high: Math.max(feed.high, feed.price), low: Math.min(feed.low, feed.price), close: feed.price, ...(feed.volume !== null && last.volume !== undefined ? { volume: feed.volume } : {}) };
  if (interval === "1d") return [...candles, session];
  // Weekly bars are keyed by the Sunday that starts their week.
  if (day - last.time >= 7 * 86_400) return [...candles, { ...session, time: day - new Date(day * 1000).getUTCDay() * 86_400 }];
  const merged: Candle = { ...last, high: Math.max(last.high, session.high), low: Math.min(last.low, session.low), close: session.close };
  if (last.volume !== undefined && session.volume !== undefined) merged.volume = last.volume + session.volume;
  return [...candles.slice(0, -1), merged];
}

/* ---------- Search ---------- */

function cryptoMatches(query: string): SearchResult[] {
  const q = query.toLowerCase();
  return Object.entries(KRAKEN_PAIRS)
    .filter(([id, x]) => id.toLowerCase().startsWith(q) || x.name.toLowerCase().includes(q))
    .map(([id, x]) => ({ id, name: x.name, assetClass: "crypto" as const, exchange: "Kraken", country: "", provider: "kraken" as const }));
}

export async function searchSymbols(query: string, deps: MarketDeps = defaults): Promise<SearchResult[]> {
  const crypto = cryptoMatches(query);
  const cached = await deps.cache
    .load(`search:${query.toLowerCase()}`, 60 * MIN, STALE_HISTORY, async () =>
      normalizeCnbcSearch(await getJson(deps, `https://symlookup.cnbc.com/symlookup.do?prefix=${encodeURIComponent(query)}&output=json&maxresults=12`, "CNBC search")),
    )
    .catch((error) => {
      if (crypto.length > 0) return { value: [] as SearchResult[] };
      throw error;
    });
  return [...crypto, ...cached.value].slice(0, 10);
}
