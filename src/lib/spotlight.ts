/** Spotlight quick modes: a leading character scopes the whole query. */
export type SpotlightMode = "search" | "task" | "finance" | "note" | "command" | "assistant";

export const SPOTLIGHT_PREFIXES = { "+": "task", $: "finance", "/": "note", ">": "command", "?": "assistant" } as const satisfies Record<string, SpotlightMode>;
export type SpotlightPrefix = keyof typeof SPOTLIGHT_PREFIXES;

export function parseSpotlight(input: string): { mode: SpotlightMode; prefix: SpotlightPrefix | null; query: string } {
  const text = input.trimStart();
  const first = text[0];
  if (first && first in SPOTLIGHT_PREFIXES) {
    const prefix = first as SpotlightPrefix;
    return { mode: SPOTLIGHT_PREFIXES[prefix], prefix, query: text.slice(1).trim() };
  }
  return { mode: "search", prefix: null, query: text.trim() };
}

export { parseCapture, type ParsedCapture } from "./capture";

/** Tickers Spotlight can jump to. Names are fallbacks; the Finance module's own labels win when present. */
export const MARKETS: { symbol: string; name: string; aliases: string[] }[] = [
  { symbol: "SPX", name: "S&P 500", aliases: ["sp500", "spy", "stocks"] },
  { symbol: "NDX", name: "Nasdaq 100", aliases: ["nasdaq", "qqq", "stocks"] },
  { symbol: "XAUUSD", name: "Gold", aliases: ["xau", "zlato"] },
  { symbol: "XAGUSD", name: "Silver", aliases: ["xag", "stribro", "stříbro"] },
  { symbol: "DXY", name: "US Dollar Index", aliases: ["dollar", "usd", "dolar"] },
  { symbol: "BTCUSD", name: "Bitcoin", aliases: ["btc"] },
  { symbol: "ETHUSD", name: "Ethereum", aliases: ["eth"] },
];

export interface MarketHit {
  symbol: string;
  name: string;
}

/** Built-in tickers first, then the user's own (`extra`), filtered by symbol, name or alias. */
export function searchMarkets(query: string, extra: MarketHit[] = []): MarketHit[] {
  const q = query.trim().toLocaleLowerCase();
  const known = new Set(MARKETS.map((m) => m.symbol));
  const all = [...MARKETS, ...extra.filter((m) => !known.has(m.symbol)).map((m) => ({ ...m, aliases: [] as string[] }))];
  return all.filter((m) => !q || [m.symbol, m.name, ...m.aliases].some((s) => s.toLocaleLowerCase().includes(q))).map(({ symbol, name }) => ({ symbol, name }));
}
