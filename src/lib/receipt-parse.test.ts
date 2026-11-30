import { describe, expect, it } from "vitest";
import { parseReceiptText } from "./receipt-parse";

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
