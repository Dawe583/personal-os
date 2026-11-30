import { monthOf, payeeKey, shiftMonth } from "@/features/budget/budget";
import { detectRecurring, payeeName } from "@/features/budget/engine";
import { addDays, diffDays } from "./dates";
import { uncategorized as receiptsToSort, type Expense } from "./expenses";
import type { forecastCashflow } from "./cashflow";
import type { MessageKey } from "./locales/en";
import type { Budget, DayKey, Transaction } from "./types";

/**
 * Money insights (Přehledy peněz a anomálie): fully local, deterministic anomaly
 * detection over budget transactions, expenses and subscriptions. No network,
 * no scores — every insight lists the exact records it was read from.
 */

export type InsightKind = "spike" | "duplicate" | "recurring" | "subRise" | "uncategorized" | "leak";
export type InsightSeverity = "info" | "warn" | "alert";

export interface InsightRecord {
  kind: "transaction" | "expense" | "subscription";
  id: string;
  date: DayKey;
  label: string;
  /** Major units, signed (money out is negative). */
  amount?: number;
}

export interface Insight {
  /** Stable per occurrence: the month or the date of the latest record is part of it. */
  id: string;
  kind: InsightKind;
  severity: InsightSeverity;
  /** The entity the insight is about (category, payee, month). */
  name: string;
  titleKey: MessageKey;
  /** Raw values for the message; the card formats amounts, cycles and months per locale. */
  params: Record<string, string | number>;
  currency: string;
  href: string;
  date: DayKey;
  records: InsightRecord[];
}

const HISTORY_MONTHS = 3;
/** Spending this far above the rolling average is a spike; the alert level is higher. */
const SPIKE_WARN = 1.5;
const SPIKE_ALERT = 2.5;
/** Absolute floor in major units, so a doubled coffee budget stays silent. */
const SPIKE_MIN_DELTA = 200;

/** Same payee and same amount inside a few days looks like a double charge. */
const DUP_LOOKBACK_DAYS = 60;
const DUP_WINDOW_DAYS = 3;
const DUP_MIN_AMOUNT = 100;

/** A booked charge this much above the previous one reads as a price increase. */
const SUB_RISE_RATIO = 1.05;
const SUB_RISE_MIN_DELTA = 10;

const UNCATEGORIZED_DAYS = 90;
const MAX_RECORDS = 6;
const MAX_LEAKS = 3;

const round = (n: number) => Math.round(n * 100) / 100;
const byNewest = <T extends { date: string; createdAt?: string }>(a: T, b: T) =>
  b.date.localeCompare(a.date) || (b.createdAt ?? "").localeCompare(a.createdAt ?? "");

const txRecord = (t: Transaction): InsightRecord => ({ kind: "transaction", id: t.id, date: t.date, label: t.description || "—", amount: t.amount });
const expenseRecord = (e: Expense): InsightRecord => ({ kind: "expense", id: e.id, date: e.date, label: e.vendor ?? e.note ?? e.category, amount: -e.totalMinor / 100 });

/** Spending spikes: this month's outflow per category against its rolling average of up to 3 full months. */
export function spendingSpikes(budget: Budget, today: DayKey): Insight[] {
  const month = monthOf(today);
  const categories = new Map(budget.categories.filter((c) => !c.income).map((c) => [c.id, c]));
  const spend = new Map<string, Map<string, number>>();
  for (const t of budget.transactions) {
    if (t.amount >= 0 || !t.categoryId || !categories.has(t.categoryId)) continue;
    const m = monthOf(t.date);
    const row = spend.get(t.categoryId) ?? new Map<string, number>();
    row.set(m, (row.get(m) ?? 0) - t.amount);
    spend.set(t.categoryId, row);
  }
  const history = [1, 2, 3].slice(0, HISTORY_MONTHS).map((i) => shiftMonth(month, -i));
  const insights: Insight[] = [];
  for (const [categoryId, months] of spend) {
    const now = months.get(month) ?? 0;
    const past = history.map((m) => months.get(m)).filter((v): v is number => v !== undefined && v > 0);
    if (!past.length) continue;
    const avg = past.reduce((n, v) => n + v, 0) / past.length;
    const ratio = now / avg;
    if (ratio < SPIKE_WARN || now - avg < SPIKE_MIN_DELTA) continue;
    const category = categories.get(categoryId)!;
    const records = budget.transactions
      .filter((t) => t.amount < 0 && t.categoryId === categoryId && monthOf(t.date) === month)
      .sort(byNewest)
      .slice(0, MAX_RECORDS)
      .map(txRecord);
    insights.push({
      id: `spike:${categoryId}@${month}`,
      kind: "spike",
      severity: ratio >= SPIKE_ALERT ? "alert" : "warn",
      name: category.name,
      titleKey: "insight.msg.spike",
      params: { name: category.name, ratio: Math.round(ratio * 10) / 10, avg: Math.round(avg), months: past.length },
      currency: budget.currency,
      href: "/budget",
      date: today,
      records,
    });
  }
  return insights.sort((a, b) => Number(b.params.ratio) - Number(a.params.ratio));
}

/** Duplicate charges: the same payee billed the same amount twice within a few days. */
export function duplicateCharges(budget: Budget, today: DayKey): Insight[] {
  const since = addDays(today, -DUP_LOOKBACK_DAYS);
  const groups = new Map<string, Transaction[]>();
  for (const t of budget.transactions) {
    const key = payeeKey(t.description);
    if (!key || t.amount > -DUP_MIN_AMOUNT || t.date < since) continue;
    const group = `${key}|${Math.round(-t.amount)}`;
    groups.set(group, [...(groups.get(group) ?? []), t]);
  }
  const insights: Insight[] = [];
  for (const [key, list] of groups) {
    const sorted = [...list].sort((a, b) => a.date.localeCompare(b.date));
    const last = sorted[sorted.length - 1];
    const close = sorted.filter((t) => Math.abs(diffDays(t.date, last.date)) <= DUP_WINDOW_DAYS);
    if (close.length < 2) continue;
    const name = payeeName(last.description);
    insights.push({
      id: `dup:${key}@${last.date}`,
      kind: "duplicate",
      severity: "warn",
      name,
      titleKey: "insight.msg.duplicate",
      params: { name, amount: -last.amount, count: close.length, days: DUP_WINDOW_DAYS },
      currency: budget.currency,
      href: "/budget",
      date: last.date,
      records: close.sort(byNewest).slice(0, MAX_RECORDS).map(txRecord),
    });
  }
  return insights.sort((a, b) => b.date.localeCompare(a.date));
}

/** Rising subscriptions: the latest booked charge costs more than the one before it. */
export function risingSubscriptions(budget: Budget): Insight[] {
  const insights: Insight[] = [];
  for (const sub of budget.subscriptions) {
    if (sub.cancelled) continue;
    const key = payeeKey(sub.name);
    const charges = budget.transactions
      .filter((t) => t.amount < 0 && (t.subscriptionId === sub.id || (key && payeeKey(t.description).includes(key))))
      .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
    const amounts = charges.map((t) => -t.amount).filter((v, i, all) => v !== all[i - 1]);
    if (amounts.length < 2) continue;
    const was = amounts[amounts.length - 2];
    const now = amounts[amounts.length - 1];
    if (now <= was * SUB_RISE_RATIO || now - was < SUB_RISE_MIN_DELTA) continue;
    const last = charges[charges.length - 1];
    insights.push({
      id: `subrise:${sub.id}@${last.date}`,
      kind: "subRise",
      severity: "warn",
      name: sub.name,
      titleKey: "insight.msg.subRise",
      params: { name: sub.name, was, now },
      currency: sub.currency,
      href: "/subscriptions",
      date: last.date,
      records: [...charges.slice(-MAX_RECORDS).reverse().map(txRecord), { kind: "subscription", id: sub.id, date: sub.next, label: sub.name, amount: -sub.amount }],
    });
  }
  return insights;
}

/** Unexpected recurring charges: steady payments that are not tracked as a subscription yet. */
export function unexpectedRecurring(budget: Budget, today: DayKey): Insight[] {
  return detectRecurring(budget, today).map((s) => {
    const records = budget.transactions
      .filter((t) => t.amount < 0 && payeeKey(t.description) === s.key)
      .sort(byNewest)
      .slice(0, MAX_RECORDS)
      .map(txRecord);
    return {
      id: `recurring:${s.key}`,
      kind: "recurring" as const,
      severity: "info" as const,
      name: s.name,
      titleKey: "insight.msg.recurring" as const,
      params: { name: s.name, amount: s.amount, cycle: s.cycle, count: s.count },
      currency: budget.currency,
      href: "/subscriptions",
      date: today,
      records,
    };
  });
}

/** Uncategorized outflows: recent money out with no category, plus receipts still on the default one. */
export function uncategorizedSpending(budget: Budget, expenses: Expense[], today: DayKey): Insight[] {
  const since = addDays(today, -UNCATEGORIZED_DAYS);
  const known = new Set(budget.categories.map((c) => c.id));
  const txs = budget.transactions.filter((t) => t.amount < 0 && (!t.categoryId || !known.has(t.categoryId)) && t.date >= since).sort(byNewest);
  const receipts = receiptsToSort(expenses).filter((e) => e.date >= since);
  if (!txs.length && !receipts.length) return [];
  const total = txs.reduce((n, t) => n - t.amount, 0) + receipts.filter((e) => e.currency === budget.currency).reduce((n, e) => n + e.totalMinor / 100, 0);
  return [{
    id: `uncategorized@${monthOf(today)}:${txs.length + receipts.length}`,
    kind: "uncategorized",
    severity: "info",
    name: `${txs.length + receipts.length}×`,
    titleKey: "insight.msg.uncategorized",
    params: { count: txs.length + receipts.length, amount: round(total) },
    currency: budget.currency,
    href: "/budget",
    date: today,
    records: [...txs.slice(0, MAX_RECORDS).map(txRecord), ...receipts.slice(0, Math.max(0, MAX_RECORDS - Math.min(txs.length, MAX_RECORDS))).map(expenseRecord)],
  }];
}

/** Cashflow leaks: forecast months whose outflows exceed the money coming in. */
export function cashflowLeaks(forecast: ReturnType<typeof forecastCashflow>, currency: string): Insight[] {
  return forecast.months
    .filter((m) => m.net < 0)
    .slice(0, MAX_LEAKS)
    .map((m) => ({
      id: `leak:${m.month}`,
      kind: "leak" as const,
      severity: m.balance <= 0 ? ("alert" as const) : ("warn" as const),
      name: "Cashflow leak",
      titleKey: "insight.msg.leak" as const,
      params: { month: m.month, amount: round(-m.net) },
      currency,
      href: "/cashflow",
      date: `${m.month}-01`,
      records: [],
    }));
}

const SEVERITY_ORDER: Record<InsightSeverity, number> = { alert: 0, warn: 1, info: 2 };

/** Every insight the local data supports right now, worst first. */
export function moneyInsights(data: { budget: Budget; expenses: Expense[] }, today: DayKey): Insight[] {
  const { budget, expenses } = data;
  return [
    ...spendingSpikes(budget, today),
    ...duplicateCharges(budget, today),
    ...risingSubscriptions(budget),
    ...unexpectedRecurring(budget, today),
    ...uncategorizedSpending(budget, expenses, today),
  ].sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
}

/** The radar urgency an insight's severity maps to. */
export const insightUrgency = (severity: InsightSeverity): "now" | "soon" | "later" => (severity === "alert" ? "now" : severity === "warn" ? "soon" : "later");
