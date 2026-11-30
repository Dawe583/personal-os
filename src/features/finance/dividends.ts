import type { DayKey } from "@/lib/types";
import { BASE_CURRENCY, tradeRate, type PortfolioTrade } from "./ledger";

/** Dividend income math over the trade ledger. Pure logic, no UI. */

/** Flat Czech withholding rate on dividends (§ 36 zákona o daních z příjmů). */
export const CZ_WITHHOLDING = 0.15;

export interface DividendEvent {
  symbol: string;
  date: DayKey;
  /** Gross dividend in the payment currency. */
  amount: number;
  /** Tax already withheld at source, in the payment currency. */
  withheld: number;
  currency: string;
  /** Gross converted to crowns at the day's rate; null when the rate is unknown. */
  grossCzk: number | null;
  /** `amount - withheld` in crowns; null with `grossCzk`. */
  netCzk: number | null;
}

export interface DividendSymbolRow {
  symbol: string;
  grossCzk: number;
  netCzk: number;
  /** Trailing-12-month gross in crowns. */
  trailingCzk: number;
  /** Flat 15 % tax estimate on the trailing gross. */
  estimatedTaxCzk: number;
  /** Trailing gross ÷ cost basis of what is still held; null without cost or holding. */
  yieldOnCost: number | null;
  /** Trailing gross ÷ current market value; null without a price. */
  yieldOnValue: number | null;
}

export interface DividendSummary {
  events: DividendEvent[];
  /** All-time net (after recorded withholding) in crowns. */
  totalNetCzk: number;
  /** Trailing 12 months, gross and net in crowns. */
  trailingGrossCzk: number;
  trailingNetCzk: number;
  /** Flat 15 % Czech tax estimate on the trailing gross. */
  estimatedTaxCzk: number;
  /** Portfolio-level trailing gross ÷ open cost basis; null without cost. */
  yieldOnCost: number | null;
  /** Portfolio-level trailing gross ÷ current value; null without priced holdings. */
  yieldOnValue: number | null;
  /** Last 12 calendar months, oldest first; `month` is `YYYY-MM`. */
  byMonth: { month: string; grossCzk: number; netCzk: number }[];
  /** Calendar quarters with payouts, oldest first; `quarter` is `YYYY-Qn`. */
  byQuarter: { quarter: string; grossCzk: number; netCzk: number }[];
  bySymbol: DividendSymbolRow[];
}

/** Converts dividend ledger entries into events priced in crowns at each day's rate. */
export function dividendEvents(trades: PortfolioTrade[], fxNow: Record<string, number | undefined>): DividendEvent[] {
  const out: DividendEvent[] = [];
  for (const trade of trades) {
    if (trade.kind !== "dividend" || !(trade.amount > 0)) continue;
    const rate = tradeRate(trade, fxNow);
    out.push({
      symbol: trade.symbol,
      date: trade.date,
      amount: trade.amount,
      withheld: Math.max(0, trade.fee || 0),
      currency: trade.currency,
      grossCzk: rate === null ? null : trade.amount * rate,
      netCzk: rate === null ? null : (trade.amount - Math.max(0, trade.fee || 0)) * rate,
    });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

const quarterOf = (date: DayKey) => `${date.slice(0, 4)}-Q${Math.floor((Number(date.slice(5, 7)) - 1) / 3) + 1}`;

/**
 * Dividend income picture. `costCzk(symbol)` / `valueCzk(symbol)` come from the
 * ledger summary so yield-on-cost and yield read against what is still held.
 */
export function dividendSummary(
  trades: PortfolioTrade[],
  fxNow: Record<string, number | undefined>,
  costCzk: (symbol: string) => number | null,
  valueCzk: (symbol: string) => number | null,
  today: DayKey,
): DividendSummary {
  const events = dividendEvents(trades, fxNow);
  const cutoff = `${Number(today.slice(0, 4)) - 1}-${today.slice(5)}`;

  const bySymbol = new Map<string, { gross: number; net: number; trailing: number }>();
  const byQuarter = new Map<string, { grossCzk: number; netCzk: number }>();
  const monthMap = new Map<string, { grossCzk: number; netCzk: number }>();
  let totalNet = 0;
  let trailingGross = 0;
  let trailingNet = 0;

  for (const e of events) {
    const gross = e.grossCzk ?? 0;
    const net = e.netCzk ?? 0;
    totalNet += net;
    const row = bySymbol.get(e.symbol) ?? { gross: 0, net: 0, trailing: 0 };
    row.gross += gross;
    row.net += net;
    bySymbol.set(e.symbol, row);
    if (e.date >= cutoff) {
      row.trailing += gross;
      trailingGross += gross;
      trailingNet += net;
    }
    const q = byQuarter.get(quarterOf(e.date)) ?? { grossCzk: 0, netCzk: 0 };
    q.grossCzk += gross;
    q.netCzk += net;
    byQuarter.set(quarterOf(e.date), q);
    const m = monthMap.get(e.date.slice(0, 7)) ?? { grossCzk: 0, netCzk: 0 };
    m.grossCzk += gross;
    m.netCzk += net;
    monthMap.set(e.date.slice(0, 7), m);
  }

  // Twelve calendar months ending today, zeros included, so the chart keeps its shape.
  const byMonth: { month: string; grossCzk: number; netCzk: number }[] = [];
  {
    const d = new Date(`${today}T12:00:00Z`);
    for (let i = 11; i >= 0; i--) {
      const m = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1)).toISOString().slice(0, 7);
      byMonth.push({ month: m, ...(monthMap.get(m) ?? { grossCzk: 0, netCzk: 0 }) });
    }
  }

  const symbolRows: DividendSymbolRow[] = [...bySymbol.entries()]
    .map(([symbol, r]) => {
      const cost = costCzk(symbol);
      const value = valueCzk(symbol);
      return {
        symbol,
        grossCzk: r.gross,
        netCzk: r.net,
        trailingCzk: r.trailing,
        estimatedTaxCzk: r.trailing * CZ_WITHHOLDING,
        yieldOnCost: cost && cost > 0 ? r.trailing / cost : null,
        yieldOnValue: value && value > 0 ? r.trailing / value : null,
      };
    })
    .sort((a, b) => b.trailingCzk - a.trailingCzk);

  const heldCost = symbolRows.reduce((n, r) => n + (costCzk(r.symbol) ?? 0), 0);
  const heldValue = symbolRows.reduce((n, r) => n + (valueCzk(r.symbol) ?? 0), 0);

  return {
    events,
    totalNetCzk: totalNet,
    trailingGrossCzk: trailingGross,
    trailingNetCzk: trailingNet,
    estimatedTaxCzk: trailingGross * CZ_WITHHOLDING,
    yieldOnCost: heldCost > 0 ? trailingGross / heldCost : null,
    yieldOnValue: heldValue > 0 ? trailingGross / heldValue : null,
    byMonth,
    byQuarter: [...byQuarter.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([quarter, r]) => ({ quarter, ...r })),
    bySymbol: symbolRows,
  };
}
