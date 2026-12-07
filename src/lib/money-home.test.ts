import { describe, expect, it } from "vitest";
import { emptyBudget } from "./seed";
import { newCashflowPlan } from "./cashflow";
import { newTaxYear } from "./taxes";
import { moneyHomeSnapshot, type MoneyHomeInput } from "./money-home";
import type { Doc, Invoice } from "./types";
import type { TimeEntry } from "./time";

const today = "2026-12-07";
const at = "2026-01-01T08:00:00.000Z";

const invoice = (id: string, amount: number, currency: string, due: string, paidOn?: string): Invoice => ({
  id,
  number: `2026-${id}`,
  client: `Client ${id}`,
  issued: "2026-11-01",
  due,
  amount,
  currency,
  ...(paidOn ? { paidOn } : {}),
  createdAt: at,
  updatedAt: at,
});

const entry = (id: string, minutes: number, date: string, rateMinorPerHour?: number, currency?: string): TimeEntry => ({
  id,
  date,
  minutes,
  billable: true,
  ...(rateMinorPerHour !== undefined ? { rateMinorPerHour } : {}),
  ...(currency ? { currency } : {}),
  createdAt: at,
  updatedAt: at,
});

const doc = (id: string, kind: Doc["kind"], expires: string, amount?: number): Doc => ({
  id,
  title: `Doc ${id}`,
  kind,
  expires,
  notice: 30,
  ...(amount !== undefined ? { amount, currency: "CZK" } : {}),
  createdAt: at,
  updatedAt: at,
});

function input(overrides: Partial<MoneyHomeInput> = {}): MoneyHomeInput {
  const budget = {
    ...emptyBudget(),
    categories: [
      { id: "food", name: "Food", color: "#f00", limit: 1000 },
      { id: "salary", name: "Salary", color: "#0f0", income: true },
    ],
    transactions: [
      { id: "tx-in", date: "2026-12-01", amount: 5000, description: "Salary", categoryId: "salary", createdAt: at },
      { id: "tx-food", date: "2026-12-02", amount: -700, description: "Groceries", categoryId: "food", createdAt: at },
      { id: "tx-other", date: "2026-12-03", amount: -100, description: "Misc", createdAt: at },
    ],
    subscriptions: [
      { id: "s-monthly", name: "Monthly app", amount: 1000, currency: "CZK", cycle: "monthly" as const, next: "2026-12-10", createdAt: at },
      { id: "s-weekly", name: "Weekly app", amount: 10, currency: "EUR", cycle: "weekly" as const, next: "2026-12-07", createdAt: at },
      { id: "s-cancelled", name: "Cancelled", amount: 99, currency: "CZK", cycle: "monthly" as const, next: "2026-12-11", cancelled: true, createdAt: at },
    ],
  };
  return {
    budget,
    invoices: [
      invoice("open", 1200, "EUR", "2026-12-20"),
      invoice("late", 800, "CZK", "2026-11-20"),
      invoice("paid", 999, "CZK", "2026-11-01", "2026-11-01"),
    ],
    jobs: [],
    offers: [],
    cashflow: [{ ...newCashflowPlan("CZK", today), balanceMinor: 300000, reserveMinor: 200000 }],
    assets: [],
    contracts: [],
    timeEntries: [
      entry("e1", 120, "2026-11-01", 100000, "EUR"),
      entry("e2", 60, "2026-12-05", 100000, "EUR"),
      entry("e3", 90, "2026-10-20"),
    ],
    documents: [
      doc("insurance", "insurance", "2026-12-20", 500),
      doc("passport", "id", "2026-12-20", 100),
      doc("far", "contract", "2027-02-01", 100),
    ],
    taxYears: [],
    ...overrides,
  };
}

describe("moneyHomeSnapshot", () => {
  it("summarizes the month without mixing spending envelopes or currencies", () => {
    const snapshot = moneyHomeSnapshot(input(), today);
    expect(snapshot.monthly).toMatchObject({
      currency: "CZK",
      incomeMinor: 500000,
      spentMinor: 80000,
      netMinor: 420000,
      limitMinor: 100000,
      uncategorizedMinor: 10000,
      spentShare: 0.8,
    });
    expect(snapshot.monthly.topCategories[0]).toMatchObject({ id: "food", totalMinor: 70000 });
    expect(snapshot.invoices.map((row) => [row.currency, row.amountMinor, row.overdueMinor])).toEqual([
      ["CZK", 80000, 80000],
      ["EUR", 120000, 0],
    ]);
  });

  it("projects runway and reserve dates from saved cashflow plans", () => {
    const [plan] = moneyHomeSnapshot(input(), today).cashflow;
    expect(plan).toMatchObject({ currency: "CZK", balanceMinor: 300000, reserveMinor: 200000, burnMinor: 100000, runwayMonths: 3, reserveMonths: 2 });
    expect(plan.zeroOn).toBe("2027-03-10");
    expect(plan.reserveOn).toBe("2027-01-10");
    expect(plan.months).toHaveLength(6);
  });

  it("keeps unpriced and foreign unbilled time separate and marks stale work", () => {
    const rows = moneyHomeSnapshot(input(), today).unbilled;
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ currency: "EUR", entries: 2, minutes: 180, pricedAmountMinor: 300000, staleEntries: 1, staleMinutes: 120, stalePricedAmountMinor: 200000, oldestDate: "2026-11-01" });
    expect(rows[1]).toMatchObject({ entries: 1, minutes: 90, pricedAmountMinor: 0, unpricedEntries: 1, staleEntries: 1 });
    expect(rows[1].currency).toBeUndefined();
  });

  it("expands recurring subscription charges inside the horizon without cancelled rows", () => {
    const snapshot = moneyHomeSnapshot(input(), today);
    expect(snapshot.upcomingCharges.map((row) => `${row.subscription.id}:${row.date}`)).toEqual([
      "s-weekly:2026-12-07",
      "s-monthly:2026-12-10",
      "s-weekly:2026-12-14",
      "s-weekly:2026-12-21",
      "s-weekly:2026-12-28",
      "s-weekly:2027-01-04",
    ]);
    expect(snapshot.upcomingCharges.some((row) => row.subscription.id === "s-cancelled")).toBe(false);
    expect(snapshot.subscriptions.find((row) => row.currency === "EUR")).toMatchObject({ count: 1, upcomingCount: 5, upcomingAmountMinor: 5000 });
  });

  it("keeps only financial document deadlines and unfilled tax obligations", () => {
    const taxYear = { ...newTaxYear(2026, "flat_tax"), filedOn: [] };
    const snapshot = moneyHomeSnapshot(input({ taxYears: [taxYear] }), today);
    expect(snapshot.documents.map((row) => row.document.id)).toEqual(["insurance", "passport"]);
    expect(snapshot.documents[0]).toMatchObject({ amountMinor: 50000, currency: "CZK", expired: false, days: 13 });
    expect(snapshot.taxes.some((row) => row.kind === "flat_tax" && row.date === "2026-12-21")).toBe(true);
  });

  it("keeps long-overdue annual tax filings visible while trimming old monthly noise", () => {
    const snapshot = moneyHomeSnapshot(input({ taxYears: [newTaxYear(2026)] }), "2027-07-01");
    expect(snapshot.taxes.map((row) => row.kind)).toEqual(expect.arrayContaining(["return", "social_overview", "health_overview"]));
    expect(snapshot.taxes.map((row) => row.kind)).not.toContain("advance");
  });

  it("orders attention by severity and due date with stable source links", () => {
    const taxYear = { ...newTaxYear(2026, "flat_tax"), filedOn: [] };
    const snapshot = moneyHomeSnapshot(input({ taxYears: [taxYear] }), today);
    expect(snapshot.attention[0]).toMatchObject({ kind: "invoice", tone: "danger", id: "invoice:late", href: "/invoices?invoice=late#inv-detail" });
    expect(snapshot.attention.map((row) => row.kind)).toEqual(expect.arrayContaining(["reserve", "zero", "unbilled", "subscription", "document"]));
    expect(snapshot.attention.find((row) => row.kind === "reserve")).toMatchObject({ currency: "CZK", href: "/cashflow?currency=CZK" });
    expect(snapshot.attention.filter((row) => row.kind === "subscription").length).toBeGreaterThan(0);
  });
});
