import { describe, expect, it } from "vitest";
import { alertHit, alertsCsv, allocationByClass, allocationClassOf, cleanAlerts, cleanPositions, computePortfolio, dueAlerts, holdingsCsv, mergePosition, parseAmount, type PriceAlert } from "./portfolio";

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

describe("allocation by asset class", () => {
  const classes: Record<string, "stock" | "etf" | "index" | "metal" | "crypto" | "fx"> = { AAPL: "stock", SPY: "etf", XAUUSD: "metal", BTCUSD: "crypto", DXY: "fx" };
  const positions = [
    { id: "1", symbol: "AAPL", quantity: 10, avgCost: 100 },
    { id: "2", symbol: "SPY", quantity: 2, avgCost: 500 },
    { id: "3", symbol: "XAUUSD", quantity: 1, avgCost: 2500 },
    { id: "4", symbol: "BTCUSD", quantity: 0.1, avgCost: 50_000 },
    { id: "5", symbol: "ZZZ", quantity: 3, avgCost: 10 },
  ];
  const summary = computePortfolio(positions, { AAPL: { price: 150 }, SPY: { price: 500 }, XAUUSD: { price: 2000 }, BTCUSD: { price: 55_000 } });
  const groups = allocationByClass(summary.rows, (symbol) => classes[symbol]);

  it("maps feed classes onto the four groups", () => {
    expect(["stock", "etf", "index", "metal", "crypto", "fx", undefined].map((c) => allocationClassOf(c as never))).toEqual(["equities", "equities", "equities", "metals", "crypto", "other", "other"]);
  });

  it("sums value, cost and unrealized profit and loss per group, skipping unpriced holdings", () => {
    expect(groups.map((g) => g.key)).toEqual(["equities", "metals", "crypto"]);
    expect(groups[0]).toMatchObject({ count: 2, value: 2500, cost: 2000, pnl: 500, pnlPct: 25 });
    expect(groups[1]).toMatchObject({ count: 1, value: 2000, cost: 2500, pnl: -500 });
    expect(groups[1].pnlPct).toBeCloseTo(-20);
    expect(groups[2].pnl).toBeCloseTo(500);
    expect(groups.reduce((sum, g) => sum + g.weight, 0)).toBeCloseTo(1);
    expect(groups.reduce((sum, g) => sum + g.pnl, 0)).toBeCloseTo(summary.pnl);
  });

  it("returns nothing for an empty or unpriced portfolio", () => {
    expect(allocationByClass([], () => undefined)).toEqual([]);
    expect(allocationByClass(computePortfolio(positions, {}).rows, () => "stock")).toEqual([]);
  });
});

describe("CSV export", () => {
  const describeSymbol = (symbol: string) => (symbol === "AAPL" ? { name: 'Apple, "Inc."', assetClass: "stock" as const, currency: "USD" } : { name: symbol });

  it("writes holdings with plain numbers and escaped names", () => {
    const { rows } = computePortfolio(
      [
        { id: "1", symbol: "AAPL", quantity: 10, avgCost: 100 },
        { id: "2", symbol: "ZZZ", quantity: 3, avgCost: 10.5 },
      ],
      { AAPL: { price: 150.123 } },
    );
    expect(holdingsCsv(rows, describeSymbol)).toBe(
      [
        "Symbol,Name,Asset class,Quantity,Average cost,Price,Value,Cost basis,Unrealized P&L,Unrealized P&L %,Weight %,Currency",
        'AAPL,"Apple, ""Inc.""",equities,10,100,150.123,1501.23,1000,501.23,50.12,100,USD',
        "ZZZ,ZZZ,other,3,10.5,,,31.5,,,,",
        "",
      ].join("\r\n"),
    );
  });

  it("writes alerts with ISO times and their status", () => {
    const csv = alertsCsv([alert({ target: 70_000, createdAt: Date.UTC(2026, 10, 20, 8) }), alert({ id: "b", symbol: "AAPL", direction: "below", target: 90.5, createdAt: 0, triggeredAt: Date.UTC(2026, 10, 20, 9), triggeredPrice: 90 })], describeSymbol);
    expect(csv).toBe(
      [
        "Symbol,Name,Direction,Target,Status,Created,Triggered at,Triggered price",
        "BTCUSD,BTCUSD,above,70000,armed,2026-11-20T08:00:00.000Z,,",
        'AAPL,"Apple, ""Inc.""",below,90.5,triggered,1970-01-01T00:00:00.000Z,2026-11-20T09:00:00.000Z,90',
        "",
      ].join("\r\n"),
    );
  });
});
