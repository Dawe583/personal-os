import { diffDays } from "./dates";
import type { DayKey, Invoice } from "./types";

export const DEFAULT_TERMS = 14;
export const FLAT_RATES = [30, 40, 60, 80] as const;
export const MAX_INVOICE_TEXT = 2000;

export type InvoiceStatus = "paid" | "overdue" | "open";

export function invoiceStatus(inv: Pick<Invoice, "paidOn" | "due">, today: DayKey): InvoiceStatus {
  if (inv.paidOn) return "paid";
  return inv.due < today ? "overdue" : "open";
}

/** Unpaid invoices past their due date, longest overdue first. */
export function overdueInvoices(invoices: Invoice[], today: DayKey): { invoice: Invoice; days: number }[] {
  return invoices
    .filter((i) => invoiceStatus(i, today) === "overdue")
    .map((invoice) => ({ invoice, days: diffDays(today, invoice.due) }))
    .sort((a, b) => b.days - a.days || a.invoice.number.localeCompare(b.invoice.number));
}

/** The next number in the year's `YYYYNNN` sequence. */
export function nextInvoiceNumber(invoices: Pick<Invoice, "number">[], year: number): string {
  const re = new RegExp(`^${year}(\\d{3,})$`);
  const last = Math.max(0, ...invoices.map((i) => Number(re.exec(i.number)?.[1] ?? 0)));
  return `${year}${String(last + 1).padStart(3, "0")}`;
}

const paidIn = (invoices: Invoice[], year: number, currency: string) => invoices.filter((i) => i.paidOn?.startsWith(`${year}-`) && i.currency === currency);

/** Paid income per calendar month of `year` in one currency. */
export function incomeByMonth(invoices: Invoice[], year: number, currency: string): number[] {
  const months = Array<number>(12).fill(0);
  for (const i of paidIn(invoices, year, currency)) months[Number(i.paidOn!.slice(5, 7)) - 1] += i.amount;
  return months.map((n) => Math.round(n * 100) / 100);
}

export function incomeByClient(invoices: Invoice[], year: number, currency: string): { client: string; total: number; count: number }[] {
  const by = new Map<string, { client: string; total: number; count: number }>();
  for (const i of paidIn(invoices, year, currency)) {
    const key = i.client.toLocaleLowerCase();
    const row = by.get(key) ?? { client: i.client, total: 0, count: 0 };
    row.total += i.amount;
    row.count++;
    by.set(key, row);
  }
  return [...by.values()].sort((a, b) => b.total - a.total || a.client.localeCompare(b.client));
}

/** Unpaid totals per currency. */
export function outstanding(invoices: Invoice[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const i of invoices) if (!i.paidOn) out[i.currency] = (out[i.currency] ?? 0) + i.amount;
  return out;
}

/** Income minus flat-rate expenses (paušální výdaje), the estimated tax base. */
export const taxBase = (income: number, flatRate: number) => Math.round(income * (1 - flatRate / 100) * 100) / 100;

/** Years with an issued or paid invoice, plus `current`, newest first. */
export function invoiceYears(invoices: Invoice[], current: number): number[] {
  const years = new Set([current]);
  for (const i of invoices) {
    years.add(Number(i.issued.slice(0, 4)));
    if (i.paidOn) years.add(Number(i.paidOn.slice(0, 4)));
  }
  return [...years].sort((a, b) => b - a);
}

const cell = (v: string | number | undefined) => {
  if (typeof v !== "string") return v === undefined ? "" : String(v);
  const formulaLike = /^[\t\r\n]|^\s*[=+\-@＝＋－＠]/.test(v);
  const text = formulaLike ? `'${v}` : v;
  return formulaLike || /[",;\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

/** The invoices issued or paid in `year`, as CSV for the tax return. */
export function invoicesCsv(invoices: Invoice[], year: number): { csv: string; count: number } {
  const rows = invoices
    .filter((i) => i.issued.startsWith(`${year}-`) || i.paidOn?.startsWith(`${year}-`))
    .sort((a, b) => a.issued.localeCompare(b.issued) || a.number.localeCompare(b.number))
    .map((i) => [i.number, i.client, i.issued, i.due, i.paidOn, i.amount, i.currency, i.description].map(cell).join(","));
  const csv = ["number,client,issued,due,paid,amount,currency,description", ...rows].join("\n") + "\n";
  return { csv, count: rows.length };
}
