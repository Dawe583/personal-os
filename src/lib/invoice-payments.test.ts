import { describe, expect, it } from "vitest";
import { invoicePaymentSuggestions, normalizeBankVariableSymbol } from "./invoice-payments";
import type { Invoice, Transaction } from "./types";

const at = "2026-11-24T12:00:00Z";
const invoice: Invoice = { id: "invoice", number: "2026-05", client: "Acme", amount: 999.99, currency: "CZK", issued: "2026-10-01", due: "2026-10-20", createdAt: at, updatedAt: at };
const transfer: Transaction = { id: "incoming", amount: 999.99, date: "2026-11-23", bankCurrency: "CZK", bankVariableSymbol: "0000202605", description: "Acme", createdAt: at };

describe("invoice payment suggestions", () => {
  it("matches exact full receipts by structured reference, amount and currency", () => {
    expect(invoicePaymentSuggestions([invoice], [transfer]).get(invoice.id)).toEqual(transfer);
    expect(normalizeBankVariableSymbol(" 00001 ")).toBe("1");
    expect(normalizeBankVariableSymbol("0")).toBeUndefined();
    expect(normalizeBankVariableSymbol("2 02605")).toBeUndefined();
  });

  it("ignores withdrawals, short and excess payments, missing references, wrong currency and invalid or earlier dates", () => {
    for (const override of [
      { amount: -999.99 }, { amount: 999.98 }, { amount: 1000.00 }, { bankCurrency: "EUR" },
      { bankCurrency: undefined }, { bankVariableSymbol: undefined, description: "Invoice 202605" },
      { bankVariableSymbol: "202606" }, { date: "2026-09-30" }, { date: "2026-11-31" },
    ]) expect(invoicePaymentSuggestions([invoice], [{ ...transfer, ...override }]).size).toBe(0);
  });

  it("skips ambiguous, manually paid and already linked movements", () => {
    expect(invoicePaymentSuggestions([invoice], [transfer, { ...transfer, id: "duplicate" }]).size).toBe(0);
    expect(invoicePaymentSuggestions([invoice, { ...invoice, id: "another", paidOn: transfer.date }], [transfer]).size).toBe(0);
    expect(invoicePaymentSuggestions([invoice, { ...invoice, id: "future", issued: "2026-11-24" }], [transfer]).get(invoice.id)).toEqual(transfer);
    expect(invoicePaymentSuggestions([invoice, { ...invoice, number: "2026-99", id: "linked", paidOn: transfer.date, paymentTransactionId: transfer.id }], [transfer]).size).toBe(0);
  });
});
