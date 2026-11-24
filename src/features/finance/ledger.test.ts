import { describe, expect, it } from "vitest";
import { cleanTrades, closeOn, dividendsByMonth, heldOn, ledgerIsConsistent, portfolioSeries, positionsFromTrades, replayHoldings, seriesDays, summarizeLedger, tradeCash, tradesFromPositions, xirr, type PortfolioTrade } from "./ledger";

let seq = 0;
const trade = (t: Partial<PortfolioTrade> & Pick<PortfolioTrade, "kind" | "date">): PortfolioTrade => ({ id: `t${++seq}`, symbol: "AAPL", quantity: 0, price: 0, amount: 0, fee: 0, currency: "USD", fxCzk: 20, createdAt: seq, ...t });

describe("cleanTrades", () => {
  it("keeps valid entries sorted and drops broken ones", () => {
    const out = cleanTrades([
      trade({ kind: "buy", date: "2025-03-01", quantity: 2, price: 100 }),
      trade({ kind: "buy", date: "2025-01-01", quantity: 1, price: 90 }),
      { ...trade({ kind: "buy", date: "2025-01-02", quantity: -1, price: 1 }) },
      { ...trade({ kind: "dividend", date: "2025-02-01", amount: 5, fee: 6 }) },
      { ...trade({ kind: "buy", date: "nope", quantity: 1, price: 1 }) },
      { ...trade({ kind: "buy", date: "2025-01-01", quantity: 1, price: 1 }), currency: "usd" },
      "junk",
    ]);
    expect(out.map((t) => t.date)).toEqual(["2025-01-01", "2025-03-01"]);
  });

  it("pins crown trades to a rate of one and keeps unknown rates unknown", () => {
    const [czk, usd] = cleanTrades([
      { ...trade({ kind: "buy", date: "2025-01-01", quantity: 1, price: 10 }), currency: "CZK", fxCzk: undefined },
      { ...trade({ kind: "buy", date: "2025-01-02", quantity: 1, price: 10 }), fxCzk: undefined },
    ]);
    expect(czk.fxCzk).toBe(1);
    expect(usd.fxCzk).toBeUndefined();
  });

  it("drops duplicate ids", () => {
    const t = trade({ kind: "buy", date: "2025-01-01", quantity: 1, price: 1 });
    expect(cleanTrades([t, { ...t }])).toHaveLength(1);
  });
});

describe("replayHoldings", () => {
  it("uses average cost and books realized gains in both currencies", () => {
    const h = replayHoldings([
      trade({ kind: "buy", date: "2025-01-01", quantity: 10, price: 100, fee: 10, fxCzk: 20 }),
      trade({ kind: "buy", date: "2025-02-01", quantity: 10, price: 120, fee: 10, fxCzk: 25 }),
      trade({ kind: "sell", date: "2025-03-01", quantity: 5, price: 150, fee: 5, fxCzk: 22 }),
      trade({ kind: "dividend", date: "2025-04-01", amount: 20, fee: 3, fxCzk: 21 }),
    ]).get("AAPL")!;
    expect(h.quantity).toBe(15);
    expect(h.cost).toBeCloseTo(2220 * 0.75);
    expect(h.costCzk).toBeCloseTo((1010 * 20 + 1210 * 25) * 0.75);
    expect(h.realized).toBeCloseTo(745 - 555);
    expect(h.realizedCzk).toBeCloseTo(745 * 22 - (1010 * 20 + 1210 * 25) * 0.25);
    expect(h.dividendsCzk).toBeCloseTo(17 * 21);
    expect(h.fees).toBe(28);
  });

  it("never sells more than it holds and resets a closed position", () => {
    const h = replayHoldings([trade({ kind: "buy", date: "2025-01-01", quantity: 1, price: 10 }), trade({ kind: "sell", date: "2025-01-02", quantity: 3, price: 12 })]).get("AAPL")!;
    expect(h.quantity).toBe(0);
    expect(h.cost).toBe(0);
    expect(h.realized).toBeCloseTo(2);
  });

  it("borrows today's rate for an unknown one and counts it", () => {
    const h = replayHoldings([trade({ kind: "buy", date: "2025-01-01", quantity: 1, price: 10, fxCzk: undefined })], { USD: 23 }).get("AAPL")!;
    expect(h.costCzk).toBe(230);
    expect(h.fxMissing).toBe(1);
  });
});

describe("ledger checks", () => {
  const ledger = [trade({ kind: "buy", date: "2025-01-10", quantity: 4, price: 1 }), trade({ kind: "sell", date: "2025-02-10", quantity: 3, price: 1 })];

  it("knows what was held on a day", () => {
    expect(heldOn(ledger, "AAPL", "2025-01-09")).toBe(0);
    expect(heldOn(ledger, "AAPL", "2025-01-31")).toBe(4);
    expect(heldOn(ledger, "AAPL", "2025-03-01")).toBe(1);
    expect(heldOn(ledger, "AAPL", "2025-03-01", ledger[1].id)).toBe(4);
  });

  it("flags a sale before the buy", () => {
    expect(ledgerIsConsistent(ledger)).toBe(true);
    expect(ledgerIsConsistent([...ledger, trade({ kind: "sell", date: "2025-01-05", quantity: 1, price: 1 })])).toBe(false);
  });

  it("derives positions and migrates old ones", () => {
    expect(positionsFromTrades(ledger)).toEqual([{ id: "pos-AAPL", symbol: "AAPL", quantity: 1, avgCost: 1 }]);
    const migrated = tradesFromPositions([{ id: "p1", symbol: "CEZ", quantity: 3, avgCost: 900 }], "2026-01-01", () => "CZK");
    expect(migrated[0]).toMatchObject({ kind: "buy", quantity: 3, price: 900, fxCzk: 1, date: "2026-01-01" });
    expect(tradesFromPositions([{ id: "p2", symbol: "AAPL", quantity: 1, avgCost: 1 }], "2026-01-01", () => undefined)[0].fxCzk).toBeUndefined();
  });

  it("signs cash flows", () => {
    expect(tradeCash(trade({ kind: "buy", date: "2025-01-01", quantity: 2, price: 5, fee: 1 }))).toBe(-11);
    expect(tradeCash(trade({ kind: "sell", date: "2025-01-01", quantity: 2, price: 5, fee: 1 }))).toBe(9);
    expect(tradeCash(trade({ kind: "dividend", date: "2025-01-01", amount: 5, fee: 1 }))).toBe(4);
  });
});

describe("summarizeLedger", () => {
  it("splits the crown gain into price and currency effects", () => {
    const s = summarizeLedger([trade({ kind: "buy", date: "2025-01-01", quantity: 10, price: 100, fxCzk: 20 })], { AAPL: 110 }, { USD: 22 }, "2026-01-01");
    expect(s.valueCzk).toBe(24200);
    expect(s.unrealizedCzk).toBe(4200);
    expect(s.priceEffectCzk).toBe(2200);
    expect(s.currencyEffectCzk).toBe(2000);
    expect(s.totalReturnCzk).toBe(4200);
    expect(s.totalReturnPct).toBeCloseTo(21);
    expect(s.xirr).toBeCloseTo(0.21, 2);
  });

  it("values a holding in its quote currency when it was bought in another", () => {
    const s = summarizeLedger([trade({ kind: "buy", date: "2025-01-01", quantity: 10, price: 100, currency: "EUR", fxCzk: 25 })], { AAPL: 120 }, { USD: 20, EUR: 24 }, "2026-01-01", () => "USD");
    expect(s.valueCzk).toBe(24000);
    expect(s.unrealizedCzk).toBe(-1000);
    expect(s.currencyEffectCzk).toBe(-1000);
    expect(s.priceEffectCzk).toBe(0);
  });

  it("counts sales and dividends and values unpriced holdings at cost", () => {
    const s = summarizeLedger(
      [
        trade({ kind: "buy", date: "2025-01-01", quantity: 2, price: 100, fxCzk: 20 }),
        trade({ kind: "sell", date: "2025-06-01", quantity: 1, price: 150, fxCzk: 20 }),
        trade({ kind: "dividend", date: "2025-07-01", amount: 10, fxCzk: 20 }),
      ],
      {},
      { USD: 20 },
      "2026-01-01",
    );
    expect(s.unpriced).toBe(1);
    expect(s.realizedCzk).toBe(1000);
    expect(s.dividendsCzk).toBe(200);
    expect(s.totalReturnCzk).toBe(1200);
  });
});

describe("xirr", () => {
  it("finds a known rate and refuses one-sided flows", () => {
    expect(xirr([{ date: "2024-01-01", amount: -100 }, { date: "2025-01-01", amount: 110 }])).toBeCloseTo(0.0997, 3);
    expect(xirr([{ date: "2024-01-01", amount: -100 }])).toBeNull();
    expect(xirr([{ date: "2024-01-01", amount: -100 }, { date: "2024-01-05", amount: 120 }])).toBeNull();
  });
});

describe("dividendsByMonth", () => {
  it("sums net crowns per month", () => {
    expect(
      dividendsByMonth(
        [trade({ kind: "dividend", date: "2025-03-01", amount: 10, fee: 1, fxCzk: 20 }), trade({ kind: "dividend", date: "2025-03-20", amount: 5, fxCzk: 20 }), trade({ kind: "dividend", date: "2025-01-02", amount: 1, fxCzk: 20 })],
        {},
      ),
    ).toEqual([
      { month: "2025-01", amountCzk: 20 },
      { month: "2025-03", amountCzk: 280 },
    ]);
  });
});

describe("series", () => {
  const t = (day: string) => Date.parse(`${day}T00:00:00Z`) / 1000;
  const bars = {
    AAPL: [{ time: t("2025-01-01"), close: 100 }, { time: t("2025-01-03"), close: 120 }],
    SPX: [{ time: t("2025-01-01"), close: 1000 }, { time: t("2025-01-03"), close: 1100 }],
  };

  it("finds the last close on or before a day", () => {
    expect(closeOn(bars.AAPL, "2024-12-31")).toBeUndefined();
    expect(closeOn(bars.AAPL, "2025-01-02")).toBe(100);
    expect(closeOn(bars.AAPL, "2025-02-01")).toBe(120);
  });

  it("tracks wealth against the same crowns in the benchmark", () => {
    const points = portfolioSeries({
      trades: [trade({ kind: "buy", date: "2025-01-01", quantity: 1, price: 100, fxCzk: 20 })],
      days: ["2024-12-31", "2025-01-01", "2025-01-03"],
      bars,
      fxOn: () => 20,
      benchmark: { symbol: "SPX", currency: "USD" },
    });
    expect(points[0]).toEqual({ date: "2024-12-31", portfolio: null, benchmark: null, invested: 0, holdings: null });
    expect(points[1]).toEqual({ date: "2025-01-01", portfolio: 2000, benchmark: 2000, invested: 2000, holdings: 2000 });
    expect(points[2].portfolio).toBe(2400);
    expect(points[2].benchmark).toBeCloseTo(2200);
  });

  it("prices holdings in their quote currency over time", () => {
    const points = portfolioSeries({
      trades: [trade({ kind: "buy", date: "2025-01-01", quantity: 1, price: 90, currency: "EUR", fxCzk: 25 })],
      days: ["2025-01-03"],
      bars,
      fxOn: (c) => (c === "USD" ? 20 : 25),
      quotedIn: () => "USD",
    });
    expect(points[0].portfolio).toBe(2400);
  });

  it("steps daily for short spans and weekly for long ones", () => {
    expect(seriesDays("2025-01-01", "2025-01-03")).toEqual(["2025-01-01", "2025-01-02", "2025-01-03"]);
    const long = seriesDays("2020-01-01", "2025-01-01");
    expect(long[1]).toBe("2020-01-08");
    expect(long.at(-1)).toBe("2025-01-01");
  });
});
