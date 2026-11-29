import type { Contract, Retainer } from "./contracts";
import { addDays, addMonthsClamped, diffDays } from "./dates";
import type { PaperworkProfile } from "./paperwork";
import { bankAccountOk } from "./paperwork";
import { offerTotals } from "./offers";
import type { InvoiceLine } from "./time";
import type { DayKey, ID, Invoice, InvoiceItem, Offer } from "./types";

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

export const MAX_INVOICE_ITEMS = 100;
const round2 = (n: number) => Math.round(n * 100) / 100;

export const itemTotal = (item: Pick<InvoiceItem, "quantity" | "unitPrice">) => round2(item.quantity * item.unitPrice);
export const itemsTotal = (items: readonly Pick<InvoiceItem, "quantity" | "unitPrice">[]) => round2(items.reduce((sum, item) => sum + itemTotal(item), 0));

export function validInvoiceItem(v: unknown): v is InvoiceItem {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  const i = v as Record<string, unknown>;
  const num = (n: unknown, min: number, max: number) => typeof n === "number" && Number.isFinite(n) && n >= min && n <= max;
  return typeof i.id === "string" && i.id.length > 0 && i.id.length <= 100
    && typeof i.title === "string" && !!i.title.trim() && i.title.length <= 300
    && num(i.quantity, 0.0001, 1e6) && num(i.unitPrice, -1e9, 1e9)
    && (i.unit === undefined || (typeof i.unit === "string" && i.unit.length <= 20));
}

/** Czech bank payment reference: the invoice number's digits, at most 10. */
export const variableSymbol = (number: string) => number.replace(/\D/g, "").slice(-10);

const mod97 = (digits: string) => [...digits].reduce((r, d) => (r * 10 + Number(d)) % 97, 0);
const ibanDigits = (iban: string) => (iban.slice(4) + iban.slice(0, 4)).replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));

/** IBAN from an IBAN or a Czech `prefix-number/bank` account; undefined when it does not check out. */
export function toIban(account: string | undefined): string | undefined {
  const raw = (account ?? "").replace(/\s/g, "").toUpperCase();
  if (/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(raw)) return mod97(ibanDigits(raw)) === 1 ? raw : undefined;
  const m = /^(?:(\d{1,6})-)?(\d{2,10})\/(\d{4})$/.exec(raw);
  if (!m || !bankAccountOk(raw)) return undefined;
  const bban = m[3] + (m[1] ?? "").padStart(6, "0") + m[2].padStart(10, "0");
  const check = 98 - mod97(ibanDigits(`CZ00${bban}`));
  return `CZ${String(check).padStart(2, "0")}${bban}`;
}

/** Account parts ISDOC wants for a Czech IBAN. */
function czechAccount(iban: string) {
  if (!iban.startsWith("CZ")) return undefined;
  const prefix = iban.slice(8, 14).replace(/^0+/, "");
  return { id: `${prefix ? `${prefix}-` : ""}${iban.slice(14).replace(/^0+/, "")}`, bank: iban.slice(4, 8) };
}

const spaydText = (v: string, max: number) => v.normalize("NFC").replace(/\*/g, "%2A").slice(0, max);

/** QR Platba (Short Payment Descriptor 1.0) payload; `instant` asks the bank for an instant payment. */
export function spayd(inv: Pick<Invoice, "number" | "amount" | "currency" | "due">, iban: string, opts: { instant?: boolean; payee?: string } = {}): string {
  const fields = [
    `ACC:${iban}`,
    `AM:${inv.amount.toFixed(2)}`,
    `CC:${inv.currency}`,
    `DT:${inv.due.replace(/-/g, "")}`,
    `MSG:${spaydText(inv.number, 60)}`,
    ...(opts.instant ? ["PT:IP"] : []),
    ...(opts.payee?.trim() ? [`RN:${spaydText(opts.payee.trim(), 35)}`] : []),
    ...(variableSymbol(inv.number) ? [`X-VS:${variableSymbol(inv.number)}`] : []),
  ];
  return `SPD*1.0*${fields.join("*")}`;
}

export const invoiceItems = (inv: Pick<Invoice, "items" | "amount" | "description" | "number">): InvoiceItem[] =>
  inv.items?.length ? inv.items : [{ id: "1", title: inv.description?.split("\n")[0]?.trim() || inv.number, quantity: 1, unitPrice: inv.amount }];

const hours = (minutes: number) => round2(minutes / 60);

/** Time `invoiceLines` as items: hourly when the rate explains the amount, else one lump line. */
export function itemsFromTime(lines: InvoiceLine[], newId: () => ID, untitled: string): InvoiceItem[] {
  return lines.filter((l) => l.amountMinor !== undefined).map((l) => {
    const quantity = hours(l.minutes);
    const unitPrice = (l.rateMinorPerHour ?? 0) / 100;
    const title = l.title.trim() || untitled;
    return quantity > 0 && itemTotal({ quantity, unitPrice }) === l.amountMinor! / 100
      ? { id: newId(), title, quantity, unit: "h", unitPrice }
      : { id: newId(), title, quantity: 1, unitPrice: l.amountMinor! / 100 };
  });
}

/** Offer work (with contingency), client expenses and discount as items summing to the quoted price; internal cost stays out. */
export function itemsFromOffer(offer: Offer, newId: () => ID, discountLabel: string): InvoiceItem[] {
  const buffer = (n: number) => Math.round(n * (100 + offer.contingencyPercent) / 100);
  const work: InvoiceItem[] = offer.work.filter((w) => w.minutes > 0).map((w) => {
    const price = buffer(Math.round(w.minutes * w.rateMinor / 60)) / 100;
    const quantity = hours(buffer(w.minutes)), unitPrice = w.rateMinor / 100;
    return itemTotal({ quantity, unitPrice }) === price
      ? { id: newId(), title: w.title, quantity, unit: "h", unitPrice }
      : { id: newId(), title: w.title, quantity: 1, unitPrice: price };
  });
  const totals = offerTotals(offer);
  // Per-line rounding can drift a few hellers from the quote; settle it on the last work line.
  const drift = round2(totals.workPriceMinor / 100 - itemsTotal(work));
  const at = work.findLastIndex((w) => itemTotal(w) > 0);
  if (drift && at >= 0) { const w = work[at]; work[at] = { id: w.id, title: w.title, quantity: 1, unitPrice: round2(itemTotal(w) + drift) }; }
  const items = [...work, ...offer.expenses.filter((e) => e.priceMinor > 0).map((e) => ({ id: newId(), title: e.title, quantity: 1, unitPrice: e.priceMinor / 100 }))];
  if (totals.discountMinor > 0) items.push({ id: newId(), title: `${discountLabel} ${offer.discountPercent} %`, quantity: 1, unitPrice: -totals.discountMinor / 100 });
  return items;
}

export const RETAINER_LIMIT = 24;
const STATUS_BILLED = new Set(["signed", "active"]);

function periodStart(r: Retainer, start: DayKey, n: number): DayKey {
  if (r.every === "monthly") return addMonthsClamped(start, n);
  return addDays(start, n * (r.every === "weekly" ? 7 : 14));
}

/** Retainer period starts up to today whose period overlaps no invoiced one (so a moved start never bills days twice), oldest first, at most the last `RETAINER_LIMIT` per contract. */
export function dueRetainers(contracts: Contract[], invoices: Pick<Invoice, "recurring">[], today: DayKey): { contract: Contract; period: DayKey; next: DayKey }[] {
  const billed = invoices.flatMap((i) => i.recurring ? [i.recurring] : []);
  return contracts.flatMap((contract) => {
    const r = contract.retainer;
    const start = r?.startsOn ?? contract.startsOn;
    if (!r || !start || !STATUS_BILLED.has(contract.status)) return [];
    const periods: { contract: Contract; period: DayKey; next: DayKey }[] = [];
    const end = contract.autoRenew ? undefined : contract.endsOn;
    const done = billed.filter((b) => b.contractId === contract.id).map((b) => [b.period, periodStart(r, b.period, 1)]);
    for (let n = 0, period = start; period <= today && (!end || period <= end); period = periodStart(r, start, ++n)) {
      const next = periodStart(r, start, n + 1);
      if (!done.some(([from, to]) => period < to && from < next)) periods.push({ contract, period, next });
    }
    return periods.slice(-RETAINER_LIMIT);
  });
}

const xml = (v: string | number) => String(v).replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);
const amount = (n: number) => n.toFixed(2);

export interface InvoiceSupplier {
  name: string;
  profile?: Pick<PaperworkProfile, "businessId" | "vatId" | "addresses" | "bankAccount">;
}

function party(name: string, p?: InvoiceSupplier["profile"]) {
  const a = p?.addresses?.[0];
  return `<Party><PartyIdentification><ID>${xml(p?.businessId ?? "")}</ID></PartyIdentification><PartyName><Name>${xml(name)}</Name></PartyName>`
    + `<PostalAddress><StreetName>${xml(a?.street ?? "")}</StreetName><BuildingNumber></BuildingNumber><CityName>${xml(a?.city ?? "")}</CityName><PostalZone>${xml(a?.zip ?? "")}</PostalZone>`
    + `<Country><IdentificationCode>CZ</IdentificationCode><Name>${xml(a?.country ?? "Česká republika")}</Name></Country></PostalAddress>`
    + (p?.vatId ? `<PartyTaxScheme><CompanyID>${xml(p.vatId)}</CompanyID><TaxScheme>VAT</TaxScheme></PartyTaxScheme>` : "")
    + `</Party>`;
}

/** Deterministic UUID-shaped id so re-exports of one invoice match. */
function invoiceUuid(inv: Pick<Invoice, "id" | "number">) {
  const hex = [1, 2, 3, 4].map((seed) => {
    let h = 0x811c9dc5 ^ seed;
    for (const c of `${inv.id}|${inv.number}`) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0;
    return h.toString(16).padStart(8, "0");
  }).join("").toUpperCase();
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/** ISDOC 6.0.2 invoice for a non-VAT payer (0 % VAT). shortcut: CZK only (the UI disables other currencies); add ForeignCurrencyCode and CurrRate when foreign-currency ISDOC is needed. */
export function isdocXml(inv: Invoice, supplier: InvoiceSupplier, customer: string): string {
  const items = invoiceItems(inv);
  const total = amount(inv.amount);
  const iban = toIban(supplier.profile?.bankAccount);
  const account = iban ? czechAccount(iban) : undefined;
  const lines = items.map((item, i) => {
    const line = amount(itemTotal(item));
    return `<InvoiceLine><ID>${i + 1}</ID><InvoicedQuantity unitCode="${xml(item.unit ?? "")}">${item.quantity}</InvoicedQuantity>`
      + `<LineExtensionAmount>${line}</LineExtensionAmount><LineExtensionAmountTaxInclusive>${line}</LineExtensionAmountTaxInclusive><LineExtensionTaxAmount>0.00</LineExtensionTaxAmount>`
      + `<UnitPrice>${amount(item.unitPrice)}</UnitPrice><UnitPriceTaxInclusive>${amount(item.unitPrice)}</UnitPriceTaxInclusive>`
      + `<ClassifiedTaxCategory><Percent>0</Percent><VATCalculationMethod>0</VATCalculationMethod></ClassifiedTaxCategory><Item><Description>${xml(item.title)}</Description></Item></InvoiceLine>`;
  }).join("");
  return `<?xml version="1.0" encoding="UTF-8"?>
<Invoice xmlns="http://isdoc.cz/namespace/2013" version="6.0.2">`
    + `<DocumentType>1</DocumentType><ID>${xml(inv.number)}</ID><UUID>${invoiceUuid(inv)}</UUID><IssueDate>${inv.issued}</IssueDate><TaxPointDate>${inv.issued}</TaxPointDate>`
    + `<VATApplicable>false</VATApplicable><ElectronicPossibilityAgreementReference></ElectronicPossibilityAgreementReference>`
    + (inv.description ? `<Note>${xml(inv.description)}</Note>` : "")
    + `<LocalCurrencyCode>${inv.currency}</LocalCurrencyCode><CurrRate>1</CurrRate><RefCurrRate>1</RefCurrRate>`
    + `<AccountingSupplierParty>${party(supplier.name || "?", supplier.profile)}</AccountingSupplierParty>`
    + `<AccountingCustomerParty>${party(customer)}</AccountingCustomerParty>`
    + `<InvoiceLines>${lines}</InvoiceLines>`
    + `<TaxTotal><TaxSubTotal><TaxableAmount>${total}</TaxableAmount><TaxAmount>0.00</TaxAmount><TaxInclusiveAmount>${total}</TaxInclusiveAmount>`
    + `<AlreadyClaimedTaxableAmount>0.00</AlreadyClaimedTaxableAmount><AlreadyClaimedTaxAmount>0.00</AlreadyClaimedTaxAmount><AlreadyClaimedTaxInclusiveAmount>0.00</AlreadyClaimedTaxInclusiveAmount>`
    + `<DifferenceTaxableAmount>${total}</DifferenceTaxableAmount><DifferenceTaxAmount>0.00</DifferenceTaxAmount><DifferenceTaxInclusiveAmount>${total}</DifferenceTaxInclusiveAmount>`
    + `<TaxCategory><Percent>0</Percent></TaxCategory></TaxSubTotal><TaxAmount>0.00</TaxAmount></TaxTotal>`
    + `<LegalMonetaryTotal><TaxExclusiveAmount>${total}</TaxExclusiveAmount><TaxInclusiveAmount>${total}</TaxInclusiveAmount>`
    + `<AlreadyClaimedTaxExclusiveAmount>0.00</AlreadyClaimedTaxExclusiveAmount><AlreadyClaimedTaxInclusiveAmount>0.00</AlreadyClaimedTaxInclusiveAmount>`
    + `<DifferenceTaxExclusiveAmount>${total}</DifferenceTaxExclusiveAmount><DifferenceTaxInclusiveAmount>${total}</DifferenceTaxInclusiveAmount>`
    + `<PaidDepositsAmount>0.00</PaidDepositsAmount><PayableAmount>${total}</PayableAmount></LegalMonetaryTotal>`
    + `<PaymentMeans><Payment><PaidAmount>${total}</PaidAmount><PaymentMeansCode>42</PaymentMeansCode><Details><PaymentDueDate>${inv.due}</PaymentDueDate>`
    + `<ID>${xml(account?.id ?? "")}</ID><BankCode>${account?.bank ?? ""}</BankCode><Name></Name><IBAN>${iban ?? ""}</IBAN><BIC></BIC>`
    + `<VariableSymbol>${variableSymbol(inv.number)}</VariableSymbol></Details></Payment></PaymentMeans>`
    + `</Invoice>\n`;
}
