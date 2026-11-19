/**
 * Finance integration boundary.
 *
 * The Finance module will be powered by OpenTerminal (https://github.com/ErTasselli/OpenTerminal).
 * Until its data layer is ported, the module embeds the user's own OpenTerminal deployment and shows the
 * planned watchlist. A port only has to implement `MarketDataProvider`; the UI reads nothing else.
 */

export type AssetClass = "index" | "stock" | "metal" | "fx" | "crypto";

export interface Instrument {
  symbol: string;
  name: string;
  assetClass: AssetClass;
  currency: string;
}

export interface Quote {
  symbol: string;
  price: number;
  /** Change against the previous close, as a fraction (0.012 = +1.2 %). */
  change: number;
  asOf: string;
}

export interface Candle {
  time: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

export type Timeframe = "1h" | "4h" | "1d" | "1w";

export interface MarketDataProvider {
  id: string;
  getQuotes(symbols: string[]): Promise<Quote[]>;
  getCandles(symbol: string, timeframe: Timeframe, limit: number): Promise<Candle[]>;
}

export const DEFAULT_WATCHLIST: Instrument[] = [
  { symbol: "SPX", name: "S&P 500", assetClass: "index", currency: "USD" },
  { symbol: "NDX", name: "Nasdaq 100", assetClass: "index", currency: "USD" },
  { symbol: "XAUUSD", name: "Gold", assetClass: "metal", currency: "USD" },
  { symbol: "XAGUSD", name: "Silver", assetClass: "metal", currency: "USD" },
  { symbol: "DXY", name: "US Dollar Index", assetClass: "fx", currency: "USD" },
  { symbol: "BTCUSD", name: "Bitcoin", assetClass: "crypto", currency: "USD" },
  { symbol: "ETHUSD", name: "Ethereum", assetClass: "crypto", currency: "USD" },
];

export const PLANNED_INDICATORS = ["RSI", "MACD", "EMA 20/50/200", "SMA", "Bollinger Bands", "VWAP", "ATR", "Stochastic", "Ichimoku", "Volume"];

/** No provider is wired yet; the UI shows the watchlist without prices rather than inventing them. */
export const marketData: MarketDataProvider | null = null;

export function normalizeUrl(input: string): string | null {
  const value = input.trim();
  if (!value) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
    return url.protocol === "https:" || url.hostname === "localhost" ? url.toString() : null;
  } catch {
    return null;
  }
}
