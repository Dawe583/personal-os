/** Shared market-data contract between the `/api/market/*` routes and the Finance workspace. */

export type AssetClass = "index" | "stock" | "etf" | "metal" | "fx" | "crypto";
export type RangeId = "1D" | "1W" | "1M" | "3M" | "1Y" | "ALL";
export type Interval = "5m" | "30m" | "1h" | "4h" | "1d" | "1w";
export type ProviderId = "cnbc" | "kraken" | "nasdaq";
/** What one unit of price buys: a troy ounce, index points, a share or a coin. */
export type Unit = "ozt" | "pts" | "share" | "coin";
/** The benchmark an ETF only approximates. Shown as a badge so a proxy is never read as the real thing. */
export type ProxyTarget = "gold" | "silver" | "dollar";
/** What `changePct` is measured against. */
export type ChangeBasis = "24h" | "previousClose";
export type MarketState = "open" | "pre" | "post" | "closed" | "24h";

export const RANGES: RangeId[] = ["1D", "1W", "1M", "3M", "1Y", "ALL"];
export const MAX_QUOTE_SYMBOLS = 40;

export interface SourceInfo {
  provider: ProviderId;
  /** Human-readable publisher, e.g. "CNBC". */
  label: string;
  /** Where the price is formed, e.g. "NASDAQ", "Kraken spot", "ICE". */
  venue: string;
  /** The symbol as the provider knows it. */
  feedSymbol: string;
}

export interface Instrument {
  /** Stable id used by the API and the UI, e.g. `SPX`, `XAUUSD`, `BTCUSD`, `AAPL`. */
  id: string;
  name: string;
  assetClass: AssetClass;
  currency: string;
  unit: Unit;
  exchange?: string;
  /** True for tickers the user added. */
  custom?: boolean;
  proxyFor?: ProxyTarget;
}

/** One OHLCV bar. `time` is the bar's open in unix seconds (UTC); daily and weekly bars sit on UTC midnight of the trade date. */
export interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

export interface MarketQuote {
  id: string;
  name: string;
  assetClass: AssetClass;
  price: number;
  /** Absolute change against `changeBasis`. */
  change: number;
  /** Percent change against `changeBasis` (1.2 = +1.2 %). */
  changePct: number;
  changeBasis: ChangeBasis;
  previousClose: number | null;
  open: number | null;
  high: number | null;
  low: number | null;
  volume: number | null;
  currency: string;
  unit: Unit;
  marketState: MarketState;
  /** ISO time of the price. */
  asOf: string;
  /** Trading date when the provider reports a date but no timestamp. */
  sessionDate?: string;
  source: SourceInfo;
  /** True when the provider failed and this is the last good value. */
  stale: boolean;
  ageSeconds: number;
  /** Recent closes, oldest first, for the watchlist sparkline. */
  spark: number[];
  exchange?: string;
  proxyFor?: ProxyTarget;
  extended?: { session: "pre" | "post"; price: number; changePct: number; asOf: string };
}

export interface MarketError {
  code: "bad_request" | "unknown_symbol" | "upstream" | "blocked" | "timeout" | "rate_limited" | "no_data";
  message: string;
}

export interface QuotesResponse {
  quotes: MarketQuote[];
  errors: ({ id: string } & MarketError)[];
  asOf: string;
}

/** Why a history response carries no volume. */
export type VolumeNote = "not_reported" | "intraday_unverified";

export interface HistoryResponse {
  id: string;
  range: RangeId;
  interval: Interval;
  /** Includes warm-up bars before `visibleFrom` so long indicators are valid across the visible window. */
  candles: Candle[];
  /** Unix seconds of the first bar that belongs to the requested range. */
  visibleFrom: number;
  hasVolume: boolean;
  volumeNote?: VolumeNote;
  /** True when the venue cannot serve the full requested window (e.g. Kraken returns at most 720 bars). */
  truncated: boolean;
  currency: string;
  unit: Unit;
  source: SourceInfo;
  asOf: string;
  stale: boolean;
  ageSeconds: number;
}

export interface SearchResult {
  id: string;
  name: string;
  assetClass: AssetClass;
  exchange: string;
  country: string;
  provider: ProviderId;
  proxyFor?: ProxyTarget;
}

export interface SearchResponse {
  results: SearchResult[];
}
