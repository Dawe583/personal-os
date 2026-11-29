import { describe, expect, it } from "vitest";
import { compareRegimes, obligations, reserveShare, taxEvents, vatWatch, yearExpenses, yearIncome } from "./calc";
import { newTaxYear } from "./index";
import { cz2026 } from "./rules/cz-2026";
import { cz2027 } from "./rules/cz-2027";
import { ruleFor, ruleYears } from "./rules";
import type { Budget, Invoice } from "../types";

const invoice = (n: number, paidOn: string, amount: number, currency = "CZK"): Invoice => ({
  id: `inv-${n}`, number: `2026${String(n).padStart(3, "0")}`, client: "Test", issued: "2026-01-01", due: "2026-01-15",
  amount, currency, paidOn, createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z",
});

const budget = (currency: string, transactions: { date: string; amount: number; categoryId?: string }[]): Budget => ({
  currency,
  categories: [{ id: "biz", name: "Podnikání", color: "#000" }, { id: "life", name: "Život", color: "#111" }],
  transactions: transactions.map((t, i) => ({ id: `t-${i}`, date: t.date, amount: t.amount, description: `T${i}`, categoryId: t.categoryId, createdAt: "2026-01-01T00:00:00Z" })),
  subscriptions: [],
});

describe("yearIncome", () => {
  it("sums only invoices paid inside the year, converted to CZK", () => {
    const year = newTaxYear(2026);
    year.rates.push({ currency: "EUR", czkPerUnit: 25, source: "uniform" });
    const got = yearIncome([invoice(1, "2026-03-10", 1000), invoice(2, "2026-04-01", 100, "EUR"), invoice(3, "2025-12-20", 5000), invoice(4, "2026-05-01", 200, "USD")], year);
    expect(got.totalMinor).toBe(1000 * 100 + Math.round(100 * 100 * 25));
    expect(got.unconverted.map((i) => i.id)).toEqual(["inv-4"]);
  });
});

describe("yearExpenses", () => {
  it("sums negative transactions of selected categories only", () => {
    const year = newTaxYear(2026);
    year.expenseCategoryIds = ["biz"];
    const got = yearExpenses(budget("CZK", [
      { date: "2026-02-01", amount: -500, categoryId: "biz" },
      { date: "2026-02-02", amount: -200, categoryId: "life" },
      { date: "2026-02-03", amount: 700, categoryId: "biz" },
      { date: "2025-12-31", amount: -999, categoryId: "biz" },
    ]), year);
    expect(got.totalMinor).toBe(500 * 100);
  });
});

describe("compareRegimes", () => {
  const income = 120_000_000; // 1.2M Kč
  const expenses = 20_000_000;
  it("compares all three regimes and blocks flat tax over the band limit", () => {
    const year = newTaxYear(2026, "flat_expenses");
    year.flatExpenseActivity = "trade";
    const results = compareRegimes(income, expenses, cz2026, year);
    const flat = results.find((r) => r.regime === "flat_tax")!;
    expect(flat.eligible).toBe(true);
    expect(flat.totalMinor).toBe(12 * 1_674_500); // band 2 for 1.2M
    const actual = results.find((r) => r.regime === "actual_expenses")!;
    const base = income - expenses;
    const tax = Math.round(base * 0.15) - Math.min(Math.round(base * 0.15), 3_084_000);
    const social = Math.round(base * 0.55 * 0.292);
    const health = Math.round(base * 0.5 * 0.135);
    expect(actual.totalMinor).toBe(tax + Math.max(social, 6 * 5_720_00 + 6 * 5_005_00) + Math.max(health, 12 * 3_306_00));
    const flatExp = results.find((r) => r.regime === "flat_expenses")!;
    const flatBase = income - Math.min(Math.round(income * 0.6), 120_000_000);
    expect(flatBase).toBe(48_000_000);
    const expTax = Math.round(flatBase * 0.15) - 3_084_000;
    expect(flatExp.totalMinor).toBe(expTax + Math.max(Math.round(flatBase * 0.55 * 0.292), 6 * 5_720_00 + 6 * 5_005_00) + Math.max(Math.round(flatBase * 0.5 * 0.135), 12 * 3_306_00));
  });

  it("marks flat tax ineligible above band 3 income limit", () => {
    const year = newTaxYear(2026);
    const results = compareRegimes(250_000_000, 0, cz2026, year);
    expect(results.find((r) => r.regime === "flat_tax")!.eligible).toBe(false);
  });

  it("keeps every line explainable via formula + inputs", () => {
    const results = compareRegimes(income, expenses, cz2026, newTaxYear(2026));
    for (const r of results) for (const l of r.lines) {
      expect(l.formula.cs.length).toBeGreaterThan(0);
      expect(l.formula.en.length).toBeGreaterThan(0);
    }
  });
});

describe("obligations", () => {
  it("lists filings for flat_expenses and skips flat-tax advances", () => {
    const year = newTaxYear(2026, "flat_expenses");
    const got = obligations(cz2026, year, "2026-06-15");
    expect(got.filter((o) => o.kind === "flat_tax")).toHaveLength(0);
    expect(got.some((o) => o.kind === "return" && o.date === "2027-05-03")).toBe(true);
    expect(got.some((o) => o.kind === "advance" && o.date === "2026-06-30")).toBe(true); // social, end of month
    expect(got.some((o) => o.kind === "advance" && o.date === "2026-06-08")).toBe(true); // health, 8th
  });

  it("switches monthly obligations to flat-tax advances and marks filed ones", () => {
    const year = newTaxYear(2026, "flat_tax");
    year.filedOn.push({ filingId: "flat_tax_monthly:2026-02", date: "2026-02-19" });
    const got = obligations(cz2026, year, "2026-04-01");
    const flat = got.filter((o) => o.kind === "flat_tax");
    expect(flat.length).toBeGreaterThan(0);
    expect(flat.find((o) => o.filingId === "flat_tax_monthly:2026-02")!.filed).toBe("2026-02-19");
    expect(got.filter((o) => o.kind === "advance")).toHaveLength(0);
  });
});

describe("reserveShare and vatWatch", () => {
  it("applies the year's total share to received income", () => {
    const year = newTaxYear(2026, "flat_tax");
    const results = compareRegimes(50_000_000, 0, cz2026, year);
    const { percent, toSetAsideMinor } = reserveShare(results.find((r) => r.regime === "flat_tax"), 50_000_000);
    expect(percent).toBeCloseTo(0.24, 2);
    expect(toSetAsideMinor).toBe(Math.round(50_000_000 * percent));
  });

  it("watches rolling twelve-month turnover against the VAT threshold", () => {
    const year = newTaxYear(2026);
    const got = vatWatch([invoice(1, "2026-03-01", 15000), invoice(2, "2026-01-01", 25000)], cz2026, year, "2026-06-01");
    expect(got.turnoverMinor).toBe(4_000_000);
    expect(got.fraction).toBeCloseTo(0.02, 2);
  });
});

describe("taxEvents and ruleFor", () => {
  it("emits flat-tax advances for flat_tax regime only", () => {
    const flat = taxEvents(cz2026, newTaxYear(2026, "flat_tax"), "2026-11-23");
    expect(flat.length).toBeGreaterThan(0);
    expect(flat.every((e) => e.amountMinor < 0)).toBe(true);
    const standard = taxEvents(cz2026, newTaxYear(2026, "flat_expenses"), "2026-11-23");
    expect(standard.some((e) => e.id.startsWith("tax-flat_tax"))).toBe(false);
  });

  it("moves deadlines off weekends and holidays to the next working day", () => {
    const dues = obligations(cz2026, newTaxYear(2026), "2026-11-01");
    // 2 May 2027 is a Sunday -> Monday 3 May 2027.
    expect(dues.find((o) => o.filingId === "return")?.date).toBe("2027-05-03");
    // 8 Feb 2026 is a Sunday -> Monday 9 Feb 2026.
    expect(dues.find((o) => o.filingId === "advance_health:2026-02")?.date).toBe("2026-02-09");
    // 31 Jan 2026 is a Saturday -> Monday 2 Feb 2026 (crosses month end).
    expect(dues.find((o) => o.filingId === "advance_social:2026-01")?.date).toBe("2026-02-02");
  });

  it("shifts cashflow tax events off non-working days", () => {
    const evs = taxEvents(cz2026, newTaxYear(2026), "2026-09-01");
    const sep = evs.find((e) => e.id === "tax-advance_health-2026-09");
    // 8 Sep 2026 is a Tuesday -> unchanged.
    expect(sep?.date).toBe("2026-09-08");
  });

  it("returns undefined for a year without verified rules", () => {
    expect(ruleFor(2025)).toBeUndefined();
    expect(ruleFor(2026)).toBe(cz2026);
    expect(ruleFor(2027)).toBe(cz2027);
    expect(ruleYears()).toContain(2027);
  });
});

describe("cz-2027 rules", () => {
  it("uses the 2027 statutory minimum advances and flat-tax bands", () => {
    expect(cz2027.social.minMonthlyAdvanceMinor).toBe(528_100); // 5 281 Kč
    expect(cz2027.health.minMonthlyAdvanceMinor).toBe(348_800); // 3 488 Kč
    expect(cz2027.flatTax.bands.map((b) => b.monthlyMinor)).toEqual([966_100, 1_674_500, 2_713_900]);
    expect(cz2027.incomeTax.upperThresholdMinor).toBe(185_986_800); // 36 × 51 663 Kč
  });

  it("schedules 2027 advances at the new amounts and files deadlines in 2028", () => {
    const year = newTaxYear(2027);
    const events = taxEvents(cz2027, year, "2027-01-05");
    expect(events.find((e) => e.id === "tax-advance_social-2027-01")?.amountMinor).toBe(-528_100);
    expect(events.find((e) => e.id === "tax-advance_health-2027-02")?.amountMinor).toBe(-348_800);
    const dues = obligations(cz2027, year, "2027-01-05");
    expect(dues.find((o) => o.filingId === "return")?.date).toBe("2028-05-02");
    // Flat tax band 1: 9 661 Kč monthly for flat_tax regime.
    expect(taxEvents(cz2027, newTaxYear(2027, "flat_tax"), "2027-01-05").find((e) => e.id.startsWith("tax-flat_tax"))?.amountMinor).toBe(-966_100);
  });
});
