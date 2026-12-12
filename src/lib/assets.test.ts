import { describe, expect, it } from "vitest";
import { assetCharges, assetEvents, assetExpiries, assetReturn, assetTotalCost, bookValue, instalments, isAssetChargeBooked, validAsset, type Asset } from "./assets";
import { cz2026 } from "./taxes/rules/cz-2026";
import type { Job } from "./types";

const base: Asset = {
  id: "a1", name: "MacBook", category: "computer", purchasedOn: "2026-01-10", priceMinor: 6_000_000, currency: "CZK",
  docIds: [], jobShares: [], createdAt: "2026-01-10T09:00:00.000Z", updatedAt: "2026-01-10T09:00:00.000Z",
};

const job = (marginMinor: number | undefined): Job => ({
  id: "j1", title: "Site", client: "Acme", currency: "CZK", status: "active",
  baselinePriceMinor: 3_000_000, baselineMinutes: 600, baselineScope: "scope",
  baselineDirectCostMinor: 0, directCostMinor: 0,
  estimateUpdatedAt: "2026-02-01T09:00:00.000Z",
  ...(marginMinor === undefined ? { remainingMinutes: 120 } : { remainingMinutes: 0, directCostMinor: 3_000_000 - marginMinor }),
  work: [], changes: [], createdAt: "2026-02-01T09:00:00.000Z", updatedAt: "2026-02-01T09:00:00.000Z",
} as unknown as Job);

describe("validAsset", () => {
  it("accepts a minimal asset", () => expect(validAsset(base)).toBe(true));
  it("rejects bad category, price and duplicate shares", () => {
    expect(validAsset({ ...base, category: "pet" })).toBe(false);
    expect(validAsset({ ...base, priceMinor: 0 })).toBe(false);
    expect(validAsset({ ...base, jobShares: [{ jobId: "j1", percent: 50 }, { jobId: "j1", percent: 50 }] })).toBe(false);
  });
  it("rejects disposal before purchase and bad financing", () => {
    expect(validAsset({ ...base, disposedOn: "2026-01-01" })).toBe(false);
    expect(validAsset({ ...base, financing: { type: "lease", instalmentMinor: 0, every: "monthly", firstOn: "2026-01-10", count: 12 } })).toBe(false);
  });
});

describe("charges and instalments", () => {
  const leased: Asset = { ...base, financing: { type: "lease", instalmentMinor: 100_000, every: "quarterly", firstOn: "2026-02-15", count: 4, residualMinor: 50_000 } };
  it("sums purchase + instalments + residual", () => {
    expect(assetTotalCost(leased)).toBe(6_000_000 + 4 * 100_000 + 50_000);
    expect(assetTotalCost(base)).toBe(6_000_000);
  });
  it("dates quarterly instalments and folds residual into the last one", () => {
    const charges = assetCharges(leased);
    expect(charges.map((c) => c.date)).toEqual(["2026-01-10", "2026-02-15", "2026-05-15", "2026-08-15", "2026-11-15", "2026-11-15"]);
    const inst = instalments(leased, "2026-03-01");
    expect(inst.paidCount).toBe(1);
    expect(inst.remainingMinor).toBe(350_000);
  });
  it("emits charges of the current month onward only", () => {
    const events = assetEvents([leased], "2026-03-01");
    expect(events).toHaveLength(4);
    expect(events.every((e) => e.amountMinor < 0 && e.source === "asset" && e.date >= "2026-03-01")).toBe(true);
    expect(assetEvents([leased], "2026-03-01").every((e) => !e.id.endsWith("2026-02-15"))).toBe(true);
  });
});

describe("bookValue", () => {
  const depreciable: Asset = { ...base, priceMinor: 9_000_000, depreciation: { method: "straight", group: 1, startYear: 2026 } };
  it("computes straight-line group 1", () => {
    const result = bookValue(depreciable, cz2026)!;
    expect(result.schedule.map((r) => r.depreciationMinor)).toEqual([1_800_000, 3_600_000, 3_600_000]);
    expect(result.schedule.at(-1)!.bookValueMinor).toBe(0);
  });
  it("computes accelerated group 1", () => {
    const result = bookValue({ ...depreciable, depreciation: { method: "accelerated", group: 1, startYear: 2026 } }, cz2026)!;
    expect(result.schedule.map((r) => r.depreciationMinor)).toEqual([3_000_000, 4_000_000, 2_000_000]);
    expect(result.schedule.at(-1)!.bookValueMinor).toBe(0);
  });
  it("fully depreciates straight-line schedules despite per-year rounding", () => {
    // 80 000,01 Kč: each year's rounded rate rounds down, so without the
    // final year absorbing the remainder a few haléře stay on the books forever.
    for (const [group, years] of [[1, 3], [2, 5], [3, 10], [4, 20], [5, 30], [6, 50]] as const) {
      const result = bookValue({ ...base, priceMinor: 8_000_001, depreciation: { method: "straight", group, startYear: 2026 } }, cz2026)!;
      expect(result.schedule).toHaveLength(years);
      expect(result.schedule.reduce((sum, r) => sum + r.depreciationMinor, 0)).toBe(8_000_001);
      expect(result.schedule.at(-1)!.bookValueMinor).toBe(0);
    }
    const group2 = bookValue({ ...base, priceMinor: 8_000_001, depreciation: { method: "straight", group: 2, startYear: 2026 } }, cz2026)!;
    expect(group2.schedule.map((r) => r.depreciationMinor)).toEqual([880_000, 1_780_000, 1_780_000, 1_780_000, 1_780_001]);
  });
  it("hides the schedule without rules and flags below-threshold assets", () => {
    expect(bookValue(depreciable, undefined)).toBeUndefined();
    expect(bookValue({ ...base, priceMinor: 5_000_000, depreciation: depreciable.depreciation }, cz2026)!.belowThreshold).toBe(true);
  });
});

describe("assetReturn", () => {
  it("applies job margin times share and reports unknown margin", () => {
    const asset: Asset = { ...base, jobShares: [{ jobId: "j1", percent: 50 }] };
    const r = assetReturn(asset, [job(1_000_000)], "2026-03-01");
    expect(r.recoveredMinor).toBe(500_000);
    expect(r.percent).toBeCloseTo(500_000 / 6_000_000 * 100);
    const unknown = assetReturn(asset, [job(undefined)], "2026-03-01");
    expect(unknown.recoveredMinor).toBe(0);
    expect(unknown.unknownShares).toEqual([{ jobId: "j1", percent: 50 }]);
  });
});

describe("expiries and booking", () => {
  it("flags warranty and insurance ending within the window", () => {
    const asset: Asset = { ...base, warrantyUntil: "2026-03-20", insurance: { provider: "VZP", until: "2026-03-22" }, docIds: [] };
    expect(assetExpiries([asset], "2026-03-10").map((e) => e.kind)).toEqual(["warranty", "insurance"]);
    expect(assetExpiries([{ ...asset, disposedOn: "2026-03-01" }], "2026-03-10")).toHaveLength(0);
  });
  it("matches a booked charge by asset and chargeId or legacy date+amount", () => {
    const charge = { id: "2026-01-10:purchase", date: "2026-01-10", amountMinor: 50_000 };
    expect(isAssetChargeBooked(base, charge, [{ assetId: "a1", chargeId: "2026-01-10:purchase" }])).toBe(true);
    expect(isAssetChargeBooked(base, charge, [{ assetId: "a2", chargeId: "2026-01-10:purchase" }])).toBe(false);
    expect(isAssetChargeBooked(base, charge, [{ assetId: "a1", chargeId: "2026-01-10:residual" }])).toBe(false);
    expect(isAssetChargeBooked(base, charge, [{ assetId: "a1", date: "2026-01-10", amount: -500 }])).toBe(true);
    expect(isAssetChargeBooked(base, charge, [{ assetId: "a1", date: "2026-01-10", amount: -501 }])).toBe(false);
  });
});
