import { assetCharges, bookValue, type Asset } from "@/lib/assets";
import { openingBalance } from "@/features/budget/engine";
import type { BankAccount, DayKey, Invoice, Transaction } from "@/lib/types";
import type { TaxRules } from "@/lib/taxes/types";
import { BASE_CURRENCY } from "./ledger";

export const NET_WORTH_PARTS = ["portfolio", "cash", "assets", "receivables", "debt"] as const;
export type NetWorthPart = (typeof NET_WORTH_PARTS)[number];

export interface NetWorthPoint {
  date: DayKey;
  /** Market value of the investments still held. */
  portfolio: number;
  /** Everything booked in Budget so far: income minus spending. */
  cash: number;
  /** Equipment at tax book value, or at price where no depreciation applies. */
  assets: number;
  /** Issued invoices not yet paid. */
  receivables: number;
  /** Leasing and loan payments still to come, as a negative number. */
  debt: number;
  total: number;
  /** Some component could not be valued that day, so total is only the known remainder. */
  incomplete: boolean;
}

export interface NetWorthInput {
  days: DayKey[];
  /** Holdings value in crowns per day, null when a price or rate is missing. */
  holdings: (day: DayKey) => number | null;
  budget: { currency: string; transactions: Pick<Transaction, "date" | "amount" | "accountId">[]; accounts?: Pick<BankAccount, "id" | "currency" | "balance" | "balanceOn">[] };
  invoices: Pick<Invoice, "issued" | "paidOn" | "amount" | "currency">[];
  assets: Asset[];
  /** Crowns per unit of currency on a day. */
  fxOn: (currency: string, day: DayKey) => number | undefined;
  rulesFor?: (year: number) => TaxRules | undefined;
}

export interface NetWorthSeries {
  points: NetWorthPoint[];
  /** Currencies with no known rate; their amounts are left out rather than guessed. */
  unconverted: string[];
  /** Days where the portfolio could not be priced and counted as zero. */
  unpricedDays: number;
}

/** Book value of one asset on a day: the price until the first depreciation year closes, then each year-end value. */
export function assetValueOn(asset: Asset, day: DayKey, rules?: (year: number) => TaxRules | undefined): number {
  if (asset.purchasedOn > day || (asset.disposedOn && asset.disposedOn <= day)) return 0;
  const schedule = asset.depreciation && rules ? bookValue(asset, rules(asset.depreciation.startYear))?.schedule : undefined;
  if (!schedule?.length) return asset.priceMinor;
  const year = Number(day.slice(0, 4));
  const closed = schedule.filter((row) => row.year < year);
  return closed.length ? closed[closed.length - 1].bookValueMinor : asset.priceMinor;
}

/** Instalments and residual still to pay after a day, for assets bought by then. */
export function assetDebtOn(asset: Asset, day: DayKey, payments = financingPayments(asset)): number {
  if (!asset.financing || asset.purchasedOn > day) return 0;
  return payments.filter((c) => c.date > day).reduce((sum, c) => sum + c.amountMinor, 0);
}

function financingPayments(asset: Asset) {
  return asset.financing ? assetCharges(asset).filter((c) => c.kind !== "purchase") : [];
}

/** Net worth over time in crowns: portfolio + Budget balance + equipment + open invoices − financing still owed. */
export function netWorthSeries({ days, holdings, budget, invoices, assets, fxOn, rulesFor }: NetWorthInput): NetWorthSeries {
  const unconverted = new Set<string>();
  const rate = (currency: string, day: DayKey) => {
    if (currency === BASE_CURRENCY) return 1;
    const r = fxOn(currency, day);
    if (r === undefined || !(r > 0)) unconverted.add(currency);
    return r !== undefined && r > 0 ? r : undefined;
  };
  const round = (n: number) => Math.round(n * 100) / 100;
  const accounts = budget.accounts ?? [];
  const ledger = new Map(accounts.map((a) => [a.id, { currency: a.currency, balance: openingBalance(a, budget.transactions) }]));
  const transactions = [...budget.transactions].sort((a, b) => a.date.localeCompare(b.date));
  let next = 0;
  // Movements on a bank account build its real balance from the opening one; the rest is the Budget balance as before.
  let balance = 0;
  let unpricedDays = 0;
  const points: NetWorthPoint[] = [];
  const payments = assets.map(financingPayments);
  for (const day of days) {
    while (next < transactions.length && transactions[next].date <= day) {
      const t = transactions[next++];
      const account = t.accountId ? ledger.get(t.accountId) : undefined;
      if (account) account.balance = round(account.balance + t.amount);
      else balance += t.amount;
    }
    const value = holdings(day);
    if (value === null) unpricedDays++;
    let incomplete = value === null;
    const budgetRate = rate(budget.currency, day);
    if (budgetRate === undefined) {
      if (balance !== 0) incomplete = true;
    }
    let cash = budgetRate === undefined ? 0 : balance * budgetRate;
    for (const account of ledger.values()) {
      if (!account.balance) continue;
      const r = rate(account.currency, day);
      if (r === undefined) incomplete = true;
      else cash += account.balance * r;
    }
    let assetsValue = 0;
    let debt = 0;
    for (const [i, asset] of assets.entries()) {
      const value = assetValueOn(asset, day, rulesFor);
      const owed = assetDebtOn(asset, day, payments[i]);
      if (!value && !owed) continue;
      const r = rate(asset.currency, day);
      if (r === undefined) {
        incomplete = true;
        continue;
      }
      assetsValue += (value / 100) * r;
      debt -= (owed / 100) * r;
    }
    let receivables = 0;
    for (const invoice of invoices) {
      if (invoice.issued > day || (invoice.paidOn && invoice.paidOn <= day)) continue;
      const r = rate(invoice.currency, day);
      if (r === undefined) incomplete = true;
      else receivables += invoice.amount * r;
    }
    const portfolio = value ?? 0;
    points.push({ date: day, portfolio, cash, assets: assetsValue, receivables, debt, total: portfolio + cash + assetsValue + receivables + debt, incomplete });
  }
  return { points, unconverted: [...unconverted].sort(), unpricedDays };
}

/** Latest net worth only when its final point is fully priced; partial totals must not drive goal progress. */
export function latestReliableNetWorth(series: NetWorthSeries | null | undefined): number | null {
  const point = series?.points.at(-1);
  return point && !point.incomplete ? point.total : null;
}

/** The earliest day any part of net worth has data, or null when nothing is recorded. */
export function netWorthStart(dates: (DayKey | undefined)[]): DayKey | null {
  let first: DayKey | null = null;
  for (const d of dates) if (d && (!first || d < first)) first = d;
  return first;
}
