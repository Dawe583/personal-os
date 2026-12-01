import type { DayKey, ID } from "./types";

/** Pure rules of the Expenses and receipts module. Money stays in integer minor units; VAT unknown stays `undefined`. */

export const EXPENSE_CATEGORIES = ["material", "travel", "software", "equipment", "services", "phone", "office", "marketing", "education", "other"] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const PAID_BY = ["business", "card", "cash", "personal"] as const;
export type PaidBy = (typeof PAID_BY)[number];

export interface ExpenseReceipt {
  blobKey: string;
  mime: string;
  name: string;
}

export interface Expense {
  id: ID;
  date: DayKey;
  vendor?: string;
  /** Seller's IČO read off the receipt by the on-device scan. */
  vendorIco?: string;
  totalMinor: number;
  currency: string;
  /** VAT in minor units; `undefined` when unknown, never assumed. */
  vatMinor?: number;
  category: ExpenseCategory;
  paidBy: PaidBy;
  jobId?: ID;
  assetId?: ID;
  /** Image or PDF in the attachments object-store. */
  receipt?: ExpenseReceipt;
  /** User flag — what the user books against taxes. Not tax advice. */
  deductible: boolean;
  note?: string;
  /** Budget transaction this expense was booked as; one expense books once. */
  transactionId?: ID;
  createdAt: string;
  updatedAt: string;
}

export const MAX_EXPENSES = 50_000;
const MAX_MONEY = 100_000_000_000;
const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown, max = 2000): v is string => typeof v === "string" && v.length <= max && !v.includes("\0");
const id = (v: unknown): v is string => text(v, 100) && !!v.trim();
const optional = (v: unknown, check: (v: unknown) => boolean) => v === undefined || check(v);
const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !v.startsWith("0000") && Number.isFinite(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
const isInstant = (v: unknown): v is string => typeof v === "string" && Number.isFinite(Date.parse(v));
const isMinor = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0 && v <= MAX_MONEY;
const isCurrency = (v: unknown): v is string => typeof v === "string" && /^[A-Z]{3}$/.test(v);

const validReceipt = (v: unknown): v is ExpenseReceipt =>
  obj(v) && text(v.blobKey, 100) && !!v.blobKey.trim() && text(v.mime, 100) && text(v.name, 300);

/** Shared boundary for backups and store actions. */
export function validExpense(v: unknown): v is Expense {
  return obj(v) && id(v.id) && isDay(v.date)
    && isMinor(v.totalMinor) && v.totalMinor > 0 && isCurrency(v.currency)
    && (EXPENSE_CATEGORIES as readonly string[]).includes(v.category as string)
    && (PAID_BY as readonly string[]).includes(v.paidBy as string)
    && typeof v.deductible === "boolean"
    && optional(v.vendor, (s: unknown) => text(s, 200)) && optional(v.vatMinor, isMinor)
    && optional(v.vendorIco, (s: unknown) => text(s, 20))
    && optional(v.jobId, id) && optional(v.assetId, id)
    && optional(v.receipt, validReceipt)
    && optional(v.note, (n: unknown) => text(n, 2000)) && optional(v.transactionId, id)
    && isInstant(v.createdAt) && isInstant(v.updatedAt);
}

export interface ExpenseFilter {
  /** `YYYY-MM`; all months when missing. */
  month?: string;
  category?: ExpenseCategory;
}

export interface CurrencyTotal {
  currency: string;
  totalMinor: number;
  /** Sum of the listed VAT; `undefined` while any expense in the set is unpriced for VAT. */
  vatMinor?: number;
  count: number;
}

const inFilter = (e: Expense, filter: ExpenseFilter) =>
  (!filter.month || e.date.startsWith(`${filter.month}-`)) && (!filter.category || e.category === filter.category);

/** Per-currency sums of the filtered expenses, currencies in first-seen order. */
export function expenseTotals(expenses: Expense[], filter: ExpenseFilter = {}): CurrencyTotal[] {
  const totals = new Map<string, CurrencyTotal>();
  for (const e of expenses) {
    if (!inFilter(e, filter)) continue;
    let row = totals.get(e.currency);
    if (!row) {
      row = { currency: e.currency, totalMinor: 0, vatMinor: 0, count: 0 };
      totals.set(e.currency, row);
    }
    row.totalMinor += e.totalMinor;
    row.count += 1;
    if (e.vatMinor === undefined) row.vatMinor = undefined;
    else if (row.vatMinor !== undefined) row.vatMinor += e.vatMinor;
  }
  return [...totals.values()];
}

/** Months present in the data, newest first — the month filter's options. */
export function expenseMonths(expenses: Expense[]): string[] {
  return [...new Set(expenses.map((e) => e.date.slice(0, 7)))].sort().reverse();
}

export interface Quarter {
  year: number;
  /** 1–4. */
  quarter: number;
}

/** The quarter a day falls in, and the quarter before it. */
export function quarterOf(day: DayKey, shift = 0): Quarter {
  let year = Number(day.slice(0, 4));
  let quarter = Math.floor((Number(day.slice(5, 7)) - 1) / 3) + 1 + shift;
  while (quarter < 1) { quarter += 4; year -= 1; }
  while (quarter > 4) { quarter -= 4; year += 1; }
  return { year, quarter };
}

const inQuarter = (e: Expense, q: Quarter) => {
  const d = quarterOf(e.date);
  return d.year === q.year && d.quarter === q.quarter;
};

export interface QuarterPacket {
  /** Ordered `;`-separated CSV rows, header first; join with CRLF and prepend a BOM before download. */
  rows: string[][];
  /** Receipt blob keys of the quarter's expenses, in row order without gaps. */
  receipts: { blobKey: string; name: string }[];
  count: number;
}

// Spreadsheet cells: strip separators and neutralize formula leading chars so a
// hostile receipt name or note stays text when the CSV is opened in Excel/Sheets.
const cell = (v: string | number | undefined) => {
  const s = String(v ?? "").replace(/[;\r\n]+/g, " ").trim();
  return /^[=+\-@\t]/.test(s) ? `'${s}` : s;
};

// ZIP/CSV receipt filename, unique per expense so same-named files don't
// collide; byte-truncated so id + name stays under the 255-byte filename limit.
export const receiptFileName = (e: Expense) => {
  const encoder = new TextEncoder();
  const clip = (s: string, max: number) => { while (s.length && encoder.encode(s).length > max) s = s.slice(0, -4); return s; };
  const prefix = clip(`${e.id}-`, 255);
  return `${prefix}${clip(e.receipt?.name ?? "", 255 - encoder.encode(prefix).length)}`;
};

/** The accountant packet: one ordered row per expense of the quarter plus the receipts to zip. */
export function quarterPacket(expenses: Expense[], q: Quarter): QuarterPacket {
  return expensePacket(expenses.filter((e) => inQuarter(e, q)));
}

export function expensePacket(expenses: Expense[]): QuarterPacket {
  const items = [...expenses].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
  const rows: string[][] = [
    ["date", "vendor", "ico", "total", "currency", "vat", "category", "paid_by", "deductible", "receipt", "note"],
    ...items.map((e) => [
      e.date,
      cell(e.vendor),
      cell(e.vendorIco),
      (e.totalMinor / 100).toFixed(2).replace(".", ","),
      e.currency,
      e.vatMinor === undefined ? "" : (e.vatMinor / 100).toFixed(2).replace(".", ","),
      e.category,
      e.paidBy,
      e.deductible ? "1" : "0",
      e.receipt ? cell(receiptFileName(e)) : "",
      cell(e.note),
    ]),
  ];
  return { rows, receipts: items.filter((e) => e.receipt).map((e) => ({ blobKey: e.receipt!.blobKey, name: receiptFileName(e) })), count: items.length };
}

/** Per-currency sums of the user's deductible expenses in `taxYear` — Taxes' actual-expenses input. */
export function deductibleTotal(expenses: Expense[], taxYear: number): CurrencyTotal[] {
  return expenseTotals(expenses.filter((e) => e.deductible && e.date.startsWith(`${taxYear}-`)));
}

/** Paid personally and deductible — the "pay yourself back" list, oldest first. */
export function reimbursable(expenses: Expense[]): Expense[] {
  return expenses.filter((e) => e.paidBy === "personal" && e.deductible).sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
}

/** Receipts still on the default category — the Studio "to sort" signal. */
export function uncategorized(expenses: Expense[]): Expense[] {
  return expenses.filter((e) => e.receipt && e.category === "other");
}
