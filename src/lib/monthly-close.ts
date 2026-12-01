import { addMonthsClamped } from "./dates";
import { entryAmount, unbilled, type TimeEntry, type TimesheetPeriod } from "./time";
import type { DayKey, Invoice, Transaction } from "./types";

export const validCloseMonth = (month: string | null): month is string =>
  !!month && !month.startsWith("0000") && /^\d{4}-(0[1-9]|1[0-2])$/.test(month);

export function closeMonths(today: DayKey, dated: Iterable<string>, selected: string) {
  const months = new Set(Array.from({ length: 12 }, (_, i) => addMonthsClamped(today, -i).slice(0, 7)));
  months.add(selected);
  for (const date of dated) {
    const month = date.slice(0, 7);
    if (validCloseMonth(month)) months.add(month);
  }
  return [...months].sort((a, b) => b.localeCompare(a));
}

type ReportGroup = { client: string; currency: string; entryIds: string[]; minutes: number; amountMinor: number };

export function closeTime(entries: TimeEntry[], month: string) {
  const open = unbilled(entries.filter((entry) => entry.date.slice(0, 7) === month));
  const groups = new Map<string, ReportGroup>();
  let blockedMinutes = 0;
  for (const entry of open) {
    const client = entry.clientId;
    const currency = entry.currency;
    const amount = entryAmount(entry);
    if (!client?.trim() || !currency || amount === undefined) {
      blockedMinutes += entry.minutes;
      continue;
    }
    const key = JSON.stringify([client, currency]);
    const group = groups.get(key) ?? { client, currency, entryIds: [], minutes: 0, amountMinor: 0 };
    group.entryIds.push(entry.id);
    group.minutes += entry.minutes;
    group.amountMinor += amount;
    groups.set(key, group);
  }
  for (const [key, group] of groups) {
    if (group.amountMinor > 0) continue;
    blockedMinutes += group.minutes;
    groups.delete(key);
  }
  return { groups, blockedMinutes, minutes: open.reduce((sum, entry) => sum + entry.minutes, 0) };
}

/** Show linked invoices even when issued after the time-report month. The ZIP still uses issue dates. */
export function closeInvoices(invoices: Invoice[], reports: TimesheetPeriod[], month: string, suggestions?: ReadonlyMap<string, Transaction>) {
  const linkedIds = new Set(reports.filter((report) => report.month === month && report.status === "invoiced").map((report) => report.invoiceId));
  return invoices.filter((invoice) => invoice.issued.slice(0, 7) === month || invoice.paidOn?.slice(0, 7) === month || linkedIds.has(invoice.id) || suggestions?.get(invoice.id)?.date.slice(0, 7) === month)
    .sort((a, b) => Number(!!a.paidOn) - Number(!!b.paidOn) || b.issued.localeCompare(a.issued) || a.number.localeCompare(b.number));
}
