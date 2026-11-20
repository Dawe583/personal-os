import { addDays } from "./dates";
import type { DayKey, Priority } from "./types";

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

export interface ParsedCapture {
  title: string;
  priority: Priority;
  due?: DayKey;
  tags: string[];
}

const DUE_WORDS: Record<string, number> = { today: 0, dnes: 0, tomorrow: 1, zitra: 1, "zítra": 1 };

/**
 * Reads `+ Buy wallet !p1 #personal tomorrow`: `!p1`-`!p3` (or `!`, `!!`, `!!!`) set the priority with p1 the
 * highest, `#tag` collects tags and a trailing today/tomorrow (dnes/zítra) sets the due day. The rest is the title.
 */
export function parseCapture(text: string, today: DayKey): ParsedCapture {
  let priority: Priority = 0;
  let due: DayKey | undefined;
  const tags: string[] = [];
  const words = text.trim().split(/\s+/).filter(Boolean);
  const last = words.at(-1)?.toLocaleLowerCase();
  if (words.length > 1 && last !== undefined && last in DUE_WORDS) {
    due = addDays(today, DUE_WORDS[last]);
    words.pop();
  }
  const title = words
    .filter((word) => {
      const p = /^!p([1-3])$/i.exec(word);
      if (p) {
        priority = (4 - Number(p[1])) as Priority;
        return false;
      }
      if (/^!{1,3}$/.test(word)) {
        priority = word.length as Priority;
        return false;
      }
      const tag = /^#([\p{L}\d_-]+)$/u.exec(word);
      if (tag) {
        const name = tag[1].toLocaleLowerCase();
        if (!tags.includes(name)) tags.push(name);
        return false;
      }
      return true;
    })
    .join(" ");
  return { title, priority, due, tags };
}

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
