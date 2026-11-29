import { strToU8, zipSync } from "fflate";
import { toCsv } from "./csv";
import { quarterOf, quarterPacket, type Expense, type Quarter } from "./expenses";
import { invoicesCsv, isdocXml, variableSymbol, type InvoiceSupplier } from "./invoices";
import type { BudgetCategory, BankAccount, DayKey, Invoice, Transaction } from "./types";

/** Balíček pro účetní: one quarter or a whole year of invoices, expenses with receipts and bank transactions. */

export interface AccountingPeriod {
  year: number;
  /** 1–4; absent means the whole year. */
  quarter?: number;
}

export function periodRange(p: AccountingPeriod): { from: DayKey; to: DayKey } {
  if (!p.quarter) return { from: `${p.year}-01-01`, to: `${p.year}-12-31` };
  const start = (p.quarter - 1) * 3 + 1;
  const end = start + 2;
  const last = new Date(Date.UTC(p.year, end, 0)).getUTCDate();
  return { from: `${p.year}-${String(start).padStart(2, "0")}-01`, to: `${p.year}-${String(end).padStart(2, "0")}-${last}` };
}

export const periodLabel = (p: AccountingPeriod) => (p.quarter ? `Q${p.quarter} ${p.year}` : String(p.year));
export const periodSlug = (p: AccountingPeriod) => (p.quarter ? `${p.year}-Q${p.quarter}` : String(p.year));
export const periodLockId = (p: AccountingPeriod) => `lock-${periodSlug(p)}`;

const inRange = (day: DayKey | undefined, { from, to }: { from: DayKey; to: DayKey }) => !!day && from <= day && day <= to;

export interface AccountantInput {
  period: AccountingPeriod;
  invoices: Invoice[];
  expenses: Expense[];
  transactions: Transaction[];
  categories: BudgetCategory[];
  accounts: BankAccount[];
  /** Budget currency the transactions are kept in. */
  currency: string;
  supplier: InvoiceSupplier;
}

export interface AccountantPacket {
  invoices: Invoice[];
  expenses: Expense[];
  transactions: Transaction[];
  receipts: { blobKey: string; name: string }[];
  /** Text files of the ZIP by path; receipts are added when the ZIP is built. */
  files: Record<string, string>;
  /** Invoices ISDOC cannot carry (non-CZK); they stay in CSV and Pohoda XML. */
  skippedIsdoc: number;
}

const xml = (v: string | number) => String(v).replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);
const money = (n: number) => n.toFixed(2);
const fileSafe = (s: string) => s.replace(/[^\w.-]+/g, "_").slice(0, 120) || "doklad";

function pohodaAmounts(prefix: "inv" | "bnk", total: number, currency: string, vat?: number) {
  const tag = prefix === "inv" ? "invoiceSummary" : "bankSummary";
  // shortcut: a known VAT amount is booked at the standard rate; split rates per line when receipts carry them.
  const home = vat ? `<typ:priceHigh>${money(total - vat)}</typ:priceHigh><typ:priceHighVAT>${money(vat)}</typ:priceHighVAT><typ:priceHighSum>${money(total)}</typ:priceHighSum>` : `<typ:priceNone>${money(total)}</typ:priceNone>`;
  const body = currency === "CZK"
    ? `<${prefix}:homeCurrency>${home}</${prefix}:homeCurrency>`
    : `<${prefix}:foreignCurrency><typ:currency><typ:ids>${xml(currency)}</typ:ids></typ:currency><typ:priceSum>${money(total)}</typ:priceSum></${prefix}:foreignCurrency>`;
  return `<${prefix}:${tag}>${prefix === "inv" ? "<inv:roundingDocument>none</inv:roundingDocument>" : ""}${body}</${prefix}:${tag}>`;
}

const partner = (prefix: "inv" | "bnk", company: string) => company.trim() ? `<${prefix}:partnerIdentity><typ:address><typ:company>${xml(company.trim().slice(0, 255))}</typ:company></typ:address></${prefix}:partnerIdentity>` : "";

/** Stormware Pohoda XML data pack (schema version 2): issued invoices, received documents from expenses and bank movements. */
export function pohodaXml(packet: Pick<AccountantPacket, "invoices" | "expenses" | "transactions">, period: AccountingPeriod, currencyOf: (t: Transaction) => string, businessId = ""): string {
  const items: string[] = [];
  for (const inv of packet.invoices) {
    items.push(`<dat:dataPackItem version="2.0" id="inv-${xml(inv.id)}"><inv:invoice version="2.0"><inv:invoiceHeader>`
      + `<inv:invoiceType>issuedInvoice</inv:invoiceType><inv:number><typ:numberRequested>${xml(inv.number)}</typ:numberRequested></inv:number>`
      + `<inv:symVar>${variableSymbol(inv.number)}</inv:symVar><inv:date>${inv.issued}</inv:date><inv:dateTax>${inv.issued}</inv:dateTax><inv:dateDue>${inv.due}</inv:dateDue>`
      + `<inv:text>${xml((inv.description || inv.number).slice(0, 240))}</inv:text>${partner("inv", inv.client)}`
      + `<inv:paymentType><typ:paymentType>draft</typ:paymentType></inv:paymentType></inv:invoiceHeader>`
      + `${pohodaAmounts("inv", inv.amount, inv.currency)}</inv:invoice></dat:dataPackItem>`);
  }
  for (const e of packet.expenses) {
    const total = e.totalMinor / 100;
    items.push(`<dat:dataPackItem version="2.0" id="exp-${xml(e.id)}"><inv:invoice version="2.0"><inv:invoiceHeader>`
      + `<inv:invoiceType>receivedInvoice</inv:invoiceType><inv:date>${e.date}</inv:date><inv:dateTax>${e.date}</inv:dateTax><inv:dateAccounting>${e.date}</inv:dateAccounting>`
      + `<inv:text>${xml([e.vendor, e.note].filter(Boolean).join(" – ").slice(0, 240) || e.category)}</inv:text>${partner("inv", e.vendor ?? "")}`
      + `<inv:paymentType><typ:paymentType>${e.paidBy === "personal" ? "cash" : "draft"}</typ:paymentType></inv:paymentType></inv:invoiceHeader>`
      + `${pohodaAmounts("inv", total, e.currency, e.vatMinor === undefined ? undefined : e.vatMinor / 100)}</inv:invoice></dat:dataPackItem>`);
  }
  for (const t of packet.transactions) {
    items.push(`<dat:dataPackItem version="2.0" id="bnk-${xml(t.id)}"><bnk:bank version="2.0"><bnk:bankHeader>`
      + `<bnk:bankType>${t.amount < 0 ? "expense" : "receipt"}</bnk:bankType><bnk:datePayment>${t.date}</bnk:datePayment>`
      + `<bnk:text>${xml(t.description.slice(0, 240) || "-")}</bnk:text></bnk:bankHeader>`
      + `${pohodaAmounts("bnk", Math.abs(t.amount), currencyOf(t))}</bnk:bank></dat:dataPackItem>`);
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<dat:dataPack xmlns:dat="http://www.stormware.cz/schema/version_2/data.xsd" xmlns:inv="http://www.stormware.cz/schema/version_2/invoice.xsd" xmlns:bnk="http://www.stormware.cz/schema/version_2/bank.xsd" xmlns:typ="http://www.stormware.cz/schema/version_2/type.xsd" version="2.0" id="personal-os-${periodSlug(period)}" ico="${xml(businessId)}" application="Personal OS" note="${xml(periodLabel(period))}">
${items.join("\n")}
</dat:dataPack>
`;
}

/** The whole packet for a period, built from Expenses' quarter packets, Invoices' ISDOC and CSV, and the budget's bank transactions. */
export function accountantPacket(input: AccountantInput): AccountantPacket {
  const { period } = input;
  const range = periodRange(period);
  const slug = periodSlug(period);
  const quarters: Quarter[] = period.quarter ? [{ year: period.year, quarter: period.quarter }] : [1, 2, 3, 4].map((quarter) => ({ year: period.year, quarter }));
  const parts = quarters.map((q) => quarterPacket(input.expenses, q));
  const expenseRows = [parts[0].rows[0], ...parts.flatMap((p) => p.rows.slice(1))];
  const expenses = input.expenses.filter((e) => quarters.some((q) => { const d = quarterOf(e.date); return d.year === q.year && d.quarter === q.quarter; }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
  const invoices = input.invoices.filter((i) => inRange(i.issued, range)).sort((a, b) => a.issued.localeCompare(b.issued) || a.number.localeCompare(b.number));
  const transactions = input.transactions.filter((t) => inRange(t.date, range)).sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
  const category = new Map(input.categories.map((c) => [c.id, c.name]));
  const account = new Map(input.accounts.map((a) => [a.id, a]));
  // Bank-synced movements keep their account's currency; manual and CSV ones are in the budget currency.
  const currencyOf = (t: Transaction) => (t.accountId && account.get(t.accountId)?.currency) || input.currency;

  const files: Record<string, string> = {
    [`pohoda-${slug}.xml`]: pohodaXml({ invoices, expenses, transactions }, period, currencyOf, input.supplier.profile?.businessId),
    [`csv/invoices-${slug}.csv`]: "\ufeff" + invoicesCsv(invoices, period.year).csv,
    [`csv/expenses-${slug}.csv`]: "\ufeff" + expenseRows.map((r) => r.join(";")).join("\r\n") + "\r\n",
    [`csv/bank-transactions-${slug}.csv`]: "\ufeff" + toCsv([
      ["date", "amount", "currency", "description", "category", "account", "bank_ref"],
      ...transactions.map((t) => [t.date, money(t.amount), currencyOf(t), t.description, t.categoryId ? category.get(t.categoryId) : "", t.accountId ? account.get(t.accountId)?.name : "", t.bankRef]),
    ]),
  };
  let skippedIsdoc = 0;
  for (const inv of invoices) {
    if (inv.currency !== "CZK") { skippedIsdoc++; continue; }
    files[`isdoc/${fileSafe(inv.number)}.isdoc`] = isdocXml(inv, input.supplier, inv.client);
  }
  return { invoices, expenses, transactions, receipts: parts.flatMap((p) => p.receipts), files, skippedIsdoc };
}

/** One ZIP: Pohoda XML, ISDOC per invoice, CSVs and the receipts read through `readReceipt` (missing ones are skipped). */
export async function accountantZip(packet: AccountantPacket, readReceipt: (blobKey: string) => Promise<Blob | undefined>): Promise<Uint8Array> {
  const files: Record<string, Uint8Array> = Object.fromEntries(Object.entries(packet.files).map(([path, text]) => [path, strToU8(text)]));
  for (const r of packet.receipts) {
    const blob = await readReceipt(r.blobKey);
    if (blob) files[`receipts/${r.name}`] = new Uint8Array(await blob.arrayBuffer());
  }
  return zipSync(files);
}
