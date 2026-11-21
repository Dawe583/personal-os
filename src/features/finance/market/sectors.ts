import { SECTOR_IDS } from "./instruments";
import { newYorkDate } from "./normalize";
import type { MarketQuote } from "./types";

/** Rank only reported moves from the same U.S. trading date. Failed or old quotes stay out of the breadth counts. */
export function sectorSnapshot(quotes: Partial<Record<string, MarketQuote>>, failedIds: ReadonlySet<string>, unreachable: boolean) {
  const rows = SECTOR_IDS.map((id) => {
    const quote = quotes[id];
    const day = quote?.sessionDate ? Date.parse(quote.sessionDate) / 1000 : quote ? newYorkDate(Date.parse(quote.asOf)) : null;
    const usable = !unreachable && !failedIds.has(id) && !quote?.stale && quote?.changeBasis === "previousClose" && quote.previousClose !== null && Number.isFinite(quote.changePct);
    return { id, quote, day, usable };
  });
  const session = rows.reduce<number | null>((latest, row) => row.usable && row.day !== null && (latest === null || row.day > latest) ? row.day : latest, null);
  const changes = rows.map(({ id, quote, usable, day }) => ({ id, quote, change: quote && usable && day !== null && day === session ? quote.changePct : null }));
  changes.sort((a, b) => {
    if (a.change !== null && b.change !== null) return b.change - a.change;
    return Number(b.change !== null) - Number(a.change !== null);
  });
  const up = changes.filter((row) => row.change !== null && row.change > 0).length;
  const down = changes.filter((row) => row.change !== null && row.change < 0).length;
  const flat = changes.filter((row) => row.change === 0).length;
  return { changes, up, down, flat, session };
}
