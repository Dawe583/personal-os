import { detectDelimiter, parseCsv } from "@/lib/csv";
import { normalizeBankVariableSymbol } from "@/lib/invoice-payments";
import type { Budget, BudgetCategory, DayKey, ID, Transaction } from "@/lib/types";

export { emptyBudget } from "@/lib/seed";

export const MAX_TRANSACTIONS = 20000;
export const MAX_CATEGORIES = 100;

/** `1 234,50`, `-1,234.50 CZK`, `−99`, `(12.00)` as a number; undefined when it is not one. */
export function parseAmount(raw: string): number | undefined {
  let text = raw.replace(/[\s\u00a0\u202f]/g, "").replace(/[\u2212\u2013]/g, "-").replace(/[^\d.,()+-]/g, "");
  const negative = /^\(.*\)$/.test(text) || /^-|-$/.test(text);
  text = text.replace(/[()+-]/g, "");
  if (!/\d/.test(text)) return undefined;
  const decimal = text.includes(",") && text.includes(".")
    ? (text.lastIndexOf(",") > text.lastIndexOf(".") ? "," : ".")
    : [",", "."].find((sep) => text.split(sep).length === 2 && !new RegExp(`\\${sep}\\d{3}$`).test(text)) ?? "";
  const cut = decimal ? text.lastIndexOf(decimal) : text.length;
  const whole = text.slice(0, cut);
  const fraction = text.slice(cut + 1);
  const value = Number(`${whole.replace(/[.,]/g, "")}.${fraction || "0"}`);
  if (!Number.isFinite(value)) return undefined;
  return Math.round((negative ? -value : value) * 100) / 100;
}

/** `21.11.2026`, `21. 11. 2026`, `2026-11-21`, `21/11/2026`, with an optional time after it, as a day key. */
export function parseBankDate(raw: string): DayKey | undefined {
  const text = raw.trim();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(text);
  const local = /^(\d{1,2})\s*[./-]\s*(\d{1,2})\s*[./-]\s*(\d{2}|\d{4})(?!\d)/.exec(text);
  const [y, m, d] = iso ? [iso[1], iso[2], iso[3]] : local ? [local[3].length === 2 ? `20${local[3]}` : local[3], local[2], local[1]] : [];
  if (!y) return undefined;
  const date = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
  if (date.getUTCMonth() !== Number(m) - 1 || date.getUTCDate() !== Number(d)) return undefined;
  return date.toISOString().slice(0, 10);
}

export interface Columns {
  date: number;
  amount?: number;
  /** Separate money-out and money-in columns, used when there is no signed amount column. */
  debit?: number;
  credit?: number;
  currency?: number;
  variableSymbol?: number;
  description: number[];
}

const HEADERS = {
  date: /^(datum|date|booking date|datum zaúčtování|datum transakce|datum provedení|transaction date|posted|zaúčtováno)/,
  amount: /^(částka|castka|amount|objem|suma|hodnota|value)/,
  debit: /(debit|výdaj|vydaj|withdrawal|money out|odchozí)/,
  credit: /(credit|příjem|prijem|deposit|money in|příchozí)/,
  currency: /^(měna|mena|currency|ccy)$/,
  dateLike: /(datum|date)/,
  description: /(popis|description|zpráva|zprava|message|protistrana|název protiúčtu|nazev|merchant|payee|obchodník|poznámka|poznamka|note|details|reference)/,
};

/** Finds the date, amount and description columns from a bank statement's header row. */
export function detectColumns(header: string[]): Columns | undefined {
  const names = header.map((h) => h.trim().toLowerCase());
  const find = (pattern: RegExp, skip: number[] = []) => names.findIndex((n, i) => !skip.includes(i) && pattern.test(n));
  const date = find(HEADERS.date);
  // `Value date` is a date and `Amount (debit)` is unsigned money out, so neither is a signed amount; `Amount (debit/credit)` is.
  const notAmount = names.flatMap((n, i) => (HEADERS.dateLike.test(n) || HEADERS.debit.test(n) !== HEADERS.credit.test(n) ? [i] : []));
  const amount = find(HEADERS.amount, [date, ...notAmount]);
  const debit = amount < 0 ? find(HEADERS.debit, [date]) : -1;
  const credit = amount < 0 ? find(HEADERS.credit, [date, debit]) : -1;
  const currency = find(HEADERS.currency, [date, amount, debit, credit]);
  const variableSymbol = find(/^(variabilní symbol|variabilni symbol|variable symbol|vs|v\.\s*s\.)$/);
  const used = [date, amount, debit, credit, currency, variableSymbol];
  const description = names.map((n, i) => (!used.includes(i) && HEADERS.description.test(n) ? i : -1)).filter((i) => i >= 0).slice(0, 3);
  if (date < 0 || (amount < 0 && (debit < 0 || credit < 0))) return undefined;
  return { date, ...(amount >= 0 ? { amount } : { debit, credit }), ...(currency >= 0 ? { currency } : {}), ...(variableSymbol >= 0 ? { variableSymbol } : {}), description };
}

/** Lowercased first words of a description without numbers, so `KAUFLAND 1234 PRAHA` and `Kaufland 99 Praha` match. */
export function payeeKey(description: string): string {
  return description.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z\s]/g, " ").split(/\s+/).filter((w) => w.length > 1).slice(0, 3).join(" ");
}

/** The category last given to a transaction with the same payee, so a later correction wins. */
export function suggestCategory(description: string, transactions: Transaction[]): ID | undefined {
  const key = payeeKey(description);
  if (!key) return undefined;
  const at = (t: Transaction) => t.categorizedAt ?? t.createdAt;
  let best: Transaction | undefined;
  for (const t of transactions) if (t.categoryId && payeeKey(t.description) === key && (!best || at(t) > at(best) || (at(t) === at(best) && t.date > best.date))) best = t;
  return best?.categoryId;
}

const fingerprint = (t: Pick<Transaction, "date" | "amount" | "description">) => `${t.date}|${t.amount}|${t.description.trim().toLowerCase()}`;
type StatementRow = Omit<Transaction, "id">;
export type BankReference = Required<Pick<Transaction, "bankCurrency" | "bankVariableSymbol">>;
const referenceKey = (tx: StatementRow) => tx.bankVariableSymbol && tx.bankCurrency ? `${tx.bankCurrency}:${tx.bankVariableSymbol}` : "";
function groupBy<T>(items: T[], keyFor: (item: T) => string) {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = keyFor(item);
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return groups;
}

export interface ImportResult {
  added: StatementRow[];
  backfills: Map<ID, BankReference>;
  possibleDuplicates: Set<StatementRow>;
  duplicates: number;
  skipped: number;
  /** Rows in another currency than the budget's, left out rather than counted at the wrong value. */
  foreign: number;
  /** False when no header row with a date and an amount was found. */
  recognized: boolean;
}

/**
 * Reads a bank statement CSV. Rows already in `existing` are left out (a statement can be imported again safely),
 * and new rows get the category last used for their payee.
 */
export function importStatement(text: string, existing: Transaction[], createdAt: string, currency?: string): ImportResult {
  let rows: string[][] = [];
  let headerAt = -1;
  // Commas inside descriptions can outnumber the real delimiter, so take the first one that yields a header.
  for (const delimiter of new Set([detectDelimiter(text), ";", ",", "\t"])) {
    rows = parseCsv(text, delimiter);
    headerAt = rows.findIndex((row) => detectColumns(row));
    if (headerAt >= 0) break;
  }
  const result: ImportResult = { added: [], backfills: new Map(), possibleDuplicates: new Set(), duplicates: 0, skipped: 0, foreign: 0, recognized: headerAt >= 0 };
  if (headerAt < 0) return { ...result, skipped: rows.length };
  const columns = detectColumns(rows[headerAt])!;
  const incoming: StatementRow[] = [];
  for (const row of rows.slice(headerAt + 1)) {
    const date = parseBankDate(row[columns.date] ?? "");
    const amount = columns.amount !== undefined
      ? parseAmount(row[columns.amount] ?? "")
      : (() => {
          const out = parseAmount(row[columns.debit!] ?? "");
          const into = parseAmount(row[columns.credit!] ?? "");
          return out === undefined && into === undefined ? undefined : (into ?? 0) - Math.abs(out ?? 0);
        })();
    if (!date || amount === undefined || amount === 0) {
      result.skipped++;
      continue;
    }
    const amountCell = row[columns.amount ?? (amount > 0 ? columns.credit! : columns.debit!)] ?? "";
    const code = (columns.currency !== undefined ? row[columns.currency] : undefined)?.trim().toUpperCase()
      || /\b[A-Z]{3}\b/.exec(amountCell)?.[0]
      || (/kč/i.test(amountCell) ? "CZK" : undefined);
    if (currency && code && /^[A-Z]{3}$/.test(code) && code !== currency) {
      result.foreign++;
      continue;
    }
    const description = [...new Set(columns.description.map((i) => row[i]?.trim()).filter(Boolean))].join(" · ").slice(0, 200);
    const bankVariableSymbol = columns.variableSymbol === undefined ? undefined : normalizeBankVariableSymbol(row[columns.variableSymbol] ?? "");
    const bankCurrency = code;
    incoming.push({ date, amount, description, fromBankCsv: true, ...(bankVariableSymbol && bankCurrency && /^[A-Z]{3}$/.test(bankCurrency) ? { bankVariableSymbol, bankCurrency } : {}), createdAt });
  }
  const duplicates = new Set<StatementRow>();
  const possibleDuplicates = new Set<StatementRow>();
  const previous = groupBy(existing, fingerprint);
  for (const [key, group] of groupBy(incoming, fingerprint)) {
    const before = previous.get(key);
    if (!before?.length) continue;
    const byReference = groupBy(before, referenceKey);
    const unreferenced = byReference.get("") ?? [];
    const referenceLess = unreferenced.filter((tx) => tx.fromBankCsv);
    const pending: StatementRow[] = [];
    // Retain multiplicity, but consume exact references before considering legacy rows.
    for (const tx of group) {
      const ref = referenceKey(tx);
      if (ref && byReference.get(ref)?.pop()) duplicates.add(tx);
      else pending.push(tx);
    }
    const referenced = pending.filter((tx) => referenceKey(tx));
    const lone = referenceLess.length === 1 ? referenceLess[0] : undefined;
    let remaining = [...byReference.values()].reduce((sum, list) => sum + list.length, 0);
    if (lone && pending.length === 1 && referenced.length === 1) {
      const tx = referenced[0];
      const { bankCurrency, bankVariableSymbol } = tx;
      if (bankCurrency && bankVariableSymbol) {
        result.backfills.set(lone.id, { bankCurrency, bankVariableSymbol });
        duplicates.add(tx);
      }
    } else if (unreferenced.length) {
      for (const tx of referenced) possibleDuplicates.add(tx);
    }
    for (const tx of pending) {
      if (!referenceKey(tx) && remaining > 0) {
        duplicates.add(tx);
        remaining--;
      }
    }
  }
  result.duplicates = duplicates.size;
  for (const tx of incoming) {
    if (duplicates.has(tx)) continue;
    const categoryId = suggestCategory(tx.description, existing);
    const row = { ...tx, ...(categoryId ? { categoryId } : {}) };
    result.added.push(row);
    if (possibleDuplicates.has(tx)) result.possibleDuplicates.add(row);
  }
  return result;
}

export interface CategorySpend {
  category: BudgetCategory;
  /** Money out this month as a positive number (money in for an income category). */
  total: number;
  /** 0 to 1+ of the monthly limit, when there is one. */
  share?: number;
}

export interface MonthSummary {
  income: number;
  spent: number;
  net: number;
  /** Sum of the limits of expense categories. */
  limit: number;
  categories: CategorySpend[];
  uncategorized: number;
  transactions: Transaction[];
}

export const monthOf = (day: DayKey) => day.slice(0, 7);

export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return d.toISOString().slice(0, 7);
}

export function summarizeMonth(budget: Budget, month: string): MonthSummary {
  const transactions = budget.transactions.filter((t) => monthOf(t.date) === month).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  const totals = new Map<ID, number>();
  let income = 0;
  let spent = 0;
  let uncategorized = 0;
  // A link to a category deleted elsewhere (e.g. on another synced device) counts as uncategorized.
  const known = new Set(budget.categories.map((c) => c.id));
  for (const t of transactions) {
    if (t.amount > 0) income += t.amount;
    else spent -= t.amount;
    if (t.categoryId && known.has(t.categoryId)) totals.set(t.categoryId, (totals.get(t.categoryId) ?? 0) + t.amount);
    else if (t.amount < 0) uncategorized -= t.amount;
  }
  const categories = budget.categories.map((category) => {
    const raw = totals.get(category.id) ?? 0;
    const total = round(category.income ? raw : -raw) + 0;
    return { category, total, ...(category.limit ? { share: total / category.limit } : {}) };
  });
  const limit = budget.categories.reduce((sum, c) => sum + (!c.income && c.limit ? c.limit : 0), 0);
  return { income: round(income), spent: round(spent), net: round(income - spent), limit, categories, uncategorized: round(uncategorized), transactions };
}

const round = (n: number) => Math.round(n * 100) / 100;

/** How much of a month has gone by, 0 to 1, so spending can be compared with the time left. */
export function monthProgress(month: string, today: DayKey): number {
  if (monthOf(today) > month) return 1;
  if (monthOf(today) < month) return 0;
  const [y, m] = month.split("-").map(Number);
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Number(today.slice(8, 10)) / days;
}
