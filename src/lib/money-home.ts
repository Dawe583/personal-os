import { monthProgress, summarizeMonth } from "@/features/budget/budget";
import { costTotals } from "@/features/subscriptions/subscriptions";
import { assetEvents } from "./assets";
import { forecastCashflow, upcomingReserveBreach, type CashMonth } from "./cashflow";
import { addDays, diffDays } from "./dates";
import { docStatus } from "./documents";
import { invoiceStatus } from "./invoices";
import { obligations, taxEvents } from "./taxes/calc";
import { newTaxYear } from "./taxes";
import { ruleFor, ruleYears } from "./taxes/rules";
import { entryAmount, type TimeEntry } from "./time";
import { subscriptionChargeDays } from "./unified-calendar";
import { runway } from "./wellbeing";
import type { MessageKey } from "./locales/en";
import type { AppData, DayKey, Doc, Invoice, Subscription } from "./types";

/** Days ahead the command center treats as upcoming cash pressure. */
export const MONEY_HOME_HORIZON_DAYS = 30;
const MONEY_HOME_ATTENTION_DAYS = 7;
const MONEY_DOC_KINDS = new Set<Doc["kind"]>(["contract", "insurance", "tax", "vehicle"]);
const minor = (n: number) => Math.round(n * 100);

export type MoneyHomeInput = Pick<AppData, "budget" | "invoices" | "jobs" | "offers" | "cashflow" | "assets" | "contracts" | "timeEntries" | "documents" | "taxYears">;

export interface MoneyMonthSummary {
  currency: string;
  incomeMinor: number;
  spentMinor: number;
  netMinor: number;
  limitMinor: number;
  uncategorizedMinor: number;
  /** 0–1+ of the budgeted monthly envelope spent. */
  spentShare?: number;
  /** 0–1 of the current month elapsed on `today`. */
  elapsedShare: number;
  topCategories: { id: string; name: string; color: string; totalMinor: number }[];
}

export interface MoneyCashflowSummary {
  currency: string;
  balanceMinor: number;
  reserveMinor: number;
  burnMinor: number;
  endBalanceMinor: number;
  /** Months the opening cash covers baseline burn; absent when burn is unknown or zero. */
  runwayMonths?: number;
  reserveMonths?: number;
  reserveOn?: DayKey;
  zeroOn?: DayKey;
  months: CashMonth[];
  dailyBalances: { date: DayKey; balance: number }[];
}

export interface MoneyInvoiceItem {
  invoice: Invoice;
  status: "paid" | "overdue" | "open";
  daysOverdue?: number;
}

export interface MoneyInvoiceSummary {
  currency: string;
  amountMinor: number;
  overdueMinor: number;
  count: number;
  overdueCount: number;
  oldestOverdueDays?: number;
  items: MoneyInvoiceItem[];
}

export interface MoneyUnbilledSummary {
  /** Undefined means time without a usable price currency; it is never folded into another currency. */
  currency?: string;
  entries: number;
  minutes: number;
  pricedAmountMinor: number;
  unpricedEntries: number;
  unpricedMinutes: number;
  staleEntries: number;
  staleMinutes: number;
  stalePricedAmountMinor: number;
  oldestDate?: DayKey;
}

export interface MoneySubscriptionCharge {
  subscription: Subscription;
  date: DayKey;
  amountMinor: number;
}

export interface MoneySubscriptionSummary {
  currency: string;
  monthlyMinor: number;
  yearlyMinor: number;
  count: number;
  upcomingAmountMinor: number;
  upcomingCount: number;
}

export interface MoneyDocumentItem {
  document: Doc;
  date: DayKey;
  expired: boolean;
  days: number;
  amountMinor?: number;
  currency?: string;
}

export interface MoneyTaxItem {
  filingId: string;
  kind: string;
  labelKey: MessageKey;
  date: DayKey;
  overdue: boolean;
  days: number;
}

export type MoneyAttentionKind = "zero" | "reserve" | "invoice" | "unbilled" | "subscription" | "tax" | "document" | "spending";

export interface MoneyAttention {
  id: string;
  kind: MoneyAttentionKind;
  tone: "danger" | "warning" | "accent";
  date?: DayKey;
  amountMinor?: number;
  currency?: string;
  /** Source-specific subject; localized status copy belongs in the UI. */
  title: string;
  detail?: string;
  href: string;
}

export interface MoneyHomeSnapshot {
  today: DayKey;
  month: string;
  monthly: MoneyMonthSummary;
  cashflow: MoneyCashflowSummary[];
  invoices: MoneyInvoiceSummary[];
  unbilled: MoneyUnbilledSummary[];
  subscriptions: MoneySubscriptionSummary[];
  upcomingCharges: MoneySubscriptionCharge[];
  documents: MoneyDocumentItem[];
  taxes: MoneyTaxItem[];
  attention: MoneyAttention[];
}

function moneyMonth(input: MoneyHomeInput, today: DayKey): MoneyMonthSummary {
  const month = today.slice(0, 7);
  const summary = summarizeMonth(input.budget, month);
  const spentMinor = minor(summary.spent);
  const limitMinor = minor(summary.limit);
  return {
    currency: input.budget.currency,
    incomeMinor: minor(summary.income),
    spentMinor,
    netMinor: minor(summary.net),
    limitMinor,
    uncategorizedMinor: minor(summary.uncategorized),
    ...(limitMinor > 0 ? { spentShare: spentMinor / limitMinor } : {}),
    elapsedShare: monthProgress(month, today),
    topCategories: summary.categories
      .filter((row) => !row.category.income && row.total > 0)
      .sort((a, b) => b.total - a.total || a.category.name.localeCompare(b.category.name))
      .slice(0, 4)
      .map((row) => ({ id: row.category.id, name: row.category.name, color: row.category.color, totalMinor: minor(row.total) })),
  };
}

function taxCashEvents(input: MoneyHomeInput, currency: string, today: DayKey) {
  if (currency !== "CZK" || input.taxYears.length === 0) return [];
  return [...new Set([...input.taxYears.map((ty) => ty.year), ...ruleYears()])].flatMap((year) => {
    const rules = ruleFor(year);
    return rules ? taxEvents(rules, input.taxYears.find((ty) => ty.year === year) ?? newTaxYear(year), today) : [];
  });
}

function moneyCashflow(input: MoneyHomeInput, today: DayKey): MoneyCashflowSummary[] {
  const data = { invoices: input.invoices, jobs: input.jobs, offers: input.offers, budget: input.budget, contracts: input.contracts };
  return [...input.cashflow]
    .sort((a, b) => a.currency.localeCompare(b.currency))
    .map((plan) => {
      const extra = [
        ...taxCashEvents(input, plan.currency, today),
        ...assetEvents(input.assets.filter((asset) => asset.currency === plan.currency), today),
      ];
      const forecast = forecastCashflow(data, plan, false, extra);
      const reserveOn = upcomingReserveBreach(forecast, plan, today);
      const run = runway(plan, forecast.monthlyBurnMinor);
      return {
        currency: plan.currency,
        balanceMinor: plan.balanceMinor,
        reserveMinor: plan.reserveMinor,
        burnMinor: forecast.monthlyBurnMinor,
        endBalanceMinor: forecast.months.at(-1)?.balance ?? plan.balanceMinor,
        ...(run ? { runwayMonths: run.months, reserveMonths: run.reserveMonths } : {}),
        ...(reserveOn ? { reserveOn } : {}),
        ...(forecast.zeroOn ? { zeroOn: forecast.zeroOn } : {}),
        months: forecast.months,
        dailyBalances: forecast.dailyBalances,
      };
    });
}

function invoiceRows(input: MoneyHomeInput, today: DayKey): MoneyInvoiceSummary[] {
  const groups = new Map<string, MoneyInvoiceSummary>();
  for (const invoice of input.invoices.filter((row) => !row.paidOn)) {
    const status = invoiceStatus(invoice, today);
    const daysOverdue = status === "overdue" ? diffDays(today, invoice.due) : undefined;
    const group = groups.get(invoice.currency) ?? { currency: invoice.currency, amountMinor: 0, overdueMinor: 0, count: 0, overdueCount: 0, items: [] };
    const amountMinor = minor(invoice.amount);
    group.amountMinor += amountMinor;
    group.count++;
    if (status === "overdue") {
      group.overdueMinor += amountMinor;
      group.overdueCount++;
      group.oldestOverdueDays = Math.max(group.oldestOverdueDays ?? 0, daysOverdue ?? 0);
    }
    group.items.push({ invoice, status, ...(daysOverdue ? { daysOverdue } : {}) });
    groups.set(invoice.currency, group);
  }
  for (const group of groups.values()) {
    group.items.sort((a, b) => (b.daysOverdue ?? 0) - (a.daysOverdue ?? 0) || a.invoice.due.localeCompare(b.invoice.due) || a.invoice.number.localeCompare(b.invoice.number));
  }
  return [...groups.values()].sort((a, b) => b.overdueMinor - a.overdueMinor || b.amountMinor - a.amountMinor || a.currency.localeCompare(b.currency));
}

function unbilledRows(entries: TimeEntry[], today: DayKey): MoneyUnbilledSummary[] {
  const staleBefore = addDays(today, -30);
  const groups = new Map<string, MoneyUnbilledSummary>();
  for (const entry of entries.filter((row) => row.billable && !row.lockedBy && row.date <= today)) {
    const key = entry.currency ?? "";
    const group = groups.get(key) ?? {
      ...(entry.currency ? { currency: entry.currency } : {}),
      entries: 0,
      minutes: 0,
      pricedAmountMinor: 0,
      unpricedEntries: 0,
      unpricedMinutes: 0,
      staleEntries: 0,
      staleMinutes: 0,
      stalePricedAmountMinor: 0,
    };
    const amount = entryAmount(entry);
    group.entries++;
    group.minutes += entry.minutes;
    if (amount === undefined || !entry.currency) {
      group.unpricedEntries++;
      group.unpricedMinutes += entry.minutes;
    } else {
      group.pricedAmountMinor += amount;
    }
    if (entry.date <= staleBefore) {
      group.staleEntries++;
      group.staleMinutes += entry.minutes;
      if (amount !== undefined && entry.currency) group.stalePricedAmountMinor += amount;
    }
    if (!group.oldestDate || entry.date < group.oldestDate) group.oldestDate = entry.date;
    groups.set(key, group);
  }
  return [...groups.values()]
    .sort((a, b) => b.stalePricedAmountMinor - a.stalePricedAmountMinor || b.pricedAmountMinor - a.pricedAmountMinor || b.minutes - a.minutes || (a.currency ?? "").localeCompare(b.currency ?? ""));
}

function subscriptionRows(input: MoneyHomeInput, today: DayKey) {
  const horizon = addDays(today, MONEY_HOME_HORIZON_DAYS);
  const upcomingCharges = input.budget.subscriptions.flatMap((subscription) =>
    subscriptionChargeDays(subscription, today, horizon).map((date) => ({ subscription, date, amountMinor: minor(subscription.amount) })),
  ).sort((a, b) => a.date.localeCompare(b.date) || a.subscription.name.localeCompare(b.subscription.name));
  const costByCurrency = new Map(costTotals(input.budget.subscriptions).map((row) => [row.currency, row]));
  const totals = new Map<string, MoneySubscriptionSummary>();
  for (const charge of upcomingCharges) {
    const sub = charge.subscription;
    const cost = costByCurrency.get(sub.currency);
    const group = totals.get(sub.currency) ?? {
      currency: sub.currency,
      monthlyMinor: minor(cost?.monthly ?? 0),
      yearlyMinor: minor(cost?.yearly ?? 0),
      count: cost?.count ?? 0,
      upcomingAmountMinor: 0,
      upcomingCount: 0,
    };
    group.upcomingAmountMinor += charge.amountMinor;
    group.upcomingCount++;
    totals.set(sub.currency, group);
  }
  for (const cost of costByCurrency.values()) {
    if (!totals.has(cost.currency)) totals.set(cost.currency, { currency: cost.currency, monthlyMinor: minor(cost.monthly), yearlyMinor: minor(cost.yearly), count: cost.count, upcomingAmountMinor: 0, upcomingCount: 0 });
  }
  return {
    upcomingCharges,
    subscriptions: [...totals.values()].sort((a, b) => b.monthlyMinor - a.monthlyMinor || a.currency.localeCompare(b.currency)),
  };
}

function documentRows(input: MoneyHomeInput, today: DayKey): MoneyDocumentItem[] {
  const horizon = addDays(today, MONEY_HOME_HORIZON_DAYS);
  return input.documents
    .filter((document) => document.expires && document.expires <= horizon && (MONEY_DOC_KINDS.has(document.kind) || document.amount !== undefined) && docStatus(document, today) !== "ok")
    .map((document) => {
      const date = document.expires!;
      return {
        document,
        date,
        expired: date < today,
        days: diffDays(date, today),
        ...(document.amount !== undefined ? { amountMinor: minor(document.amount) } : {}),
        ...(document.currency ? { currency: document.currency } : {}),
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a.document.title.localeCompare(b.document.title));
}

function taxRows(input: MoneyHomeInput, today: DayKey): MoneyTaxItem[] {
  const horizon = addDays(today, MONEY_HOME_HORIZON_DAYS);
  return input.taxYears.flatMap((taxYear) => {
    const rules = ruleFor(taxYear.year);
    if (!rules) return [];
    return obligations(rules, taxYear, today)
      .filter((obligation) => !obligation.filed && obligation.date <= horizon && (obligation.date >= addDays(today, -MONEY_HOME_HORIZON_DAYS) || !obligation.monthly))
      .map((obligation) => ({
        filingId: obligation.filingId,
        kind: obligation.kind,
        labelKey: obligation.labelKey,
        date: obligation.date,
        overdue: obligation.date < today,
        days: diffDays(obligation.date, today),
      }));
  }).sort((a, b) => a.date.localeCompare(b.date) || a.filingId.localeCompare(b.filingId));
}

function attention(snapshot: Omit<MoneyHomeSnapshot, "attention">, today: DayKey): MoneyAttention[] {
  const rows: MoneyAttention[] = [];
  for (const plan of snapshot.cashflow) {
    if (plan.zeroOn) rows.push({ id: `zero:${plan.currency}`, kind: "zero", tone: "danger", date: plan.zeroOn, amountMinor: plan.balanceMinor, currency: plan.currency, title: plan.currency, href: `/cashflow?currency=${plan.currency}` });
    if (plan.reserveOn) rows.push({ id: `reserve:${plan.currency}`, kind: "reserve", tone: plan.reserveOn <= today ? "danger" : "warning", date: plan.reserveOn, amountMinor: plan.reserveMinor, currency: plan.currency, title: plan.currency, href: `/cashflow?currency=${plan.currency}` });
  }
  for (const group of snapshot.invoices) {
    for (const item of group.items.filter((row) => row.status === "overdue").slice(0, 3)) {
      rows.push({ id: `invoice:${item.invoice.id}`, kind: "invoice", tone: "danger", date: item.invoice.due, amountMinor: minor(item.invoice.amount), currency: group.currency, title: `${item.invoice.number} · ${item.invoice.client}`, detail: String(item.daysOverdue ?? 0), href: `/invoices?invoice=${item.invoice.id}#inv-detail` });
    }
  }
  for (const group of snapshot.unbilled) {
    if (group.staleEntries > 0) rows.push({ id: `unbilled:${group.currency ?? "unpriced"}`, kind: "unbilled", tone: "warning", amountMinor: group.stalePricedAmountMinor, ...(group.currency ? { currency: group.currency } : {}), title: group.currency ?? "", detail: `${group.staleEntries}`, href: "/time" });
  }
  const soon = addDays(today, MONEY_HOME_ATTENTION_DAYS);
  for (const charge of snapshot.upcomingCharges.filter((row) => row.date <= soon).slice(0, 4)) {
    rows.push({ id: `subscription:${charge.subscription.id}:${charge.date}`, kind: "subscription", tone: "accent", date: charge.date, amountMinor: charge.amountMinor, currency: charge.subscription.currency, title: charge.subscription.name, href: "/subscriptions" });
  }
  for (const item of snapshot.taxes.slice(0, 4)) {
    rows.push({ id: `tax:${item.filingId}`, kind: "tax", tone: item.overdue ? "danger" : "warning", date: item.date, title: item.labelKey, href: "/taxes" });
  }
  for (const item of snapshot.documents.slice(0, 4)) {
    rows.push({ id: `document:${item.document.id}`, kind: "document", tone: item.expired ? "danger" : "warning", date: item.date, amountMinor: item.amountMinor, ...(item.currency ? { currency: item.currency } : {}), title: item.document.title, href: `/documents?id=${item.document.id}` });
  }
  if ((snapshot.monthly.spentShare ?? 0) > 1) rows.push({ id: `spending:${snapshot.month}`, kind: "spending", tone: "warning", amountMinor: snapshot.monthly.spentMinor, currency: snapshot.monthly.currency, title: snapshot.monthly.currency, href: "/budget" });
  const toneRank = { danger: 0, warning: 1, accent: 2 } as const;
  return rows.sort((a, b) => toneRank[a.tone] - toneRank[b.tone] || (a.date ?? "9999-12-31").localeCompare(b.date ?? "9999-12-31") || a.id.localeCompare(b.id));
}

/** A read-only, currency-aware command-center projection. It never converts FX or merges unlike currencies. */
export function moneyHomeSnapshot(input: MoneyHomeInput, today: DayKey): MoneyHomeSnapshot {
  const subs = subscriptionRows(input, today);
  const base = {
    today,
    month: today.slice(0, 7),
    monthly: moneyMonth(input, today),
    cashflow: moneyCashflow(input, today),
    invoices: invoiceRows(input, today),
    unbilled: unbilledRows(input.timeEntries, today),
    subscriptions: subs.subscriptions,
    upcomingCharges: subs.upcomingCharges,
    documents: documentRows(input, today),
    taxes: taxRows(input, today),
  };
  return { ...base, attention: attention(base, today) };
}
