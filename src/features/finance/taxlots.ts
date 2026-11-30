import type { DayKey } from "@/lib/types";
import { addMonthsClamped, diffDays } from "@/lib/dates";
import { sortTrades, tradeRate, type PortfolioTrade } from "./ledger";

/**
 * Czech capital-gains math on the trade ledger, all in crowns.
 *
 * § 4 ZDP (zákon o daních z příjmů) for securities:
 * - Income is exempt when the instrument was held at least 3 years (`časový test`).
 * - Income up to 100 000 Kč of gross proceeds per calendar year is exempt;
 *   crossing the limit makes every crown of that year's proceeds taxable.
 * - Taxable gains are taxed 15 %, 23 % above the higher-rate base.
 */
export const TIME_TEST_MONTHS = 36;
export const EXEMPT_PROCEEDS_CZK = 100_000;
/** CZK base where the 23 % band starts (36× the 2025 average wage). */
export const HIGH_TAX_BASE_CZK = 1_676_052;
export const TAX_LOW = 0.15;
export const TAX_HIGH = 0.23;

const EPSILON = 1e-9;
const yearOf = (date: DayKey) => Number(date.slice(0, 4));

/** Day on which a lot bought on `date` passes the 3-year time test. */
export function unlockDateOf(date: DayKey): DayKey {
  return addMonthsClamped(date, TIME_TEST_MONTHS);
}

/** One buy (or the unsold remainder of one), with its cost in crowns. */
export interface TaxLot {
  id: string;
  symbol: string;
  buyDate: DayKey;
  quantity: number;
  /** Remaining cost basis in crowns, including the buy fee. */
  costCzk: number;
  costPerUnitCzk: number;
  /** Day the lot becomes tax-free under the 3-year test. */
  unlockDate: DayKey;
  /** Crowns per unit of currency that priced the cost. */
  rate: number;
  fxEstimated: boolean;
}

/** A sell split across the lots it consumed. */
export interface ClosedLot {
  sellId: string;
  lotId: string;
  symbol: string;
  buyDate: DayKey;
  sellDate: DayKey;
  quantity: number;
  /** Sold units × sell price − fee share, in crowns. */
  proceedsCzk: number;
  costCzk: number;
  gainCzk: number;
  /** True when the 3-year test exempts this part of the sale. */
  exempt: boolean;
  unlockDate: DayKey;
  daysHeld: number;
}

export interface TaxYear {
  year: number;
  /** Gross proceeds of sales that were not time-test exempt. */
  proceedsCzk: number;
  /** Whether the 100 000 Kč limit was crossed — then all proceeds are taxable. */
  overLimit: boolean;
  /** Non-exempt realized gain (can be negative: a tax loss). */
  taxableGainCzk: number;
  exemptGainCzk: number;
  /** Estimated tax at 15 % / 23 %, on positive gains only. */
  estimatedTaxCzk: number;
  closes: ClosedLot[];
}

export interface TaxReport {
  open: TaxLot[];
  closed: ClosedLot[];
  /** Trades whose crown rate was unknown and borrowed today's. */
  fxMissing: number;
}

/** Replays the ledger into open FIFO lots and closed parts of sells, costs in crowns. */
export function buildTaxReport(trades: PortfolioTrade[], fxNow: Record<string, number | undefined> = {}): TaxReport {
  const open = new Map<string, TaxLot[]>();
  const closed: ClosedLot[] = [];
  let fxMissing = 0;
  const lotsOf = (symbol: string) => {
    let list = open.get(symbol);
    if (!list) open.set(symbol, (list = []));
    return list;
  };
  for (const trade of sortTrades(trades)) {
    const rate = tradeRate(trade, fxNow);
    const fx = rate ?? 0;
    const fxEstimated = trade.currency !== "CZK" && trade.fxCzk === undefined && rate !== null;
    if (rate === null) fxMissing += 1;
    if (trade.kind === "buy") {
      const costCzk = (trade.quantity * trade.price + trade.fee) * fx;
      lotsOf(trade.symbol).push({
        id: trade.id,
        symbol: trade.symbol,
        buyDate: trade.date,
        quantity: trade.quantity,
        costCzk,
        costPerUnitCzk: trade.quantity > 0 ? costCzk / trade.quantity : 0,
        unlockDate: unlockDateOf(trade.date),
        rate: fx,
        fxEstimated,
      });
    } else if (trade.kind === "sell") {
      const lots = lotsOf(trade.symbol);
      let left = trade.quantity;
      for (const lot of lots) {
        if (left <= EPSILON) break;
        const sold = Math.min(left, lot.quantity);
        const share = sold / trade.quantity;
        const proceedsCzk = (sold * trade.price - trade.fee * share) * fx;
        const costCzk = lot.costPerUnitCzk * sold;
        closed.push({
          sellId: trade.id,
          lotId: lot.id,
          symbol: trade.symbol,
          buyDate: lot.buyDate,
          sellDate: trade.date,
          quantity: sold,
          proceedsCzk,
          costCzk,
          gainCzk: proceedsCzk - costCzk,
          exempt: trade.date >= lot.unlockDate,
          unlockDate: lot.unlockDate,
          daysHeld: diffDays(trade.date, lot.buyDate),
        });
        lot.quantity -= sold;
        lot.costCzk -= costCzk;
        left -= sold;
      }
      open.set(trade.symbol, lots.filter((l) => l.quantity > EPSILON));
    }
  }
  const openLots = [...open.values()].flat().sort((a, b) => a.unlockDate.localeCompare(b.unlockDate));
  return { open: openLots, closed, fxMissing };
}

/** Estimated tax on a positive taxable gain at the two Czech bands. */
export function estimateTaxCzk(gainCzk: number, baseCzk = HIGH_TAX_BASE_CZK): number {
  if (gainCzk <= 0) return 0;
  const low = Math.min(gainCzk, baseCzk) * TAX_LOW;
  const high = Math.max(0, gainCzk - baseCzk) * TAX_HIGH;
  return low + high;
}

/** Per-calendar-year tax picture; `null` fields while under the 100 000 Kč limit. */
export function taxYear(report: TaxReport, year: number): TaxYear {
  const closes = report.closed.filter((c) => yearOf(c.sellDate) === year);
  const taxable = closes.filter((c) => !c.exempt);
  const proceedsCzk = taxable.reduce((n, c) => n + c.proceedsCzk, 0);
  const overLimit = proceedsCzk > EXEMPT_PROCEEDS_CZK;
  const taxableGainCzk = overLimit ? taxable.reduce((n, c) => n + c.gainCzk, 0) : 0;
  return {
    year,
    proceedsCzk,
    overLimit,
    taxableGainCzk,
    exemptGainCzk: closes.filter((c) => c.exempt).reduce((n, c) => n + c.gainCzk, 0),
    estimatedTaxCzk: estimateTaxCzk(taxableGainCzk),
    closes,
  };
}

/** Every year a taxable or exempt sale touched, newest first. */
export function taxYears(report: TaxReport): number[] {
  return [...new Set(report.closed.map((c) => yearOf(c.sellDate)))].sort((a, b) => b - a);
}

/** Open lots whose 3-year test unlocks within `days` of `today` (or already did). */
export function unlockingLots(open: TaxLot[], today: DayKey, days: number): (TaxLot & { daysLeft: number })[] {
  return open
    .map((lot) => ({ ...lot, daysLeft: diffDays(lot.unlockDate, today) }))
    .filter((lot) => lot.daysLeft <= days)
    .sort((a, b) => a.daysLeft - b.daysLeft || a.unlockDate.localeCompare(b.unlockDate));
}

/**
 * Open lots trading under cost: candidates for tax-loss harvesting in a year
 * where the 100 000 Kč limit is already crossed. `pricesCzk` is the crown value
 * of one unit today.
 */
export function harvestCandidates(open: TaxLot[], pricesCzk: Record<string, number | undefined>, today: DayKey): (TaxLot & { lossCzk: number; daysLeft: number })[] {
  return open
    .map((lot) => {
      const price = pricesCzk[lot.symbol];
      const lossCzk = price === undefined ? 0 : lot.quantity * price - lot.costCzk;
      return { ...lot, lossCzk, daysLeft: diffDays(lot.unlockDate, today) };
    })
    .filter((lot) => lot.lossCzk < -EPSILON && lot.daysLeft > 0)
    .sort((a, b) => a.lossCzk - b.lossCzk);
}
