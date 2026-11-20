import { normalizeId } from "./market/instruments";

/** Holdings and price alerts. Pure logic; `portfolioState.ts` persists it in the browser. */

export interface Position {
  id: string;
  /** Instrument id as the market API knows it, e.g. `AAPL`, `XAUUSD`. */
  symbol: string;
  quantity: number;
  /** Average price paid per unit, in the instrument's currency. */
  avgCost: number;
}

export type AlertDirection = "above" | "below";

export interface PriceAlert {
  id: string;
  symbol: string;
  direction: AlertDirection;
  target: number;
  createdAt: number;
  /** Set once the price crossed the target; a triggered alert stays quiet until it is re-armed. */
  triggeredAt: number | null;
  triggeredPrice: number | null;
}

export const MAX_POSITIONS = 60;
export const MAX_ALERTS = 60;

type PricePoint = { price: number; change?: number; stale?: boolean };

export interface PositionRow extends Position {
  /** Null while the instrument has no live quote. */
  price: number | null;
  value: number | null;
  cost: number;
  pnl: number | null;
  /** Percent, 1.2 = +1.2 %. Null without a quote or with a zero cost basis. */
  pnlPct: number | null;
  dayChange: number | null;
  /** Share of the priced portfolio value, 0 to 1. */
  weight: number;
}

export interface PortfolioSummary {
  rows: PositionRow[];
  /** Totals cover priced positions only, so value and cost always describe the same holdings. */
  value: number;
  cost: number;
  pnl: number;
  pnlPct: number | null;
  dayChange: number;
  priced: number;
}

const positive = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;

/** Accepts `1 234,56` and `1,234.56` style input. Returns null for anything that is not a positive number. */
export function parseAmount(text: string): number | null {
  let s = text.trim().replace(/[\s\u00a0\u202f']/g, "");
  if (!s) return null;
  const comma = s.lastIndexOf(",");
  const dot = s.lastIndexOf(".");
  if (comma >= 0 && dot >= 0) s = comma > dot ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  else if (comma >= 0) s = s.split(",").length === 2 ? s.replace(",", ".") : s.replace(/,/g, "");
  if (!/^\d*\.?\d+$/.test(s)) return null;
  const n = Number(s);
  return positive(n) ? n : null;
}

export function computePortfolio(positions: Position[], quotes: Record<string, PricePoint | undefined>): PortfolioSummary {
  const base = positions.map((p) => {
    const quote = quotes[p.symbol];
    const price = quote && Number.isFinite(quote.price) ? quote.price : null;
    const cost = p.quantity * p.avgCost;
    const value = price === null ? null : p.quantity * price;
    return {
      ...p,
      price,
      value,
      cost,
      pnl: value === null ? null : value - cost,
      pnlPct: value === null || cost <= 0 ? null : (value / cost - 1) * 100,
      dayChange: price === null || quote?.change === undefined || !Number.isFinite(quote.change) ? null : p.quantity * quote.change,
    };
  });
  const priced = base.filter((r) => r.value !== null);
  const value = priced.reduce((sum, r) => sum + r.value!, 0);
  const cost = priced.reduce((sum, r) => sum + r.cost, 0);
  return {
    rows: base.map((r) => ({ ...r, weight: r.value !== null && value > 0 ? r.value / value : 0 })).sort((a, b) => (b.value ?? -1) - (a.value ?? -1)),
    value,
    cost,
    pnl: value - cost,
    pnlPct: cost > 0 ? (value / cost - 1) * 100 : null,
    dayChange: priced.reduce((sum, r) => sum + (r.dayChange ?? 0), 0),
    priced: priced.length,
  };
}

/** Buying more of a held instrument keeps one position with a quantity-weighted average cost. */
export function mergePosition(positions: Position[], incoming: Position): Position[] {
  const held = positions.find((p) => p.symbol === incoming.symbol && p.id !== incoming.id);
  if (!held) return positions.some((p) => p.id === incoming.id) ? positions.map((p) => (p.id === incoming.id ? incoming : p)) : [...positions, incoming];
  const quantity = held.quantity + incoming.quantity;
  const merged: Position = { ...held, quantity, avgCost: (held.quantity * held.avgCost + incoming.quantity * incoming.avgCost) / quantity };
  return positions.filter((p) => p.id !== incoming.id).map((p) => (p.id === held.id ? merged : p));
}

export const alertHit = (alert: Pick<PriceAlert, "direction" | "target">, price: number): boolean => (alert.direction === "above" ? price >= alert.target : price <= alert.target);

/** Armed alerts whose target the latest price has reached. A stale quote never fires an alert. */
export function dueAlerts(alerts: PriceAlert[], quotes: Record<string, PricePoint | undefined>): { alert: PriceAlert; price: number }[] {
  return alerts.flatMap((alert) => {
    const quote = quotes[alert.symbol];
    const price = quote?.stale ? undefined : quote?.price;
    return alert.triggeredAt === null && typeof price === "number" && Number.isFinite(price) && alertHit(alert, price) ? [{ alert, price }] : [];
  });
}

/* ---------- Stored data is untrusted input ---------- */

export function cleanPositions(value: unknown): Position[] {
  if (!Array.isArray(value)) return [];
  const out: Position[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== "object") continue;
    const x = raw as Record<string, unknown>;
    const symbol = typeof x.symbol === "string" ? normalizeId(x.symbol) : null;
    if (!symbol || typeof x.id !== "string" || !x.id || !positive(x.quantity) || !positive(x.avgCost) || out.some((p) => p.id === x.id || p.symbol === symbol)) continue;
    out.push({ id: x.id, symbol, quantity: x.quantity, avgCost: x.avgCost });
    if (out.length >= MAX_POSITIONS) break;
  }
  return out;
}

export function cleanAlerts(value: unknown): PriceAlert[] {
  if (!Array.isArray(value)) return [];
  const out: PriceAlert[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== "object") continue;
    const x = raw as Record<string, unknown>;
    const symbol = typeof x.symbol === "string" ? normalizeId(x.symbol) : null;
    if (!symbol || typeof x.id !== "string" || !x.id || !positive(x.target) || (x.direction !== "above" && x.direction !== "below") || out.some((a) => a.id === x.id)) continue;
    const triggeredAt = positive(x.triggeredAt) ? x.triggeredAt : null;
    out.push({
      id: x.id,
      symbol,
      direction: x.direction,
      target: x.target,
      createdAt: positive(x.createdAt) ? x.createdAt : 0,
      triggeredAt,
      triggeredPrice: triggeredAt !== null && positive(x.triggeredPrice) ? x.triggeredPrice : null,
    });
    if (out.length >= MAX_ALERTS) break;
  }
  return out;
}
