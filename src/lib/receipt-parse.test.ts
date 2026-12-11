import { describe, expect, it } from "vitest";
import { parseReceiptText, proposeReceiptFields, RECEIPT_REVIEW_LIMIT } from "./receipt-parse";

const today = "2026-11-30";

describe("parseReceiptText", () => {
  it("parses a Czech receipt: total, VAT, date, IČO, vendor", () => {
    const text = [
      "ALBERT ČESKÁ REPUBLIKA, s.r.o.",
      "IČO: 25788001",
      "Nákup 12.11.2026",
      "Základ 21%    1 000,00",
      "DPH 21%         210,00",
      "CELKEM K ÚHRADĚ 1 210,00 Kč",
    ].join("\n");
    const p = parseReceiptText(text, today);
    expect(p.vendorIco).toBe("25788001");
    expect(p.date).toBe("2026-11-12");
    expect(p.totalMinor).toBe(121000);
    expect(p.vatMinor).toBe(21000);
    expect(p.currency).toBe("CZK");
    expect(p.vendor).toBe("ALBERT ČESKÁ REPUBLIKA, s.r.o.");
  });

  it("falls back to the largest amount when no total label is present", () => {
    const p = parseReceiptText("Coffee s.r.o.\nlatte 95,00\ncroissant 60,00\n155,00 Kč", today);
    expect(p.totalMinor).toBe(15500);
    expect(p.currency).toBe("CZK");
  });

  it("parses euro receipts and slash dates", () => {
    const p = parseReceiptText("REWE GmbH\nTotal 42,35 €\nMwSt. 19% 6,76\n05/11/2026", today);
    expect(p.totalMinor).toBe(4235);
    expect(p.vatMinor).toBe(676);
    expect(p.date).toBe("2026-11-05");
    expect(p.currency).toBe("EUR");
  });

  it("finds a bare 8-digit IČO without a label", () => {
    const p = parseReceiptText("Shop\n27074358\n150 Kč", today);
    expect(p.vendorIco).toBe("27074358");
  });

  it("skips dates in the future and totals it cannot see", () => {
    const p = parseReceiptText("Empty receipt\nno numbers", today);
    expect(p.totalMinor).toBeUndefined();
    const future = parseReceiptText("Datum 12.12.2099\nCelkem 100 Kč", today);
    expect(future.date).toBeUndefined();
  });
});

describe("proposeReceiptFields", () => {
  it("keeps labelled totals and VAT when local OCR uses ASCII Kč and a row separator", () => {
    const text = [
      "ALBERT CESKA REPUBLIKA",
      "ICO: 25788001",
      "12.11.2026",
      "DPH 21% | 210,00",
      "CELKEM 1210,00 Kc",
    ].join("\n");
    expect(proposeReceiptFields(text, today)).toMatchObject({
      vendorIco: "25788001", totalMinor: 121000, currency: "CZK", vatMinor: 21000,
    });
    expect(proposeReceiptFields("Receipt | 1210,00 Kc", today).totalMinor).toBeUndefined();
  });

  it("only proposes labelled amounts and an explicitly present currency", () => {
    const source = ["Fictional Vendor", "12345678", "Doc 2026-11-12", "SUBTOTAL 11.00", "TOTAL 12.50 EUR"].join("\n");
    expect(proposeReceiptFields(source, today)).toMatchObject({
      vendor: "Fictional Vendor", date: "2026-11-12", totalMinor: 1250, currency: "EUR",
    });
    const incomplete = proposeReceiptFields("Fictional Vendor\n12345678\nReceipt 12.50", today);
    expect(incomplete.totalMinor).toBeUndefined();
    expect(incomplete.currency).toBeUndefined();
    expect(incomplete.vendorIco).toBeUndefined();
  });

  it("does not choose between conflicting totals or mixed currencies", () => {
    expect(proposeReceiptFields("TOTAL 12 EUR\nAmount due 18 EUR", today).totalMinor).toBeUndefined();
    const mixed = proposeReceiptFields("Subtotal 5 EUR\nTOTAL 8.00 USD", today);
    expect(mixed).toMatchObject({ totalMinor: 800, currency: "USD" });
  });

  it("keeps a sub-unit amount, never recommends VAT without a confirmed total, and rejects text beyond the review cap", () => {
    expect(proposeReceiptFields("TOTAL 0.99 USD\nVAT 0.20 USD", today)).toMatchObject({ totalMinor: 99, vatMinor: 20 });
    expect(proposeReceiptFields("VAT 3.00 USD\n2012.00", today).vatMinor).toBeUndefined();
    expect(proposeReceiptFields("TOTAL 1,234 USD", today).totalMinor).toBe(123400);
    expect(proposeReceiptFields("CELKEM 1 234,05 Kč", today).totalMinor).toBe(123405);
    expect(proposeReceiptFields("A".repeat(RECEIPT_REVIEW_LIMIT + 1), today)).toEqual({});
  });
});
