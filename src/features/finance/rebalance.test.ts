import { describe, expect, it } from "vitest";
import { allocateInflow, cleanTargets, driftRows, normalizeTargets, rebalanceDeltas, totalDrift, untargetedWeight, type AllocationTarget } from "./rebalance";

const target = (key: string, weight: number, kind: "symbol" | "class" = "symbol"): AllocationTarget => ({ id: `${kind}:${key}`, kind, key, weight });

describe("cleanTargets", () => {
  it("keeps valid targets and drops junk and duplicates", () => {
    const out = cleanTargets([
      target("AAPL", 0.5),
      { kind: "class", key: "etf", weight: 0.3 },
      target("AAPL", 0.4), // duplicate of the first
      { kind: "weird", key: "x", weight: 0.1 },
      { kind: "symbol", key: "", weight: 0.1 },
      { kind: "symbol", key: "MSFT", weight: -2 },
      { kind: "symbol", key: "NVDA", weight: 12 },
      "junk",
    ]);
    expect(out).toHaveLength(4);
    expect(out[0]).toMatchObject({ kind: "symbol", key: "AAPL", weight: 0.5 });
    // Weights are clamped into 0..1.
    expect(out.find((x) => x.key === "MSFT")?.weight).toBe(0);
    expect(out.find((x) => x.key === "NVDA")?.weight).toBe(1);
  });
});

describe("normalizeTargets", () => {
  it("rescales weights to sum to one and leaves a clean list alone", () => {
    const out = normalizeTargets([target("A", 2), target("B", 6)]);
    expect(out.map((x) => x.weight)).toEqual([0.25, 0.75]);
    const clean = [target("A", 0.4), target("B", 0.6)];
    expect(normalizeTargets(clean)).toBe(clean);
    expect(normalizeTargets([])).toEqual([]);
  });
});

describe("driftRows", () => {
  const targets = [target("etf", 0.6, "class"), target("BTCUSD", 0.3)];

  it("computes current vs target in percentage points and flags the threshold", () => {
    const rows = driftRows(
      [
        { key: "etf", valueCzk: 50_000 },
        { key: "BTCUSD", valueCzk: 40_000 },
        { key: "__other__", valueCzk: 10_000 },
      ],
      targets,
      5,
    );
    const etf = rows.find((r) => r.key === "etf")!;
    // 50 % vs a 60 % target → -10 pp, over a 5 pp threshold.
    expect(etf.current).toBeCloseTo(0.5);
    expect(etf.drift).toBeCloseTo(-10);
    expect(etf.offTarget).toBe(true);
    const btc = rows.find((r) => r.key === "BTCUSD")!;
    expect(btc.drift).toBeCloseTo(10);
    const other = rows.find((r) => r.kind === "other")!;
    expect(other.target).toBeCloseTo(0.1);
    expect(other.offTarget).toBe(false);
  });

  it("handles an empty portfolio without dividing by zero", () => {
    const rows = driftRows([], targets, 5);
    expect(rows.find((r) => r.key === "etf")?.current).toBe(0);
  });
});

describe("rebalanceDeltas", () => {
  it("returns buy and sell amounts that reach the target", () => {
    const deltas = rebalanceDeltas(
      [
        { key: "etf", valueCzk: 40_000 },
        { key: "BTCUSD", valueCzk: 60_000 },
      ],
      [target("etf", 0.5, "class"), target("BTCUSD", 0.5)],
    );
    expect(deltas.find((d) => d.key === "etf")?.deltaCzk).toBeCloseTo(10_000);
    expect(deltas.find((d) => d.key === "BTCUSD")?.deltaCzk).toBeCloseTo(-10_000);
    // The "other" bucket has no target and no value here → a zero row.
    expect(deltas.find((d) => d.kind === "other")?.deltaCzk).toBeCloseTo(0);
  });
});

describe("allocateInflow", () => {
  const targets = [target("etf", 0.6, "class"), target("BTCUSD", 0.3), target("XAUUSD", 0.1)];

  it("fills the underweight bucket first when cash covers the deficit", () => {
    const cash = 10_000;
    const out = allocateInflow(
      [
        { key: "etf", valueCzk: 40_000 },
        { key: "BTCUSD", valueCzk: 60_000 },
      ],
      targets,
      cash,
    );
    const etf = out.find((o) => o.key === "etf")!;
    // Post-inflow total 110 000 → targets 66/33/11; deficits 26/0/11 → cash split 26:11.
    expect(etf.amountCzk).toBeCloseTo((26_000 / 37_000) * cash);
    expect(out.find((o) => o.key === "XAUUSD")?.amountCzk).toBeCloseTo((11_000 / 37_000) * cash);
    expect(out.find((o) => o.key === "BTCUSD")).toBeUndefined();
    expect(out.reduce((n, o) => n + o.amountCzk, 0)).toBeCloseTo(cash);
  });

  it("splits leftover by target weight once deficits are covered", () => {
    const cash = 50_000;
    const out = allocateInflow(
      [
        { key: "etf", valueCzk: 58_000 },
        { key: "BTCUSD", valueCzk: 30_000 },
        { key: "XAUUSD", valueCzk: 12_000 },
      ],
      targets,
      cash,
    );
    // Total after 150 000 → targets 90/45/15; deficits 32/15/3 = 50 000 exactly.
    expect(out.find((o) => o.key === "etf")?.amountCzk).toBeCloseTo(32_000);
    expect(out.find((o) => o.key === "BTCUSD")?.amountCzk).toBeCloseTo(15_000);
    expect(out.find((o) => o.key === "XAUUSD")?.amountCzk).toBeCloseTo(3_000);
    expect(out.reduce((n, o) => n + o.amountCzk, 0)).toBeCloseTo(cash);
  });

  it("scales the split when deficits exceed the cash", () => {
    const cash = 5_000;
    const out = allocateInflow([{ key: "etf", valueCzk: 0 }], [target("etf", 0.8, "class"), target("BTCUSD", 0.2)], cash);
    // Deficits 4 000 vs 1 000 → etf gets 80 %.
    expect(out.find((o) => o.key === "etf")?.amountCzk).toBeCloseTo(4_000);
    expect(out.reduce((n, o) => n + o.amountCzk, 0)).toBeCloseTo(cash);
  });

  it("returns nothing for no cash or no targets", () => {
    expect(allocateInflow([{ key: "etf", valueCzk: 1 }], targets, 0)).toEqual([]);
    expect(allocateInflow([{ key: "etf", valueCzk: 1 }], [], 100)).toEqual([]);
  });
});

describe("untargetedWeight / totalDrift", () => {
  it("reports the free share and the summed absolute drift", () => {
    const targets = [target("A", 0.4), target("B", 0.35)];
    expect(untargetedWeight(targets)).toBeCloseTo(0.25);
    const rows = driftRows([{ key: "A", valueCzk: 60 }, { key: "B", valueCzk: 20 }, { key: "__other__", valueCzk: 20 }], targets);
    expect(totalDrift(rows)).toBeCloseTo(40); // A +20, B -15, other -5
  });
});
