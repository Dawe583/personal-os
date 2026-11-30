import { describe, expect, it } from "vitest";
import { dividendEvents, dividendSummary, CZ_WITHHOLDING } from "./dividends";
import type { PortfolioTrade } from "./ledger";

let seq = 0;
const trade = (t: Partial<PortfolioTrade> & Pick<PortfolioTrade, "kind" | "date">): PortfolioTrade => ({
  id: `t${++seq}`,
  symbol: "AAPL",
  quantity: 0,
  price: 0,
  amount: 0,
  fee: 0,
  currency: "USD",
  fxCzk: 25,
  createdAt: seq,
  ...t,
});

const div = (date: string, amount: number, opts: Partial<PortfolioTrade> = {}) =>
  trade({ kind: "dividend", date, amount, ...opts });

const TODAY = "2026-06-15";

describe("dividendEvents", () => {
  it("converts to crowns at the recorded rate and subtracts withholding", () => {
    const events = dividendEvents(
      [
        div("2026-03-10", 100, { fee: 15 }), // USD @ 25 → 2500 gross, 2125 net
        trade({ kind: "buy", date: "2026-01-01", quantity: 1, price: 10 }),
        div("2026-01-05", 50, { currency: "CZK", fxCzk: 1 }),
      ],
      {},
    );
    expect(events).toHaveLength(2);
    const [first, second] = events;
    expect(first.date).toBe("2026-01-05");
    expect(first.grossCzk).toBe(50);
    expect(second.grossCzk).toBe(2500);
    expect(second.netCzk).toBe(2125);
  });

  it("leaves crowns null when the rate is unknown", () => {
    const [e] = dividendEvents([trade({ kind: "dividend", date: "2026-01-01", amount: 10, fxCzk: undefined })], {});
    expect(e.grossCzk).toBeNull();
    expect(e.netCzk).toBeNull();
  });
});

describe("dividendSummary", () => {
  const trades = [
    // Two payments inside the trailing window, one older than a year.
    div("2026-03-10", 100, { fee: 15 }),
    div("2025-12-01", 40),
    div("2024-12-01", 20),
    div("2026-06-01", 60, { currency: "CZK", fxCzk: 1 }),
  ];
  const summary = dividendSummary(trades, {}, (s) => (s === "AAPL" ? 80_000 : null), (s) => (s === "AAPL" ? 100_000 : null), TODAY);

  it("aggregates trailing twelve months and all-time totals", () => {
    // Trailing gross = 2500 + 1000 + 60 = 3560 CZK; the 2024 payment falls outside.
    expect(summary.trailingGrossCzk).toBeCloseTo(3560);
    // Net: (2500-375) + 1000 + 60.
    expect(summary.trailingNetCzk).toBeCloseTo(3185);
    expect(summary.totalNetCzk).toBeCloseTo(3685);
    expect(summary.estimatedTaxCzk).toBeCloseTo(3560 * CZ_WITHHOLDING);
  });

  it("computes portfolio and per-symbol yields", () => {
    expect(summary.yieldOnCost).toBeCloseTo(3560 / 80_000);
    expect(summary.yieldOnValue).toBeCloseTo(3560 / 100_000);
    const aapl = summary.bySymbol.find((r) => r.symbol === "AAPL")!;
    expect(aapl.trailingCzk).toBeCloseTo(3560);
    expect(aapl.yieldOnCost).toBeCloseTo(3560 / 80_000);
    expect(aapl.estimatedTaxCzk).toBeCloseTo(3560 * CZ_WITHHOLDING);
  });

  it("returns twelve calendar months and groups quarters", () => {
    expect(summary.byMonth).toHaveLength(12);
    expect(summary.byMonth.at(-1)!.month).toBe("2026-06");
    expect(summary.byMonth.find((m) => m.month === "2026-03")!.grossCzk).toBe(2500);
    const quarters = summary.byQuarter.map((q) => q.quarter);
    expect(quarters).toEqual(["2024-Q4", "2025-Q4", "2026-Q1", "2026-Q2"]);
    expect(summary.byQuarter.find((q) => q.quarter === "2026-Q2")!.grossCzk).toBe(60);
  });

  it("reports null yields with no dividends", () => {
    const empty = dividendSummary([], {}, () => null, () => null, TODAY);
    expect(empty.trailingGrossCzk).toBe(0);
    expect(empty.yieldOnCost).toBeNull();
    expect(empty.yieldOnValue).toBeNull();
    expect(empty.byMonth).toHaveLength(12);
    expect(empty.byQuarter).toEqual([]);
  });
});
