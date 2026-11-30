import { describe, expect, it } from "vitest";
import { buildTaxReport, estimateTaxCzk, harvestCandidates, taxYear, taxYears, unlockDateOf, unlockingLots, EXEMPT_PROCEEDS_CZK, HIGH_TAX_BASE_CZK } from "./taxlots";
import type { PortfolioTrade } from "./ledger";

let seq = 0;
const trade = (over: Partial<PortfolioTrade>): PortfolioTrade => ({
  id: `t${++seq}`,
  kind: "buy",
  symbol: "AAPL",
  date: "2024-01-10",
  quantity: 1,
  price: 100,
  amount: 0,
  fee: 0,
  currency: "CZK",
  fxCzk: 1,
  createdAt: seq,
  ...over,
});
const buy = (date: string, quantity: number, price: number, over: Partial<PortfolioTrade> = {}) => trade({ kind: "buy", date, quantity, price, ...over });
const sell = (date: string, quantity: number, price: number, over: Partial<PortfolioTrade> = {}) => trade({ kind: "sell", date, quantity, price, ...over });

describe("unlockDateOf", () => {
  it("adds 36 calendar months and clamps the day", () => {
    expect(unlockDateOf("2024-01-10")).toBe("2027-01-10");
    expect(unlockDateOf("2024-01-31")).toBe("2027-01-31");
    expect(unlockDateOf("2024-02-29")).toBe("2027-02-28");
  });
});

describe("buildTaxReport", () => {
  it("opens a FIFO lot per buy, cost including the fee, in crowns", () => {
    const report = buildTaxReport([buy("2024-01-10", 10, 100, { fee: 50 }), buy("2024-06-01", 5, 120)]);
    expect(report.open).toHaveLength(2);
    expect(report.open[0]).toMatchObject({ quantity: 10, costCzk: 1050, costPerUnitCzk: 105, unlockDate: "2027-01-10" });
  });

  it("converts foreign buys at the stored day rate and borrows today's rate otherwise", () => {
    const stored = buildTaxReport([buy("2024-01-10", 2, 100, { currency: "USD", fxCzk: 23 })]);
    expect(stored.open[0].costCzk).toBeCloseTo(4600);
    const borrowed = buildTaxReport([trade({ kind: "buy", currency: "USD", fxCzk: undefined })], { USD: 25 });
    expect(borrowed.open[0]).toMatchObject({ costCzk: 2500, fxEstimated: true });
    const unknown = buildTaxReport([trade({ kind: "buy", currency: "USD", fxCzk: undefined })]);
    expect(unknown.fxMissing).toBe(1);
    expect(unknown.open[0].costCzk).toBe(0);
  });

  it("consumes the oldest lot first and splits a sell across lots", () => {
    const b1 = buy("2022-01-01", 5, 100);
    const b2 = buy("2024-01-01", 5, 200);
    const report = buildTaxReport([b1, b2, sell("2024-06-01", 8, 300)]);
    expect(report.closed).toHaveLength(2);
    expect(report.closed[0]).toMatchObject({ lotId: b1.id, quantity: 5, proceedsCzk: 1500, costCzk: 500, gainCzk: 1000 });
    expect(report.closed[1]).toMatchObject({ lotId: b2.id, quantity: 3, proceedsCzk: 900, costCzk: 600, gainCzk: 300 });
    expect(report.open).toHaveLength(1);
    expect(report.open[0]).toMatchObject({ id: b2.id, quantity: 2, costCzk: 400 });
  });

  it("spreads the sell fee over the consumed lots in proportion to units", () => {
    const report = buildTaxReport([buy("2024-01-01", 10, 100), sell("2024-06-01", 10, 150, { fee: 100 })]);
    expect(report.closed[0]).toMatchObject({ proceedsCzk: 1400, gainCzk: 400 });
  });

  it("flags each closed part exempt only when the 3-year test passed on the sell day", () => {
    const report = buildTaxReport([
      buy("2021-01-01", 5, 100),
      buy("2023-01-01", 5, 100),
      sell("2024-01-02", 10, 150),
    ]);
    expect(report.closed[0]).toMatchObject({ exempt: true, daysHeld: 1096 });
    expect(report.closed[1]).toMatchObject({ exempt: false });
  });

  it("marks a sell exactly on the unlock day as exempt", () => {
    const report = buildTaxReport([buy("2021-03-01", 1, 100), sell("2024-03-01", 1, 200)]);
    expect(report.closed[0].exempt).toBe(true);
  });

  it("ignores dividends for lots", () => {
    const report = buildTaxReport([buy("2024-01-01", 10, 100), trade({ kind: "dividend", date: "2024-05-01", quantity: 0, price: 0, amount: 50, fee: 7.5 })]);
    expect(report.open).toHaveLength(1);
    expect(report.closed).toHaveLength(0);
  });
});

describe("taxYear", () => {
  it("sums non-exempt proceeds and flags the year when they cross 100 000 Kč", () => {
    // The 2020 lot is the oldest, so the June sell takes its one exempt unit first.
    const report = buildTaxReport([
      buy("2020-01-01", 1, 100),
      buy("2023-01-01", 10, 1000),
      sell("2024-06-01", 10, 15000),
      sell("2024-07-01", 1, 999_999),
    ]);
    const y = taxYear(report, 2024);
    expect(y.proceedsCzk).toBe(9 * 15000 + 999_999);
    expect(y.overLimit).toBe(true);
    expect(y.taxableGainCzk).toBe(9 * 14000 + (999_999 - 1000));
    expect(y.exemptGainCzk).toBe(15000 - 100);
  });

  it("counts nothing as taxable while under the limit", () => {
    const report = buildTaxReport([buy("2023-01-01", 1, 1000), sell("2024-06-01", 1, 90_000)]);
    const y = taxYear(report, 2024);
    expect(y.proceedsCzk).toBe(90_000);
    expect(y.overLimit).toBe(false);
    expect(y.taxableGainCzk).toBe(0);
    expect(y.estimatedTaxCzk).toBe(0);
  });

  it("keeps tax losses negative for the year", () => {
    const report = buildTaxReport([buy("2023-01-01", 1, 1000), sell("2024-06-01", 1, 150_000 - 900)]);
    const y = taxYear(report, 2024);
    expect(y.overLimit).toBe(true);
    expect(y.taxableGainCzk).toBe(149_100 - 1000);
    expect(y.estimatedTaxCzk).toBeCloseTo((149_100 - 1000) * 0.15);
  });

  it("groups sales per calendar year", () => {
    const report = buildTaxReport([
      buy("2020-01-01", 1, 100),
      sell("2023-05-01", 1, 200),
      buy("2024-01-01", 1, 100),
      sell("2024-05-01", 1, 200),
    ]);
    expect(taxYears(report)).toEqual([2024, 2023]);
    expect(taxYear(report, 2023).closes).toHaveLength(1);
    expect(taxYear(report, 2025).proceedsCzk).toBe(0);
  });
});

describe("estimateTaxCzk", () => {
  it("taxes gains 15 % under the high base and 23 % above", () => {
    expect(estimateTaxCzk(0)).toBe(0);
    expect(estimateTaxCzk(-100)).toBe(0);
    expect(estimateTaxCzk(100_000)).toBeCloseTo(15_000);
    const over = HIGH_TAX_BASE_CZK + 100_000;
    expect(estimateTaxCzk(over)).toBeCloseTo(HIGH_TAX_BASE_CZK * 0.15 + 100_000 * 0.23);
  });
});

describe("unlockingLots", () => {
  it("lists lots turning tax-free within the window, soonest first", () => {
    const { open } = buildTaxReport([buy("2021-05-01", 1, 100), buy("2021-06-20", 1, 100), buy("2021-12-01", 1, 100)]);
    const soon = unlockingLots(open, "2024-04-01", 90);
    expect(soon.map((l) => l.unlockDate)).toEqual(["2024-05-01", "2024-06-20"]);
    expect(soon[0].daysLeft).toBe(30);
  });
  it("includes lots already unlocked with a negative countdown", () => {
    const { open } = buildTaxReport([buy("2021-01-01", 1, 100)]);
    expect(unlockingLots(open, "2024-06-01", 90)[0].daysLeft).toBeLessThan(0);
  });
});

describe("harvestCandidates", () => {
  it("finds still-locked lots trading under cost, biggest loss first", () => {
    const { open } = buildTaxReport([buy("2024-01-01", 10, 100), buy("2024-01-01", 5, 200, { symbol: "MSFT" })]);
    const candidates = harvestCandidates(open, { AAPL: 50, MSFT: 300 }, "2024-06-01");
    expect(candidates.map((c) => c.symbol)).toEqual(["AAPL"]);
    expect(candidates[0].lossCzk).toBe(-500);
  });
  it("skips lots that already passed the time test", () => {
    const { open } = buildTaxReport([buy("2020-01-01", 10, 100)]);
    expect(harvestCandidates(open, { AAPL: 50 }, "2024-06-01")).toHaveLength(0);
  });
});
