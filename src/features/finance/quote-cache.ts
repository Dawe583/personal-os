import { normalizeId } from "./market/instruments";
import type { MarketQuote } from "./market/types";

export const TODAY_QUOTES_KEY = "personal-os:today-quotes:v1";
const MAX_SAVED_QUOTES = 48;
const FRESH_MS = 5 * 60_000;
const FUTURE_TOLERANCE_MS = 60_000;

export type GlanceQuote = Pick<MarketQuote, "id" | "price" | "changePct" | "changeBasis" | "currency" | "asOf" | "spark">;

export function isFreshQuote(quote: Pick<MarketQuote, "asOf" | "stale" | "ageSeconds">, now: number): boolean {
  const age = now - Date.parse(quote.asOf);
  return !quote.stale && age >= -FUTURE_TOLERANCE_MS && age <= FRESH_MS && quote.ageSeconds * 1000 <= FRESH_MS;
}

export function newerQuote<T extends GlanceQuote>(previous: T | undefined, next: T): T {
  return previous && Date.parse(previous.asOf) > Date.parse(next.asOf) ? previous : next;
}

export function cleanGlanceQuotes(raw: unknown): Record<string, GlanceQuote> {
  if (!Array.isArray(raw)) return {};
  const cleaned = new Map<string, GlanceQuote>();
  for (const value of raw.slice(0, MAX_SAVED_QUOTES)) {
    if (!value || typeof value !== "object") continue;
    const { id, price, changePct, changeBasis, currency, asOf, spark } = value as Partial<GlanceQuote>;
    if (typeof id !== "string" || normalizeId(id) !== id || typeof price !== "number" || !Number.isFinite(price) ||
      typeof changePct !== "number" || !Number.isFinite(changePct) || (changeBasis !== "24h" && changeBasis !== "previousClose") ||
      typeof currency !== "string" || !/^[A-Z]{3}$/.test(currency) || typeof asOf !== "string" || !Number.isFinite(Date.parse(asOf))) continue;
    const quote = { id, price, changePct, changeBasis, currency, asOf, spark: Array.isArray(spark) ? spark.filter(Number.isFinite).slice(-64) : [] };
    cleaned.set(id, newerQuote(cleaned.get(id), quote));
  }
  return Object.fromEntries(cleaned);
}

export function readGlanceQuotes() {
  try {
    return cleanGlanceQuotes(JSON.parse(localStorage.getItem(TODAY_QUOTES_KEY) ?? "null"));
  } catch {
    return {};
  }
}

export function rememberGlanceQuotes(quotes: GlanceQuote[]) {
  if (quotes.length === 0) return;
  try {
    const stored = readGlanceQuotes();
    for (const quote of Object.values(cleanGlanceQuotes(quotes))) stored[quote.id] = newerQuote(stored[quote.id], quote);
    const entries = Object.values(stored).sort((a, b) => Date.parse(b.asOf) - Date.parse(a.asOf)).slice(0, MAX_SAVED_QUOTES);
    localStorage.setItem(TODAY_QUOTES_KEY, JSON.stringify(entries));
  } catch {
    // Finance and planning still work without access to the last-known quote cache.
  }
}
