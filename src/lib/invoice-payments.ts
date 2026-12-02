import { variableSymbol } from "./invoices";
import type { Invoice, Transaction } from "./types";

export function normalizeBankVariableSymbol(value: string): string | undefined {
  const raw = value.trim();
  return /^\d{1,10}$/.test(raw) ? raw.replace(/^0+/, "") || undefined : undefined;
}

function paymentKey(amount: number, currency: string | undefined, symbol: string | undefined) {
  if (!currency || !symbol) return undefined;
  const cents = Math.round(amount * 100);
  if (Number.isSafeInteger(cents) && cents > 0) return `${currency}:${cents}:${symbol}`;
}

function invoiceKey(invoice: Invoice) {
  return paymentKey(invoice.amount, invoice.currency, normalizeBankVariableSymbol(variableSymbol(invoice.number)));
}

function transactionKey(tx: Transaction) {
  const date = new Date(`${tx.date}T00:00:00Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== tx.date) return undefined;
  return paymentKey(tx.amount, tx.bankCurrency, normalizeBankVariableSymbol(tx.bankVariableSymbol ?? ""));
}

export function validInvoicePayment(invoice: Invoice, tx: Transaction) {
  const key = invoiceKey(invoice);
  return !!key && transactionKey(tx) === key && tx.date >= invoice.issued;
}

/** Only unambiguous, full payments. Paid invoices also prevent a shared reference from being guessed. */
export function invoicePaymentSuggestions(invoices: Invoice[], transactions: Transaction[]) {
  const byKey = new Map<string, Invoice[]>();
  const used = new Set(invoices.map((invoice) => invoice.paymentTransactionId));
  for (const invoice of invoices) {
    const key = invoiceKey(invoice);
    if (!key) continue;
    const group = byKey.get(key);
    if (group) group.push(invoice);
    else byKey.set(key, [invoice]);
  }
  const suggestions = new Map<string, Transaction>();
  const ambiguous = new Set<string>();
  for (const tx of transactions) {
    if (used.has(tx.id)) continue;
    const key = transactionKey(tx);
    const candidates = key ? byKey.get(key)?.filter((invoice) => invoice.issued <= tx.date) : undefined;
    if (!candidates?.length) continue;
    if (candidates.length > 1) {
      for (const invoice of candidates) ambiguous.add(invoice.id);
      continue;
    }
    const { id, paidOn } = candidates[0];
    if (paidOn) continue;
    if (suggestions.has(id)) ambiguous.add(id);
    else suggestions.set(id, tx);
  }
  for (const id of ambiguous) suggestions.delete(id);
  return suggestions;
}
