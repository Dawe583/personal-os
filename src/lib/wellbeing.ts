import { addDays, dayKey, diffDays } from "./dates";
import { jobRateMinorPerHour, entryAmount, type TimeEntry } from "./time";
import { clientKey, type ClientHub } from "./clients";
import type { FocusDay } from "./focus";
import type { CashflowPlan, DayKey, Job } from "./types";

/** Rezerva a pohoda: runway, rest and rate signals derived from data already on the device. Money in integer minor units. */

export const REST_WARNING_DAYS = 21;
export const RATE_REVIEW_DAYS = 365;
/** A client counts as current when priced work for it happened this recently. */
const ACTIVE_CLIENT_DAYS = 120;

export interface Runway { currency: string; balanceMinor: number; reserveMinor: number; burnMinor: number; months: number; reserveMonths: number }

/** Months the saved balance (reserve included) covers the monthly baseline costs with no new income; `undefined` without costs. */
export function runway(plan: Pick<CashflowPlan, "currency" | "balanceMinor" | "reserveMinor">, burnMinor: number): Runway | undefined {
  if (burnMinor <= 0) return undefined;
  const cash = Math.max(0, plan.balanceMinor);
  return { currency: plan.currency, balanceMinor: plan.balanceMinor, reserveMinor: plan.reserveMinor, burnMinor, months: cash / burnMinor, reserveMonths: Math.min(cash, plan.reserveMinor) / burnMinor };
}

/** Days with tracked time or a finished focus session. */
export function workedDays(entries: Pick<TimeEntry, "date" | "minutes">[], focus: Record<DayKey, FocusDay>): Set<DayKey> {
  const days = new Set(entries.filter((e) => e.minutes > 0).map((e) => e.date));
  for (const [day, f] of Object.entries(focus)) if (f.sessions > 0 || f.minutes > 0) days.add(day);
  return days;
}

/** Days since the last day with no work before today (today is still in progress); `undefined` when nothing was tracked in the last month. */
export function sinceDayOff(worked: Set<DayKey>, today: DayKey): { days: number; lastOff?: DayKey } | undefined {
  if (![...worked].some((d) => d <= today && diffDays(today, d) <= 30)) return undefined;
  let day = addDays(today, -1);
  while (worked.has(day)) {
    if (diffDays(today, day) >= 366) return { days: 366 };
    day = addDays(day, -1);
  }
  return { days: diffDays(today, day), lastOff: day };
}

export interface RateReview { client: string; currency: string; rateMinor: number; since: DayKey; days: number }

/** Current clients whose hourly rate (time entries and job baselines) has not changed for a year, stalest first. */
export function rateReviews(jobs: Job[], entries: TimeEntry[], today: DayKey): RateReview[] {
  const points: { client: string; currency: string; rate: number; date: DayKey }[] = [];
  for (const e of entries) if (e.billable && e.rateMinorPerHour && e.currency && e.clientId && e.date <= today) points.push({ client: e.clientId, currency: e.currency, rate: e.rateMinorPerHour, date: e.date });
  for (const j of jobs) { const rate = jobRateMinorPerHour(j); const date = dayKey(new Date(j.createdAt)); if (rate && date <= today) points.push({ client: j.client, currency: j.currency, rate, date }); }
  const groups = new Map<string, typeof points>();
  for (const p of points) { const key = `${clientKey(p.client)}|${p.currency}`; groups.set(key, [...(groups.get(key) ?? []), p]); }
  const rows: RateReview[] = [];
  for (const list of groups.values()) {
    list.sort((a, b) => a.date.localeCompare(b.date));
    const last = list.at(-1)!;
    if (diffDays(today, last.date) > ACTIVE_CLIENT_DAYS) continue;
    let since = list[0].date;
    for (let i = 1; i < list.length; i++) if (list[i].rate !== list[i - 1].rate) since = list[i].date;
    const days = diffDays(today, since);
    if (days >= RATE_REVIEW_DAYS) rows.push({ client: last.client.trim(), currency: last.currency, rateMinor: last.rate, since, days });
  }
  return rows.sort((a, b) => b.days - a.days || a.client.localeCompare(b.client));
}

export interface EffectiveRate { currency: string; rateMinor: number; listMinor?: number; earnedMinor: number; minutes: number }

/** Invoiced plus still-unbilled billable value per tracked hour (billable or not); `undefined` under an hour or without income. */
export function effectiveRate(hub: Pick<ClientHub, "invoices" | "timeEntries" | "timesheets">, currency: string | undefined): EffectiveRate | undefined {
  if (!currency) return undefined;
  const minutes = hub.timeEntries.reduce((n, e) => n + e.minutes, 0);
  const invoiced = hub.invoices.filter((i) => i.currency === currency).reduce((n, i) => n + Math.round(i.amount * 100), 0);
  const priced = hub.timeEntries.filter((e) => e.billable && e.currency === currency && e.rateMinorPerHour !== undefined);
  const invoicedSheets = new Set(hub.timesheets.filter((s) => s.status === "invoiced").map((s) => s.id));
  const unbilled = priced.filter((e) => !e.lockedBy || !invoicedSheets.has(e.lockedBy)).reduce((n, e) => n + (entryAmount(e) ?? 0), 0);
  const earnedMinor = invoiced + unbilled;
  if (minutes < 60 || earnedMinor <= 0) return undefined;
  const pricedMinutes = priced.reduce((n, e) => n + e.minutes, 0);
  const listMinor = pricedMinutes && priced.some((e) => e.rateMinorPerHour) ? Math.round(priced.reduce((n, e) => n + (entryAmount(e) ?? 0), 0) * 60 / pricedMinutes) : undefined;
  return { currency, rateMinor: Math.round(earnedMinor * 60 / minutes), listMinor, earnedMinor, minutes };
}
