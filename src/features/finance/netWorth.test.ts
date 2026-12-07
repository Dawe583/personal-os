import { describe, expect, it } from "vitest";
import type { Asset } from "@/lib/assets";
import { assetDebtOn, assetValueOn, latestReliableNetWorth, netWorthSeries, netWorthStart } from "./netWorth";

const asset = (a: Partial<Asset>): Asset => ({ id: "a1", name: "Camera", category: "camera", purchasedOn: "2025-01-10", priceMinor: 6_000_000, currency: "CZK", docIds: [], jobShares: [], createdAt: "2025-01-10T00:00:00Z", updatedAt: "2025-01-10T00:00:00Z", ...a });

describe("assetValueOn", () => {
  it("counts the price from purchase until disposal", () => {
    const a = asset({ disposedOn: "2025-06-01" });
    expect(assetValueOn(a, "2025-01-09")).toBe(0);
    expect(assetValueOn(a, "2025-01-10")).toBe(6_000_000);
    expect(assetValueOn(a, "2025-06-01")).toBe(0);
  });

  it("follows the depreciation schedule once a year closes", () => {
    const rules = () => ({ depreciation: { thresholdMinor: 8_000_000, groups: [{ group: 1, years: 3, straightFirstRate: 20, straightRate: 40, acceleratedFirstCoeff: 3, acceleratedNextCoeff: 4 }] } }) as never;
    const a = asset({ priceMinor: 10_000_000, depreciation: { method: "straight", group: 1, startYear: 2025 } });
    expect(assetValueOn(a, "2025-12-31", rules)).toBe(10_000_000);
    expect(assetValueOn(a, "2026-03-01", rules)).toBe(8_000_000);
    expect(assetValueOn(a, "2027-03-01", rules)).toBe(4_000_000);
  });
});

describe("assetDebtOn", () => {
  it("owes the instalments and residual still to come", () => {
    const a = asset({ financing: { type: "lease", instalmentMinor: 100_000, every: "monthly", firstOn: "2025-02-01", count: 3, residualMinor: 50_000 } });
    expect(assetDebtOn(a, "2025-01-31")).toBe(350_000);
    expect(assetDebtOn(a, "2025-02-01")).toBe(250_000);
    expect(assetDebtOn(a, "2025-04-01")).toBe(0);
  });
});

describe("netWorthSeries", () => {
  const base = { holdings: () => 0, budget: { currency: "CZK", transactions: [] }, invoices: [], assets: [], fxOn: () => undefined };

  it("adds portfolio, Budget balance, equipment and open invoices, minus financing", () => {
    const { points, unconverted } = netWorthSeries({
      ...base,
      days: ["2025-01-01", "2025-02-15"],
      holdings: (day) => (day === "2025-01-01" ? null : 5000),
      budget: { currency: "CZK", transactions: [{ date: "2025-01-01", amount: 10_000 }, { date: "2025-02-01", amount: -2_000 }] },
      invoices: [
        { issued: "2025-01-05", amount: 300, currency: "EUR" },
        { issued: "2025-01-05", paidOn: "2025-02-01", amount: 1_000, currency: "CZK" },
      ],
      assets: [asset({ financing: { type: "loan", instalmentMinor: 100_000, every: "monthly", firstOn: "2025-02-01", count: 2 } })],
      fxOn: (c) => (c === "EUR" ? 25 : undefined),
    });
    expect(points[0]).toEqual({ date: "2025-01-01", portfolio: 0, cash: 10_000, assets: 0, receivables: 0, debt: 0, total: 10_000, incomplete: true });
    expect(points[1]).toMatchObject({ portfolio: 5000, cash: 8_000, assets: 60_000, receivables: 7_500, debt: -1_000 });
    expect(points[1].total).toBe(5000 + 8000 + 60_000 + 7_500 - 1_000);
    expect(unconverted).toEqual([]);
  });

  it("leaves out amounts it cannot convert and says which currencies", () => {
    const { points, unconverted, unpricedDays } = netWorthSeries({ ...base, days: ["2025-01-01"], holdings: () => 0, invoices: [{ issued: "2025-01-01", amount: 100, currency: "GBP" }] });
    expect(points[0].total).toBe(0);
    expect(points[0].incomplete).toBe(true);
    expect(latestReliableNetWorth({ points, unconverted, unpricedDays })).toBeNull();
    expect(unconverted).toEqual(["GBP"]);
    expect(unpricedDays).toBe(0);
  });

  it("ignores floating-point residue in empty foreign accounts", () => {
    const { points } = netWorthSeries({
      ...base,
      days: ["2025-01-01"],
      budget: {
        currency: "CZK",
        accounts: [{ id: "foreign", currency: "JPY", balance: 0, balanceOn: "2024-12-31" }],
        transactions: [
          { date: "2025-01-01", amount: 100.1, accountId: "foreign" },
          { date: "2025-01-01", amount: -100, accountId: "foreign" },
          { date: "2025-01-01", amount: -0.1, accountId: "foreign" },
        ],
      },
    });
    expect(points[0].cash).toBe(0);
    expect(points[0].incomplete).toBe(false);
  });

  it("starts at the earliest recorded day", () => {
    expect(netWorthStart([undefined, "2025-03-01", "2024-12-01"])).toBe("2024-12-01");
    expect(netWorthStart([])).toBeNull();
  });
});
