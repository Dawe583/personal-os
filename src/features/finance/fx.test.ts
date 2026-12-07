import { describe, expect, it } from "vitest";
import { fxCloseOn, FX_SYMBOLS, normalizeFxRate } from "./fx";

describe("FX rates", () => {
  it("covers every budget currency and normalizes reverse-quoted crosses", () => {
    expect(Object.keys(FX_SYMBOLS)).toEqual(expect.arrayContaining(["USD", "EUR", "GBP", "PLN", "CHF"]));
    expect(normalizeFxRate("EUR", 25)).toBe(25);
    expect(normalizeFxRate("PLN", 0.2)).toBe(5);
  });

  it("normalizes historical reverse-quoted closes", () => {
    const day = 1767225600;
    expect(fxCloseOn({ [FX_SYMBOLS.PLN]: [{ time: day, close: 0.2 }] }, "PLN", "2026-01-01")).toBe(5);
  });
});
