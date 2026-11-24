import type { DayKey } from "@/lib/types";
import type { Position } from "./portfolio";

export type TradeKind = "buy" | "sell" | "dividend";
export const TRADE_KINDS: TradeKind[] = ["buy", "sell", "dividend"];

/** One entry in the investment ledger. Prices and amounts are in `currency`; `fxCzk` turns them into crowns. */
export interface PortfolioTrade {
  id: string;
  kind: TradeKind;
  /** Instrument id as the market API knows it, e.g. `AAPL`. */
  symbol: string;
  date: DayKey;
  /** Units bought or sold; 0 for a dividend. */
  quantity: number;
  /** Price per unit for a buy or sell; 0 for a dividend. */
  price: number;
  /** Gross dividend paid; 0 for a buy or sell. */
  amount: number;
  /** Commission on a trade, or tax withheld from a dividend. */
  fee: number;
  /** ISO 4217 code of the price, amount and fee. */
  currency: string;
  /** Crowns per one unit of `currency` on the day; left out when the rate is unknown. */
  fxCzk?: number;
  note?: string;
  createdAt: number;
}

export const MAX_TRADES = 2000;
export const BASE_CURRENCY = "CZK";
const EPSILON = 1e-9;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const CURRENCY_RE = /^[A-Z]{3}$/;
const SYMBOL_RE = /^[A-Z0-9.=^:\-_/]{1,24}$/i;

const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

/** Oldest first; same-day entries in the order they were written. */
export function sortTrades(trades: PortfolioTrade[]): PortfolioTrade[] {
  return [...trades].sort((a, b) => (a.date === b.date ? a.createdAt - b.createdAt : a.date < b.date ? -1 : 1));
}

/** Keeps only well-formed entries, so a hand-edited backup cannot break the math. */
export function cleanTrades(value: unknown): PortfolioTrade[] {
  if (!Array.isArray(value)) return [];
  const out: PortfolioTrade[] = [];
  const seen = new Set<string>();
  for (const raw of value) {
    const trade = cleanTrade(raw);
    if (!trade || seen.has(trade.id)) continue;
    seen.add(trade.id);
    out.push(trade);
    if (out.length >= MAX_TRADES) break;
  }
  return sortTrades(out);
}

export function cleanTrade(raw: unknown): PortfolioTrade | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== "string" || !r.id || r.id.length > 64) return null;
  if (r.kind !== "buy" && r.kind !== "sell" && r.kind !== "dividend") return null;
  if (typeof r.symbol !== "string" || !SYMBOL_RE.test(r.symbol)) return null;
  if (typeof r.date !== "string" || !DAY_RE.test(r.date) || Number.isNaN(Date.parse(r.date))) return null;
  if (typeof r.currency !== "string" || !CURRENCY_RE.test(r.currency)) return null;
  const fee = r.fee === undefined ? 0 : r.fee;
  if (!finite(fee) || fee < 0) return null;
  const trade: PortfolioTrade = { id: r.id, kind: r.kind, symbol: r.symbol, date: r.date, quantity: 0, price: 0, amount: 0, fee, currency: r.currency, createdAt: finite(r.createdAt) ? r.createdAt : 0 };
  if (r.kind === "dividend") {
    if (!finite(r.amount) || r.amount <= 0 || fee > r.amount) return null;
    trade.amount = r.amount;
  } else {
    if (!finite(r.quantity) || r.quantity <= 0 || !finite(r.price) || r.price < 0) return null;
    trade.quantity = r.quantity;
    trade.price = r.price;
  }
  if (r.currency === BASE_CURRENCY) trade.fxCzk = 1;
  else if (r.fxCzk !== undefined) {
    if (!finite(r.fxCzk) || r.fxCzk <= 0) return null;
    trade.fxCzk = r.fxCzk;
  }
  if (typeof r.note === "string" && r.note.trim()) trade.note = r.note.trim().slice(0, 200);
  return trade;
}

/** Money the trade moved, in its own currency: negative when it went into the market. */
export function tradeCash(trade: PortfolioTrade): number {
  if (trade.kind === "buy") return -(trade.quantity * trade.price + trade.fee);
  if (trade.kind === "sell") return trade.quantity * trade.price - trade.fee;
  return trade.amount - trade.fee;
}

/** Crowns per unit of the trade's currency: the stored rate, else today's, else none. */
export function tradeRate(trade: Pick<PortfolioTrade, "currency" | "fxCzk">, fxNow: Record<string, number | undefined>): number | null {
  if (trade.currency === BASE_CURRENCY) return 1;
  return trade.fxCzk ?? fxNow[trade.currency] ?? null;
}

export interface Holding {
  symbol: string;
  currency: string;
  quantity: number;
  /** Cost of the units still held, in the instrument currency (average-cost method). */
  cost: number;
  /** The same cost at the rates of the days the units were bought. */
  costCzk: number;
  realized: number;
  realizedCzk: number;
  dividends: number;
  dividendsCzk: number;
  fees: number;
  feesCzk: number;
  /** Trades whose rate was unknown and borrowed today's. */
  fxMissing: number;
  firstDate: DayKey;
}

const emptyHolding = (trade: PortfolioTrade): Holding => ({ symbol: trade.symbol, currency: trade.currency, quantity: 0, cost: 0, costCzk: 0, realized: 0, realizedCzk: 0, dividends: 0, dividendsCzk: 0, fees: 0, feesCzk: 0, fxMissing: 0, firstDate: trade.date });

/** Replays the ledger with average cost. A sell beyond what is held only sells what is held. */
export function replayHoldings(trades: PortfolioTrade[], fxNow: Record<string, number | undefined> = {}, upTo?: DayKey): Map<string, Holding> {
  const out = new Map<string, Holding>();
  for (const trade of sortTrades(trades)) {
    if (upTo && trade.date > upTo) break;
    const h = out.get(trade.symbol) ?? emptyHolding(trade);
    out.set(trade.symbol, h);
    const rate = tradeRate(trade, fxNow);
    if (trade.currency !== BASE_CURRENCY && trade.fxCzk === undefined) h.fxMissing += 1;
    const fx = rate ?? 0;
    h.fees += trade.fee;
    h.feesCzk += trade.fee * fx;
    if (trade.kind === "buy") {
      const outlay = trade.quantity * trade.price + trade.fee;
      h.quantity += trade.quantity;
      h.cost += outlay;
      h.costCzk += outlay * fx;
    } else if (trade.kind === "sell") {
      if (h.quantity <= EPSILON) continue;
      const sold = Math.min(trade.quantity, h.quantity);
      const share = sold / h.quantity;
      const proceeds = sold * trade.price - trade.fee;
      const cost = h.cost * share;
      const costCzk = h.costCzk * share;
      h.realized += proceeds - cost;
      h.realizedCzk += proceeds * fx - costCzk;
      h.quantity -= sold;
      h.cost -= cost;
      h.costCzk -= costCzk;
      if (h.quantity <= EPSILON) Object.assign(h, { quantity: 0, cost: 0, costCzk: 0 });
    } else {
      const net = trade.amount - trade.fee;
      h.dividends += net;
      h.dividendsCzk += net * fx;
    }
  }
  return out;
}

/** Units held of `symbol` after every entry up to and including `date`. */
export function heldOn(trades: PortfolioTrade[], symbol: string, date: DayKey, exceptId?: string): number {
  return replayHoldings(trades.filter((t) => t.symbol === symbol && t.id !== exceptId), {}, date).get(symbol)?.quantity ?? 0;
}

/** Whether the ledger never sells more than it holds at any point. */
export function ledgerIsConsistent(trades: PortfolioTrade[]): boolean {
  const held = new Map<string, number>();
  for (const trade of sortTrades(trades)) {
    if (trade.kind === "dividend") continue;
    const next = (held.get(trade.symbol) ?? 0) + (trade.kind === "buy" ? trade.quantity : -trade.quantity);
    if (next < -EPSILON * Math.max(1, trade.quantity)) return false;
    held.set(trade.symbol, Math.max(0, next));
  }
  return true;
}

/** The open holdings in the shape the watchlist, alerts and assistant already read. */
export function positionsFromTrades(trades: PortfolioTrade[]): Position[] {
  return [...replayHoldings(trades).values()]
    .filter((h) => h.quantity > EPSILON)
    .map((h) => ({ id: `pos-${h.symbol}`, symbol: h.symbol, quantity: h.quantity, avgCost: h.cost / h.quantity }));
}

/** Older versions stored bare positions: each becomes a buy on `date` with its rate unknown. */
export function tradesFromPositions(positions: Position[], date: DayKey, currencyOf: (symbol: string) => string | undefined, createdAt = 0): PortfolioTrade[] {
  return positions.map((p, i) => {
    const currency = currencyOf(p.symbol) ?? "USD";
    return { id: `open-${p.id}`, kind: "buy", symbol: p.symbol, date, quantity: p.quantity, price: p.avgCost, amount: 0, fee: 0, currency, ...(currency === BASE_CURRENCY ? { fxCzk: 1 } : {}), createdAt: createdAt + i };
  });
}

export interface HoldingRow extends Holding {
  price: number | null;
  /** Market value in crowns at today's price and rate. */
  valueCzk: number | null;
  /** valueCzk minus costCzk. */
  unrealizedCzk: number | null;
  /** The part of the gain the price moved, at today's rate. */
  priceEffectCzk: number | null;
  /** The part of the gain the crown moved. */
  currencyEffectCzk: number | null;
  weight: number;
}

export interface LedgerSummary {
  rows: HoldingRow[];
  /** Open holdings with a price, in crowns. */
  valueCzk: number;
  costCzk: number;
  unrealizedCzk: number;
  priceEffectCzk: number;
  currencyEffectCzk: number;
  realizedCzk: number;
  dividendsCzk: number;
  feesCzk: number;
  /** Everything ever put in: buy outlays including fees. */
  investedCzk: number;
  /** Everything taken out: sale proceeds and net dividends. */
  withdrawnCzk: number;
  /** Value plus withdrawals minus investments. */
  totalReturnCzk: number;
  totalReturnPct: number | null;
  /** Money-weighted annual return; null until it means something. */
  xirr: number | null;
  /** Holdings with no price or no rate, left out of the value. */
  unpriced: number;
  fxMissing: number;
}

/** Profit and loss of the whole ledger in crowns, with price and currency effects apart. */
export function summarizeLedger(
  trades: PortfolioTrade[],
  prices: Record<string, number | undefined>,
  fxNow: Record<string, number | undefined>,
  today: DayKey,
  /** The currency an instrument is quoted in, when it differs from the one it was bought in. */
  quotedIn: (symbol: string) => string | undefined = () => undefined,
): LedgerSummary {
  const holdings = [...replayHoldings(trades, fxNow).values()];
  const rateNow = (currency: string) => (currency === BASE_CURRENCY ? 1 : fxNow[currency]);
  const rows: HoldingRow[] = holdings.map((h) => {
    const price = prices[h.symbol];
    const rate = rateNow(quotedIn(h.symbol) ?? h.currency);
    const costRate = rateNow(h.currency);
    const open = h.quantity > EPSILON;
    if (!open) return { ...h, price: price ?? null, valueCzk: 0, unrealizedCzk: 0, priceEffectCzk: 0, currencyEffectCzk: 0, weight: 0 };
    if (price === undefined || !Number.isFinite(price) || rate === undefined || costRate === undefined) return { ...h, price: price ?? null, valueCzk: null, unrealizedCzk: null, priceEffectCzk: null, currencyEffectCzk: null, weight: 0 };
    const valueCzk = h.quantity * price * rate;
    return { ...h, price, valueCzk, unrealizedCzk: valueCzk - h.costCzk, priceEffectCzk: valueCzk - h.cost * costRate, currencyEffectCzk: h.cost * costRate - h.costCzk, weight: 0 };
  });
  const sum = (pick: (r: HoldingRow) => number | null) => rows.reduce((n, r) => n + (pick(r) ?? 0), 0);
  const valueCzk = sum((r) => r.valueCzk);
  for (const r of rows) r.weight = r.valueCzk && valueCzk > 0 ? r.valueCzk / valueCzk : 0;
  rows.sort((a, b) => (b.valueCzk ?? -1) - (a.valueCzk ?? -1) || a.symbol.localeCompare(b.symbol));

  let investedCzk = 0;
  let withdrawnCzk = 0;
  const flows: CashFlow[] = [];
  for (const trade of trades) {
    const rate = tradeRate(trade, fxNow);
    if (rate === null) continue;
    const cash = tradeCash(trade) * rate;
    if (cash < 0) investedCzk -= cash;
    else withdrawnCzk += cash;
    flows.push({ date: trade.date, amount: cash });
  }
  const priced = rows.filter((r) => r.quantity > EPSILON && r.valueCzk !== null);
  const openPricedCost = priced.reduce((n, r) => n + r.costCzk, 0);
  const unpriced = rows.filter((r) => r.quantity > EPSILON && r.valueCzk === null).length;
  // Holdings without a price count at cost, so a missing quote never reads as a total loss.
  const heldValue = valueCzk + sum((r) => (r.quantity > EPSILON && r.valueCzk === null ? r.costCzk : 0));
  const totalReturnCzk = heldValue + withdrawnCzk - investedCzk;
  if (heldValue > 0) flows.push({ date: today, amount: heldValue });
  return {
    rows,
    valueCzk,
    costCzk: openPricedCost,
    unrealizedCzk: sum((r) => (r.quantity > EPSILON ? r.unrealizedCzk : 0)),
    priceEffectCzk: sum((r) => (r.quantity > EPSILON ? r.priceEffectCzk : 0)),
    currencyEffectCzk: sum((r) => (r.quantity > EPSILON ? r.currencyEffectCzk : 0)),
    realizedCzk: sum((r) => r.realizedCzk),
    dividendsCzk: sum((r) => r.dividendsCzk),
    feesCzk: sum((r) => r.feesCzk),
    investedCzk,
    withdrawnCzk,
    totalReturnCzk,
    totalReturnPct: investedCzk > 0 ? (totalReturnCzk / investedCzk) * 100 : null,
    xirr: xirr(flows),
    unpriced,
    fxMissing: holdings.reduce((n, h) => n + h.fxMissing, 0),
  };
}

export interface CashFlow {
  date: DayKey;
  amount: number;
}

const yearsBetween = (a: DayKey, b: DayKey) => (Date.parse(b) - Date.parse(a)) / (365.25 * 86_400_000);

/** Annual internal rate of return of dated cash flows (bisection), or null when it is undefined or the span is under a month. */
export function xirr(flows: CashFlow[]): number | null {
  if (flows.length < 2 || !flows.some((f) => f.amount < 0) || !flows.some((f) => f.amount > 0)) return null;
  const sorted = [...flows].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const start = sorted[0].date;
  if (yearsBetween(start, sorted[sorted.length - 1].date) < 30 / 365.25) return null;
  const npv = (rate: number) => sorted.reduce((n, f) => n + f.amount / Math.pow(1 + rate, yearsBetween(start, f.date)), 0);
  let lo = -0.9999;
  let hi = 100;
  let fLo = npv(lo);
  if (!Number.isFinite(fLo) || fLo * npv(hi) > 0) return null;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    const fMid = npv(mid);
    if (Math.abs(fMid) < 1e-7) return mid;
    if (fLo * fMid < 0) hi = mid;
    else {
      lo = mid;
      fLo = fMid;
    }
  }
  return (lo + hi) / 2;
}

/** Net dividends in crowns per calendar month, oldest first. */
export function dividendsByMonth(trades: PortfolioTrade[], fxNow: Record<string, number | undefined>): { month: string; amountCzk: number }[] {
  const byMonth = new Map<string, number>();
  for (const trade of trades) {
    if (trade.kind !== "dividend") continue;
    const rate = tradeRate(trade, fxNow);
    if (rate === null) continue;
    const month = trade.date.slice(0, 7);
    byMonth.set(month, (byMonth.get(month) ?? 0) + (trade.amount - trade.fee) * rate);
  }
  return [...byMonth.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([month, amountCzk]) => ({ month, amountCzk }));
}

export interface Bar {
  /** Unix seconds at the start of the bar's UTC day. */
  time: number;
  close: number;
}

const dayStart = (day: DayKey) => Date.parse(`${day}T00:00:00Z`) / 1000;

/** Close of the last bar on or before `day`, or undefined when the series starts later. */
export function closeOn(bars: Bar[] | undefined, day: DayKey): number | undefined {
  if (!bars || bars.length === 0) return undefined;
  const t = dayStart(day) + 86_399;
  if (bars[0].time > t) return undefined;
  let lo = 0;
  let hi = bars.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (bars[mid].time <= t) lo = mid;
    else hi = mid - 1;
  }
  return bars[lo].close;
}

export interface SeriesPoint {
  date: DayKey;
  /** Holdings at that day's close and rate plus everything taken out so far, in crowns. */
  portfolio: number | null;
  /** The same crowns put into the benchmark on the same days. */
  benchmark: number | null;
  /** Cumulative buy outlays. */
  invested: number;
  /** Market value of what is still held, without the cash it paid back. */
  holdings: number | null;
}

export interface SeriesInput {
  trades: PortfolioTrade[];
  days: DayKey[];
  bars: Record<string, Bar[] | undefined>;
  /** Crowns per unit of currency on a day; `CZK` never asks. */
  fxOn: (currency: string, day: DayKey) => number | undefined;
  benchmark?: { symbol: string; currency: string };
  /** The currency an instrument's closes are in, when it differs from the trades'. */
  quotedIn?: (symbol: string) => string | undefined;
}

/**
 * Wealth over time: each day's holdings at the close plus the cash they paid back, against a shadow
 * portfolio that put every buy's crowns into the benchmark instead.
 */
export function portfolioSeries({ trades, days, bars, fxOn, benchmark, quotedIn }: SeriesInput): SeriesPoint[] {
  const sorted = sortTrades(trades);
  const rateOn = (currency: string, day: DayKey) => (currency === BASE_CURRENCY ? 1 : fxOn(currency, day));
  const held = new Map<string, { quantity: number; currency: string }>();
  let next = 0;
  let invested = 0;
  let withdrawn = 0;
  let units = 0;
  let benchmarkBroken = !benchmark;
  const out: SeriesPoint[] = [];
  for (const day of days) {
    while (next < sorted.length && sorted[next].date <= day) {
      const trade = sorted[next++];
      const rate = trade.fxCzk ?? rateOn(trade.currency, trade.date);
      const h = held.get(trade.symbol) ?? { quantity: 0, currency: quotedIn?.(trade.symbol) ?? trade.currency };
      held.set(trade.symbol, h);
      if (trade.kind === "buy") h.quantity += trade.quantity;
      else if (trade.kind === "sell") h.quantity = Math.max(0, h.quantity - trade.quantity);
      if (rate === undefined) continue;
      const cash = tradeCash(trade) * rate;
      if (cash < 0) {
        invested -= cash;
        if (benchmark && !benchmarkBroken) {
          const close = closeOn(bars[benchmark.symbol], trade.date);
          const fx = rateOn(benchmark.currency, trade.date);
          if (close === undefined || fx === undefined || close <= 0) benchmarkBroken = true;
          else units += -cash / (close * fx);
        }
      } else withdrawn += cash;
    }
    let value = withdrawn;
    let complete = true;
    for (const [symbol, h] of held) {
      if (h.quantity <= EPSILON) continue;
      const close = closeOn(bars[symbol], day);
      const fx = rateOn(h.currency, day);
      if (close === undefined || fx === undefined) {
        complete = false;
        break;
      }
      value += h.quantity * close * fx;
    }
    let bench: number | null = null;
    if (benchmark && !benchmarkBroken && invested > 0) {
      const close = closeOn(bars[benchmark.symbol], day);
      const fx = rateOn(benchmark.currency, day);
      bench = close === undefined || fx === undefined ? null : units * close * fx;
    }
    const known = complete && (invested > 0 || held.size > 0);
    out.push({ date: day, portfolio: known ? value : null, benchmark: bench, invested, holdings: known ? value - withdrawn : null });
  }
  return out;
}

/** Days to plot from `from` to `to`: daily up to about a year and a half, weekly beyond. */
export function seriesDays(from: DayKey, to: DayKey): DayKey[] {
  const start = dayStart(from);
  const end = dayStart(to);
  if (end < start) return [to];
  const span = (end - start) / 86_400;
  const step = span > 550 ? 7 : 1;
  const out: DayKey[] = [];
  for (let t = start; t < end; t += step * 86_400) out.push(new Date(t * 1000).toISOString().slice(0, 10));
  out.push(to);
  return out;
}
