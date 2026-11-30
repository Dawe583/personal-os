import { describe, expect, it } from "vitest";
import { monthlyAverage, monthlySums, simulate, STRESS_IDS, subscriptionMonthly, type SimulatorInput } from "./simulator";

const base: SimulatorInput = {
  months: 24,
  cashMinor: 200_000_00,
  portfolioMinor: 500_000_00,
  monthlyIncomeMinor: 60_000_00,
  monthlyExpensesMinor: 35_000_00,
  expectedReturnPct: 7,
  volatilityPct: 15,
  inflationPct: 2.5,
  fxShockPct: 0,
  stress: "none",
};

describe("simulate", () => {
  it("returns one point per month and honours the horizon", () => {
    expect(simulate(base).points).toHaveLength(24);
    expect(simulate({ ...base, months: 60 }).points).toHaveLength(60);
    expect(simulate({ ...base, months: 6 }).points).toHaveLength(12);
    expect(simulate({ ...base, months: 99 }).points).toHaveLength(60);
  });

  it("is deterministic", () => {
    expect(simulate(base)).toEqual(simulate(base));
  });

  it("keeps percentile order p10 ≤ p50 ≤ p90", () => {
    for (const p of simulate(base).points) {
      expect(p.p10).toBeLessThanOrEqual(p.p50);
      expect(p.p50).toBeLessThanOrEqual(p.p90);
    }
  });

  it("widens the band with more volatility, narrows with less", () => {
    const calm = simulate({ ...base, volatilityPct: 5 }).points.at(-1)!;
    const wild = simulate({ ...base, volatilityPct: 40 }).points.at(-1)!;
    expect(wild.p90 - wild.p10).toBeGreaterThan(calm.p90 - calm.p10);
  });

  it("grows cash linearly when there is no portfolio", () => {
    const r = simulate({ ...base, portfolioMinor: 0, expectedReturnPct: 0, volatilityPct: 0, inflationPct: 0 });
    expect(r.points[0].p50).toBe(200_000_00 + 25_000_00);
    expect(r.points[11].p50).toBe(200_000_00 + 12 * 25_000_00);
  });

  it("reports runway when spending outruns income", () => {
    const r = simulate({ ...base, portfolioMinor: 0, monthlyIncomeMinor: 0, monthlyExpensesMinor: 50_000_00 });
    expect(r.runwayMonths).toBe(5);
    expect(r.bearRunwayMonths).toBe(5);
  });

  it("has no runway when the horizon never goes negative", () => {
    expect(simulate(base).runwayMonths).toBeNull();
  });

  it("deflates the median by inflation", () => {
    const r = simulate({ ...base, inflationPct: 12 });
    expect(r.points.at(-1)!.real50).toBeLessThan(r.points.at(-1)!.p50);
  });

  it("break-even fires once net worth exceeds the start", () => {
    const r = simulate({ ...base, expectedReturnPct: 20, monthlyIncomeMinor: 100_000_00 });
    expect(r.breakEvenMonth).toBe(1);
    const flat = simulate({ ...base, portfolioMinor: 0, expectedReturnPct: 0, monthlyIncomeMinor: 10_000_00, monthlyExpensesMinor: 20_000_00, cashMinor: 50_000_00 });
    expect(flat.breakEvenMonth).toBeNull();
  });

  it("FX shock scales the portfolio once, not cash", () => {
    const up = simulate({ ...base, fxShockPct: 10, expectedReturnPct: 0, volatilityPct: 0 });
    expect(up.points[0].p50).toBe(200_000_00 + 25_000_00 + 550_000_00);
  });
});

describe("stress presets", () => {
  it("covers the documented set", () => {
    expect(STRESS_IDS).toEqual(["none", "clientGap", "drawdown", "expenseJump", "rateHike"]);
  });

  it("client gap zeroes the first three months of income", () => {
    const r = simulate({ ...base, portfolioMinor: 0, expectedReturnPct: 0, volatilityPct: 0, stress: "clientGap" });
    expect(r.points[0].p50).toBe(200_000_00 - 35_000_00);
    expect(r.points[3].p50).toBe(200_000_00 - 4 * 35_000_00 + 60_000_00);
  });

  it("drawdown shaves the portfolio by a quarter", () => {
    const r = simulate({ ...base, stress: "drawdown", expectedReturnPct: 0, volatilityPct: 0, monthlyIncomeMinor: 0, monthlyExpensesMinor: 0 });
    expect(r.points[0].p50).toBe(200_000_00 + 375_000_00);
  });

  it("expense jump raises monthly burn by 15%", () => {
    const r = simulate({ ...base, portfolioMinor: 0, expectedReturnPct: 0, volatilityPct: 0, monthlyIncomeMinor: 0, stress: "expenseJump" });
    expect(r.points[0].p50).toBe(200_000_00 - 40_250_00);
  });

  it("rate hike lowers the median path vs. none", () => {
    const plain = simulate({ ...base, months: 36 }).endP50;
    const hiked = simulate({ ...base, months: 36, stress: "rateHike" }).endP50;
    expect(hiked).toBeLessThan(plain);
  });
});

describe("helpers", () => {
  it("averages the last months and ignores older ones", () => {
    expect(monthlyAverage([100, 200, 300, 400, 500, 600, 700], 6)).toBe(450);
    expect(monthlyAverage([], 6)).toBe(0);
  });

  it("sums amounts per calendar month", () => {
    const items = [
      { date: "2026-01-03", amount: 100 },
      { date: "2026-01-20", amount: 50 },
      { date: "2025-12-31", amount: -70 },
      { date: "2026-02-01", amount: -30 },
    ];
    expect(monthlySums(items, (a) => a > 0)).toEqual([150]);
    expect(monthlySums(items, (a) => a < 0)).toEqual([70, 30]);
  });

  it("normalises subscription cycles to a month", () => {
    expect(subscriptionMonthly(1200, "monthly")).toBe(1200);
    expect(subscriptionMonthly(120, "weekly")).toBeCloseTo(520);
    expect(subscriptionMonthly(300, "quarterly")).toBe(100);
    expect(subscriptionMonthly(1200, "yearly")).toBe(100);
  });
});
