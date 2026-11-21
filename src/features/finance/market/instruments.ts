import type { AssetClass, Instrument, ProviderId, ProxyTarget, RangeId, SourceInfo, Unit } from "./types";

export const DEFAULT_INSTRUMENTS: Instrument[] = [
  { id: "SPX", name: "S&P 500", assetClass: "index", currency: "USD", unit: "pts" },
  { id: "NDX", name: "Nasdaq 100", assetClass: "index", currency: "USD", unit: "pts" },
  { id: "AAPL", name: "Apple", assetClass: "stock", currency: "USD", unit: "share", exchange: "NASDAQ" },
  { id: "NVDA", name: "NVIDIA", assetClass: "stock", currency: "USD", unit: "share", exchange: "NASDAQ" },
  { id: "MSFT", name: "Microsoft", assetClass: "stock", currency: "USD", unit: "share", exchange: "NASDAQ" },
  { id: "TSLA", name: "Tesla", assetClass: "stock", currency: "USD", unit: "share", exchange: "NASDAQ" },
  { id: "XAUUSD", name: "Gold", assetClass: "metal", currency: "USD", unit: "ozt" },
  { id: "XAGUSD", name: "Silver", assetClass: "metal", currency: "USD", unit: "ozt" },
  { id: "DXY", name: "US Dollar Index", assetClass: "fx", currency: "USD", unit: "pts" },
  { id: "BTCUSD", name: "Bitcoin", assetClass: "crypto", currency: "USD", unit: "coin" },
  { id: "ETHUSD", name: "Ethereum", assetClass: "crypto", currency: "USD", unit: "coin" },
];

/** The four instruments on the market overview cards. */
export const OVERVIEW_IDS = ["SPX", "NDX", "XAUUSD", "BTCUSD"];

export const GLANCE_IDS = ["SPX", "XAUUSD", "DXY", "BTCUSD"] as const;
export const MAX_TODAY_PINS = 4;

export function cleanTodayPins(value: unknown, instruments: readonly Instrument[]): string[] {
  if (!Array.isArray(value)) return [];
  const ids = new Set(instruments.map((instrument) => instrument.id));
  return [...new Set(value.filter((id): id is string => typeof id === "string" && ids.has(id)))].slice(0, MAX_TODAY_PINS);
}

/** Built-in instruments whose feed symbol differs from the id. Spot metals and the ICE dollar index come straight from the feed, not from ETFs. */
const CNBC_SYMBOLS: Record<string, { feedSymbol: string; venue: string }> = {
  SPX: { feedSymbol: ".SPX", venue: "S&P Dow Jones Indices" },
  NDX: { feedSymbol: ".NDX", venue: "Nasdaq" },
  XAUUSD: { feedSymbol: "XAU=", venue: "Spot (OTC)" },
  XAGUSD: { feedSymbol: "XAG=", venue: "Spot (OTC)" },
  DXY: { feedSymbol: ".DXY", venue: "ICE" },
};

/** USD spot pairs served by Kraken. */
export const KRAKEN_PAIRS: Record<string, { pair: string; name: string }> = {
  BTCUSD: { pair: "XBTUSD", name: "Bitcoin" },
  ETHUSD: { pair: "ETHUSD", name: "Ethereum" },
  SOLUSD: { pair: "SOLUSD", name: "Solana" },
  XRPUSD: { pair: "XRPUSD", name: "XRP" },
  ADAUSD: { pair: "ADAUSD", name: "Cardano" },
  DOGEUSD: { pair: "XDGUSD", name: "Dogecoin" },
  LTCUSD: { pair: "LTCUSD", name: "Litecoin" },
  LINKUSD: { pair: "LINKUSD", name: "Chainlink" },
  DOTUSD: { pair: "DOTUSD", name: "Polkadot" },
  AVAXUSD: { pair: "AVAXUSD", name: "Avalanche" },
};

/** ETFs people use as stand-ins for a benchmark. They track it, with fees and a different price scale; they are not it. */
const PROXIES: Record<string, ProxyTarget> = {
  GLD: "gold",
  IAU: "gold",
  GLDM: "gold",
  SGOL: "gold",
  SLV: "silver",
  SIVR: "silver",
  UUP: "dollar",
  USDU: "dollar",
};

const ID_BY_FEED = new Map(Object.entries(CNBC_SYMBOLS).map(([id, x]) => [x.feedSymbol, id]));

/** Maps a provider symbol back to the built-in id when there is one (`.SPX` -> `SPX`). */
export function idForFeedSymbol(feedSymbol: string): string {
  return ID_BY_FEED.get(feedSymbol) ?? feedSymbol;
}

export function proxyTarget(id: string): ProxyTarget | undefined {
  return PROXIES[id.toUpperCase()];
}

const SYMBOL = /^[A-Z0-9.][A-Z0-9.\-=]{0,14}$/;

/** Upper-cases and validates a user-supplied id. Only this alphabet ever reaches a provider URL. */
export function normalizeId(raw: string): string | null {
  const id = raw.trim().toUpperCase();
  return SYMBOL.test(id) ? id : null;
}

export function isRange(value: string | null): value is RangeId {
  return value === "1D" || value === "1W" || value === "1M" || value === "3M" || value === "1Y" || value === "ALL";
}

export interface Resolved {
  id: string;
  provider: ProviderId;
  feedSymbol: string;
  venue: string | null;
  /** Known for built-ins; custom tickers learn their class from the quote. */
  known: Instrument | null;
}

export const SECTOR_IDS = ["XLB", "XLC", "XLE", "XLF", "XLI", "XLK", "XLP", "XLRE", "XLU", "XLV", "XLY"] as const;

const sectorEtfs: Instrument[] = SECTOR_IDS.map((id) => ({ id, name: id, assetClass: "etf", currency: "USD", unit: "share", exchange: "NYSE Arca" }));
const BY_ID = new Map([...DEFAULT_INSTRUMENTS, ...sectorEtfs].map((x) => [x.id, x]));

export function resolve(id: string): Resolved {
  const known = BY_ID.get(id) ?? null;
  const kraken = KRAKEN_PAIRS[id];
  if (kraken) {
    return { id, provider: "kraken", feedSymbol: kraken.pair, venue: "Kraken spot", known: known ?? { id, name: kraken.name, assetClass: "crypto", currency: "USD", unit: "coin" } };
  }
  const cnbc = CNBC_SYMBOLS[id];
  return { id, provider: "cnbc", feedSymbol: cnbc?.feedSymbol ?? id, venue: cnbc?.venue ?? known?.exchange ?? null, known };
}

export function unitFor(assetClass: AssetClass): Unit {
  return assetClass === "metal" ? "ozt" : assetClass === "crypto" ? "coin" : assetClass === "index" || assetClass === "fx" ? "pts" : "share";
}

const PROVIDER_LABEL: Record<ProviderId, string> = { cnbc: "CNBC", kraken: "Kraken", nasdaq: "Nasdaq" };

export function sourceInfo(provider: ProviderId, feedSymbol: string, venue: string | null): SourceInfo {
  return { provider, label: PROVIDER_LABEL[provider], venue: venue || PROVIDER_LABEL[provider], feedSymbol };
}

/** Markets with a daily session; everything else trades around the clock on weekdays or always. */
export function hasSession(assetClass: AssetClass): boolean {
  return assetClass === "index" || assetClass === "stock" || assetClass === "etf";
}
