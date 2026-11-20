import { describe, expect, it } from "vitest";
import { alertHit, cleanAlerts, cleanPositions, computePortfolio, dueAlerts, mergePosition, parseAmount, type PriceAlert } from "./portfolio";

const alert = (over: Partial<PriceAlert>): PriceAlert => ({ id: "a", symbol: "BTCUSD", direction: "above", target: 100, createdAt: 1, triggeredAt: null, triggeredPrice: null, ...over });

describe("parseAmount", () => {
  it("reads Czech and English number styles", () => {
    expect(parseAmount("1 234,56")).toBe(1234.56);
    expect(parseAmount("1,234.56")).toBe(1234.56);
    expect(parseAmount("1.234,56")).toBe(1234.56);
    expect(parseAmount("0,5")).toBe(0.5);
    expect(parseAmount(".25")).toBe(0.25);
    expect(parseAmount("1,234,567")).toBe(1234567);
  });
  it("rejects anything that is not a positive number", () => {
    for (const bad of ["", "0", "-3", "abc", "1e5", "1.2.3", "Infinity"]) expect(parseAmount(bad)).toBeNull();
  });
});

describe("computePortfolio", () => {
  const positions = [
    { id: "1", symbol: "AAPL", quantity: 10, avgCost: 100 },
    { id: "2", symbol: "BTCUSD", quantity: 0.5, avgCost: 40_000 },
    { id: "3", symbol: "ZZZ", quantity: 3, avgCost: 10 },
  ];
  const summary = computePortfolio(positions, { AAPL: { price: 150, change: -2 }, BTCUSD: { price: 60_000, change: 1000 } });

  it("values each position from its live price", () => {
    const aapl = summary.rows.find((r) => r.symbol === "AAPL")!;
    expect(aapl).toMatchObject({ value: 1500, cost: 1000, pnl: 500, dayChange: -20 });
    expect(aapl.pnlPct).toBeCloseTo(50);
  });
  it("totals only the positions that have a quote", () => {
    expect(summary).toMatchObject({ value: 31_500, cost: 21_000, pnl: 10_500, dayChange: 480, priced: 2 });
    expect(summary.pnlPct).toBeCloseTo(50);
  });
  it("sorts by value, keeps unpriced rows last, and weights add up to one", () => {
    expect(summary.rows.map((r) => r.symbol)).toEqual(["BTCUSD", "AAPL", "ZZZ"]);
    expect(summary.rows[2]).toMatchObject({ price: null, value: null, pnl: null, weight: 0 });
    expect(summary.rows.reduce((sum, r) => sum + r.weight, 0)).toBeCloseTo(1);
  });
  it("is empty without positions", () => {
    expect(computePortfolio([], {})).toMatchObject({ rows: [], value: 0, pnl: 0, pnlPct: null });
  });
});

describe("mergePosition", () => {
  const held = [{ id: "1", symbol: "AAPL", quantity: 10, avgCost: 100 }];
  it("adds a new instrument", () => {
    expect(mergePosition(held, { id: "2", symbol: "MSFT", quantity: 1, avgCost: 400 })).toHaveLength(2);
  });
  it("averages the cost when the instrument is already held", () => {
    expect(mergePosition(held, { id: "2", symbol: "AAPL", quantity: 30, avgCost: 200 })).toEqual([{ id: "1", symbol: "AAPL", quantity: 40, avgCost: 175 }]);
  });
  it("replaces a position when it is edited", () => {
    expect(mergePosition(held, { id: "1", symbol: "AAPL", quantity: 4, avgCost: 90 })).toEqual([{ id: "1", symbol: "AAPL", quantity: 4, avgCost: 90 }]);
  });
});

describe("alerts", () => {
  it("fires at or beyond the target in the chosen direction", () => {
    expect(alertHit({ direction: "above", target: 100 }, 100)).toBe(true);
    expect(alertHit({ direction: "above", target: 100 }, 99.99)).toBe(false);
    expect(alertHit({ direction: "below", target: 100 }, 100)).toBe(true);
    expect(alertHit({ direction: "below", target: 100 }, 100.01)).toBe(false);
  });
  it("returns armed alerts only, and only for instruments with a quote", () => {
    const alerts = [alert({ id: "hit" }), alert({ id: "fired", triggeredAt: 5 }), alert({ id: "low", direction: "below", target: 50 }), alert({ id: "noquote", symbol: "ETHUSD" })];
    expect(dueAlerts(alerts, { BTCUSD: { price: 120 } }).map((x) => [x.alert.id, x.price])).toEqual([["hit", 120]]);
    expect(dueAlerts(alerts, { BTCUSD: { price: 120, stale: true } })).toEqual([]);
  });
});

describe("stored data", () => {
  it("keeps valid positions and drops the rest", () => {
    const kept = cleanPositions([{ id: "1", symbol: "aapl", quantity: 2, avgCost: 10 }, { id: "2", symbol: "AAPL", quantity: 1, avgCost: 1 }, { id: "3", symbol: "MSFT", quantity: -1, avgCost: 1 }, { id: "4", symbol: "<script>", quantity: 1, avgCost: 1 }, null, "x"]);
    expect(kept).toEqual([{ id: "1", symbol: "AAPL", quantity: 2, avgCost: 10 }]);
    expect(cleanPositions("nope")).toEqual([]);
  });
  it("keeps valid alerts and normalises their state", () => {
    const kept = cleanAlerts([{ id: "1", symbol: "btcusd", direction: "above", target: 5, createdAt: 9, triggeredAt: 10, triggeredPrice: 6 }, { id: "2", symbol: "BTCUSD", direction: "sideways", target: 5 }, { id: "3", symbol: "BTCUSD", direction: "below", target: 0 }]);
    expect(kept).toEqual([{ id: "1", symbol: "BTCUSD", direction: "above", target: 5, createdAt: 9, triggeredAt: 10, triggeredPrice: 6 }]);
  });
});
