import { hasSession, idForFeedSymbol, KRAKEN_PAIRS, normalizeId, proxyTarget } from "./instruments";
import type { AssetClass, Candle, MarketError, MarketState, RangeId, SearchResult } from "./types";

/** A provider answered in a way we will not pass on as market data. */
export class MarketFailure extends Error {
  constructor(
    public code: MarketError["code"],
    message: string,
  ) {
    super(message);
    this.name = "MarketFailure";
  }
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

/** Parses provider-formatted numbers such as `7,175.83`, `$351.00`, `+0.51%`. Placeholders (`--`, `UNCH`, empty) give null. */
export function parseNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const cleaned = value.replace(/[$,%\s]/g, "");
  if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

const positive = (n: number | null): number | null => (n !== null && n > 0 ? n : null);

/**
 * Keeps only bars that can be real: finite positive prices and a high/low that bracket open and close.
 * Sorts by time and keeps the last bar for a repeated timestamp.
 */
export function sanitizeCandles(input: Candle[]): Candle[] {
  const byTime = new Map<number, Candle>();
  for (const c of input) {
    if (!Number.isFinite(c.time) || c.time <= 0) continue;
    if (![c.open, c.high, c.low, c.close].every((v) => Number.isFinite(v) && v > 0)) continue;
    if (c.high < c.low) continue;
    const candle: Candle = { time: Math.floor(c.time), open: c.open, high: Math.max(c.high, c.open, c.close), low: Math.min(c.low, c.open, c.close), close: c.close };
    if (c.volume !== undefined && Number.isFinite(c.volume) && c.volume >= 0) candle.volume = c.volume;
    byTime.set(candle.time, candle);
  }
  return [...byTime.values()].sort((a, b) => a.time - b.time);
}

/* ---------- CNBC ---------- */

/** UTC midnight of a `YYYYMMDD…` trade date, so a daily bar shows its own date in every time zone. */
function tradeDateUtc(tradeTime: unknown): number | null {
  if (typeof tradeTime !== "string" || !/^\d{8}/.test(tradeTime)) return null;
  const t = Date.UTC(Number(tradeTime.slice(0, 4)), Number(tradeTime.slice(4, 6)) - 1, Number(tradeTime.slice(6, 8)));
  return Number.isFinite(t) ? t / 1000 : null;
}

export interface CnbcBarOptions {
  /** Daily and weekly bars are keyed by trade date; intraday bars by their timestamp. */
  daily: boolean;
  /** The feed pads closed weekend days with flat bars for spot markets; they are not trades. */
  dropWeekends: boolean;
  /** Intraday volume from this feed does not reconcile with the daily total, so it is only kept on daily and weekly bars. */
  keepVolume: boolean;
}

export function normalizeCnbcBars(payload: unknown, options: CnbcBarOptions): Candle[] {
  if (!isObj(payload)) throw new MarketFailure("upstream", "CNBC bars: unexpected payload");
  if (payload.status === "ERROR" || !isObj(payload.barData)) {
    const message = typeof payload.statusMessage === "string" ? payload.statusMessage : "no bars";
    throw new MarketFailure(/not found/i.test(message) ? "unknown_symbol" : "no_data", `CNBC bars: ${message}`);
  }
  const rows = payload.barData.priceBars;
  if (!Array.isArray(rows)) throw new MarketFailure("no_data", "CNBC bars: empty");
  const out: Candle[] = [];
  for (const row of rows) {
    if (!isObj(row)) continue;
    const time = options.daily ? tradeDateUtc(row.tradeTime) : typeof row.tradeTimeinMills === "number" ? row.tradeTimeinMills / 1000 : null;
    const open = parseNumber(row.open);
    const high = parseNumber(row.high);
    const low = parseNumber(row.low);
    const close = parseNumber(row.close);
    if (time === null || open === null || high === null || low === null || close === null) continue;
    if (options.daily && options.dropWeekends) {
      const day = new Date(time * 1000).getUTCDay();
      if (day === 0 || day === 6) continue;
    }
    const volume = options.keepVolume ? parseNumber(row.volume) : null;
    out.push({ time, open, high, low, close, ...(volume !== null ? { volume } : {}) });
  }
  return sanitizeCandles(out);
}

export interface FeedQuote {
  feedSymbol: string;
  name: string;
  assetClass: AssetClass;
  exchange: string;
  currency: string;
  price: number;
  change: number;
  changePct: number;
  previousClose: number | null;
  open: number | null;
  high: number | null;
  low: number | null;
  volume: number | null;
  marketState: MarketState;
  asOf: string;
  sessionDate?: string;
  extended?: { session: "pre" | "post"; price: number; changePct: number; asOf: string };
}

function cnbcClass(type: unknown, subType: unknown): AssetClass {
  const t = String(type ?? "").toUpperCase();
  const sub = String(subType ?? "").toLowerCase();
  if (sub.includes("exchange traded")) return "etf";
  if (t === "INDEX") return "index";
  if (t === "CURRENCY") return "fx";
  return "stock";
}

/** Accepts `2026-11-19T18:47:02.028-0500` (offset without a colon) and plain dates. */
function isoTime(value: unknown, fallback: string): string {
  if (typeof value !== "string" || !value) return fallback;
  const ms = Date.parse(value.replace(/([+-]\d{2})(\d{2})$/, "$1:$2"));
  return Number.isFinite(ms) ? new Date(ms).toISOString() : fallback;
}

function cnbcState(status: unknown, assetClass: AssetClass): MarketState {
  if (!hasSession(assetClass)) return "24h";
  const s = String(status ?? "").toUpperCase();
  return s === "REG_MKT" ? "open" : s === "PRE_MKT" ? "pre" : s === "POST_MKT" ? "post" : "closed";
}

/** Returns quotes keyed by feed symbol. Symbols the feed does not know are simply absent. */
export function normalizeCnbcQuotes(payload: unknown, now: string): Map<string, FeedQuote> {
  const result = isObj(payload) && isObj(payload.FormattedQuoteResult) ? payload.FormattedQuoteResult.FormattedQuote : undefined;
  if (result === undefined) throw new MarketFailure("upstream", "CNBC quote: unexpected payload");
  const rows = Array.isArray(result) ? result : [result];
  const out = new Map<string, FeedQuote>();
  for (const row of rows) {
    if (!isObj(row) || typeof row.symbol !== "string" || Number(row.code) !== 0) continue;
    const price = positive(parseNumber(row.last));
    if (price === null) continue;
    const previousClose = positive(parseNumber(row.previous_day_closing));
    // The feed writes "UNCH" for an unchanged price; derive the change from the previous close instead of trusting a blank.
    const change = parseNumber(row.change) ?? (previousClose !== null ? price - previousClose : 0);
    const base = previousClose ?? price - change;
    const changePct = parseNumber(row.change_pct) ?? (base > 0 ? (change / base) * 100 : 0);
    const assetClass = cnbcClass(row.type, row.subType);
    const sessionDate = typeof row.last_time === "string" && /^\d{4}-\d{2}-\d{2}$/.test(row.last_time) && Number.isFinite(Date.parse(row.last_time)) ? row.last_time : undefined;
    const quote: FeedQuote = {
      feedSymbol: row.symbol,
      name: String(row.name || row.shortName || row.symbol),
      assetClass,
      exchange: typeof row.exchange === "string" && row.exchange !== "Exchange" ? row.exchange : "",
      currency: typeof row.currencyCode === "string" && row.currencyCode ? row.currencyCode : "USD",
      price,
      change,
      changePct,
      previousClose,
      open: positive(parseNumber(row.open)),
      high: positive(parseNumber(row.high)),
      low: positive(parseNumber(row.low)),
      volume: positive(parseNumber(row.volume)),
      marketState: cnbcState(row.curmktstatus, assetClass),
      asOf: isoTime(row.last_time, now),
      ...(sessionDate ? { sessionDate } : {}),
    };
    const ext = row.ExtendedMktQuote;
    if (isObj(ext) && (ext.type === "PRE_MKT" || ext.type === "POST_MKT")) {
      const extPrice = positive(parseNumber(ext.last));
      if (extPrice !== null) quote.extended = { session: ext.type === "PRE_MKT" ? "pre" : "post", price: extPrice, changePct: parseNumber(ext.change_pct) ?? 0, asOf: isoTime(ext.last_time, now) };
    }
    out.set(quote.feedSymbol, quote);
  }
  return out;
}

const SEARCH_CLASS: Record<string, AssetClass> = { STOCK: "stock", ETF: "etf", ETN: "etf", INDEX: "index", CURRENCY: "fx" };

/** Symbol lookup results, limited to instrument types the history feed can chart. */
export function normalizeCnbcSearch(payload: unknown, limit = 8): SearchResult[] {
  if (!Array.isArray(payload)) throw new MarketFailure("upstream", "CNBC search: unexpected payload");
  const out: SearchResult[] = [];
  const seen = new Set<string>();
  for (const row of payload) {
    if (!isObj(row) || typeof row.symbolName !== "string") continue;
    const assetClass = SEARCH_CLASS[String(row.issueType ?? "").toUpperCase()];
    const id = normalizeId(idForFeedSymbol(row.symbolName));
    if (!assetClass || !id || seen.has(id) || KRAKEN_PAIRS[id]) continue;
    seen.add(id);
    const proxyFor = assetClass === "etf" ? proxyTarget(id) : undefined;
    out.push({
      id,
      name: String(row.companyName || id),
      assetClass,
      exchange: typeof row.exchangeName === "string" && row.exchangeName !== "Exchange" && row.exchangeName !== "INDEX" ? row.exchangeName : "",
      country: typeof row.countryCode === "string" ? row.countryCode : "",
      provider: "cnbc",
      ...(proxyFor ? { proxyFor } : {}),
    });
    if (out.length >= limit) break;
  }
  return out;
}

/* ---------- Kraken ---------- */

/** Rows are `[time, open, high, low, close, vwap, volume, count]`; volume is in the base coin. */
export function normalizeKrakenOhlc(payload: unknown): Candle[] {
  if (!isObj(payload)) throw new MarketFailure("upstream", "Kraken OHLC: unexpected payload");
  const errors = Array.isArray(payload.error) ? payload.error.map(String) : [];
  if (errors.length > 0) {
    const text = errors.join("; ");
    throw new MarketFailure(/unknown asset pair/i.test(text) ? "unknown_symbol" : /rate limit|too many/i.test(text) ? "rate_limited" : "upstream", `Kraken OHLC: ${text}`);
  }
  const result = isObj(payload.result) ? payload.result : {};
  const key = Object.keys(result).find((k) => k !== "last");
  const rows = key ? result[key] : undefined;
  if (!Array.isArray(rows)) throw new MarketFailure("no_data", "Kraken OHLC: empty");
  const out: Candle[] = [];
  for (const row of rows) {
    if (!Array.isArray(row) || row.length < 7) continue;
    const [time, open, high, low, close, , volume] = row.map(parseNumber);
    if (time === null || open === null || high === null || low === null || close === null) continue;
    out.push({ time, open, high, low, close, ...(volume !== null ? { volume } : {}) });
  }
  return sanitizeCandles(out);
}

export interface RollingQuote {
  price: number;
  change: number;
  changePct: number;
  /** Price 24 hours before the last bar. */
  reference: number;
  high: number;
  low: number;
  volume: number | null;
  spark: number[];
}

/** A 24-hour quote from hourly bars of a market that never closes. Null when there is less than a day of bars. */
export function rollingDayQuote(hourly: Candle[]): RollingQuote | null {
  const last = hourly.at(-1);
  if (!last) return null;
  const cutoff = last.time - 86_400;
  let refIndex = -1;
  for (let i = hourly.length - 1; i >= 0; i--) {
    if (hourly[i].time <= cutoff) {
      refIndex = i;
      break;
    }
  }
  if (refIndex < 0) return null;
  const reference = hourly[refIndex].close;
  const day = hourly.slice(refIndex + 1);
  const volumes = day.map((c) => c.volume).filter((v): v is number => v !== undefined);
  return {
    price: last.close,
    change: last.close - reference,
    changePct: (last.close / reference - 1) * 100,
    reference,
    high: Math.max(...day.map((c) => c.high)),
    low: Math.min(...day.map((c) => c.low)),
    volume: volumes.length === day.length ? volumes.reduce((a, b) => a + b, 0) : null,
    spark: [reference, ...day.map((c) => c.close)],
  };
}

const NY_PARTS = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" });

/** Reads a wall-clock time written in New York time (`Nov 19, 2026 6:50 PM`) as a UTC timestamp, daylight saving included. */
export function newYorkTime(text: string): number {
  const wall = Date.parse(`${text} UTC`);
  if (!Number.isFinite(wall)) return NaN;
  const p = Object.fromEntries(NY_PARTS.formatToParts(wall).map((x) => [x.type, Number(x.value)]));
  const offset = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - wall;
  return wall - offset;
}

/* ---------- Nasdaq (fallback for US stocks and the Nasdaq 100) ---------- */

export function normalizeNasdaqQuote(payload: unknown, now: string): Omit<FeedQuote, "feedSymbol" | "assetClass" | "currency"> {
  const data = isObj(payload) && isObj(payload.data) ? payload.data : null;
  const primary = data && isObj(data.primaryData) ? data.primaryData : null;
  const price = primary ? positive(parseNumber(primary.lastSalePrice)) : null;
  if (!data || !primary || price === null) throw new MarketFailure(isObj(payload) && payload.data === null ? "unknown_symbol" : "upstream", "Nasdaq quote: no price");
  const change = parseNumber(primary.netChange) ?? 0;
  const stats = isObj(data.keyStats) ? data.keyStats : {};
  const stat = (key: string) => (isObj(stats[key]) ? positive(parseNumber((stats[key] as Obj).value)) : null);
  const previousClose = stat("previousclose") ?? (price - change > 0 ? price - change : null);
  const stamp = typeof primary.lastTradeTimestamp === "string" ? newYorkTime(primary.lastTradeTimestamp.replace(/^Closed at /, "").replace(/ ET$/, "")) : NaN;
  const status = String(data.marketStatus ?? "");
  return {
    name: String(data.companyName || data.symbol || ""),
    exchange: typeof data.exchange === "string" && data.exchange !== "Index" ? data.exchange : "",
    price,
    change,
    changePct: parseNumber(primary.percentageChange) ?? (previousClose ? (change / previousClose) * 100 : 0),
    previousClose,
    open: null,
    high: null,
    low: null,
    volume: positive(parseNumber(primary.volume)),
    marketState: /^open/i.test(status) ? "open" : /^pre/i.test(status) ? "pre" : /^after/i.test(status) ? "post" : "closed",
    asOf: Number.isFinite(stamp) ? new Date(stamp).toISOString() : now,
  };
}

/** Daily rows come newest first with `MM/DD/YYYY` dates and `$`-prefixed prices. */
export function normalizeNasdaqHistory(payload: unknown): Candle[] {
  const data = isObj(payload) && isObj(payload.data) ? payload.data : null;
  const rows = data && isObj(data.tradesTable) ? data.tradesTable.rows : undefined;
  if (!Array.isArray(rows)) throw new MarketFailure(isObj(payload) && payload.data === null ? "unknown_symbol" : "no_data", "Nasdaq history: no rows");
  const out: Candle[] = [];
  for (const row of rows) {
    if (!isObj(row) || typeof row.date !== "string") continue;
    const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(row.date);
    const open = parseNumber(row.open);
    const high = parseNumber(row.high);
    const low = parseNumber(row.low);
    const close = parseNumber(row.close);
    if (!m || open === null || high === null || low === null || close === null) continue;
    const volume = parseNumber(row.volume);
    out.push({ time: Date.UTC(Number(m[3]), Number(m[1]) - 1, Number(m[2])) / 1000, open, high, low, close, ...(volume !== null ? { volume } : {}) });
  }
  return sanitizeCandles(out);
}

/* ---------- Ranges ---------- */

const VISIBLE_DAYS: Record<RangeId, number | null> = { "1D": 1, "1W": 7, "1M": 30, "3M": 92, "1Y": 366, ALL: null };

const NY_DATE = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });

/** UTC midnight (unix seconds) of the New York calendar day a moment falls on. */
export function newYorkDate(ms: number): number | null {
  if (!Number.isFinite(ms)) return null;
  const [y, m, d] = NY_DATE.format(ms).split("-").map(Number);
  return Date.UTC(y, m - 1, d) / 1000;
}

/**
 * First bar time that belongs to the requested range. Earlier bars are indicator warm-up.
 * `1D` on a session market is the latest New York trading day; elsewhere it is the trailing 24 hours.
 */
export function visibleStart(candles: Candle[], range: RangeId, session: boolean): number {
  const last = candles.at(-1);
  if (!last) return 0;
  const days = VISIBLE_DAYS[range];
  if (days === null) return candles[0].time;
  if (range === "1D" && session) {
    const day = NY_DATE.format(last.time * 1000);
    const first = candles.find((c) => NY_DATE.format(c.time * 1000) === day);
    return first ? first.time : last.time;
  }
  const from = last.time - days * 86_400;
  return (candles.find((c) => c.time >= from) ?? candles[0]).time;
}
