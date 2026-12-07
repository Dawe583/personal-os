import { describe, expect, it } from "vitest";
import { convertToBudgetCurrency, goalNeedsFxRates, monthlyNeeded, monthsLeft, sourceProgress } from "./goalProgress";
import type { Budget } from "./types";

const budget: Budget = {
  currency: "CZK",
  categories: [
    { id: "c-saving", name: "Insurance", color: "#000", limit: 1000 },
    { id: "c-income", name: "Salary", color: "#000", income: true },
  ],
  transactions: [
    { id: "t1", date: "2026-10-05", amount: 42000, description: "salary", categoryId: "c-income", createdAt: "" },
    { id: "t2", date: "2026-10-10", amount: -500, description: "groceries", accountId: "a1", createdAt: "" },
    { id: "t3", date: "2026-11-02", amount: -250, description: "ins", categoryId: "c-saving", accountId: "a1", createdAt: "" },
  ],
  subscriptions: [],
  accounts: [
    { id: "a1", name: "Bank", provider: "manual", currency: "CZK", balance: 10000, balanceOn: "2026-10-20", createdAt: "" },
  ],
  allocations: [
    { month: "2026-10", categoryId: "c-saving", amount: 2000 },
    { month: "2026-11", categoryId: "c-saving", amount: 2000 },
  ],
};

describe("sourceProgress", () => {
  it("reads net worth when known and reports null while unknown", () => {
    expect(sourceProgress({ kind: "netWorth" }, { budget, netWorth: 150000 }, "2026-11-29")).toBe(150000);
    expect(sourceProgress({ kind: "netWorth" }, { budget }, "2026-11-29")).toBeNull();
  });

  it("denominates net worth and accounts in the budget currency", () => {
    const fxBudget: Budget = {
      ...budget,
      currency: "EUR",
      accounts: [{ id: "usd", name: "USD account", provider: "manual", currency: "USD", balance: 100, balanceOn: "2026-10-20", createdAt: "" }],
      transactions: [],
    };
    const fxRates = { EUR: 25, USD: 20 };

    expect(sourceProgress({ kind: "netWorth" }, { budget: fxBudget, netWorth: 2500, fxRates }, "2026-11-29")).toBe(100);
    expect(sourceProgress({ kind: "account", refId: "usd" }, { budget: fxBudget, fxRates }, "2026-11-29")).toBe(80);
    expect(sourceProgress({ kind: "account", refId: "usd" }, { budget: fxBudget, fxRates: { EUR: 25 } }, "2026-11-29")).toBeNull();
  });

  it("converts foreign income transactions without unrelated rates", () => {
    const fxBudget: Budget = {
      ...budget,
      currency: "EUR",
      categories: [
        { id: "c-saving", name: "Insurance", color: "#000" },
        { id: "c-income", name: "Salary", color: "#000", income: true },
      ],
      accounts: [{ id: "usd", name: "USD account", provider: "manual", currency: "USD", balance: 100, balanceOn: "2026-11-01", createdAt: "" }],
      transactions: [
        { id: "deposit", date: "2026-11-02", amount: 100, description: "salary", categoryId: "c-income", accountId: "usd", bankCurrency: "USD", createdAt: "" },
        { id: "spend", date: "2026-11-03", amount: -20, description: "premium", categoryId: "c-saving", accountId: "usd", bankCurrency: "USD", createdAt: "" },
        { id: "unrelated", date: "2026-11-04", amount: 999, description: "unrelated", bankCurrency: "GBP", createdAt: "" },
      ],
      allocations: [{ month: "2026-11", categoryId: "c-saving", amount: 50 }],
    };
    const fxRates = { EUR: 25, USD: 20 };

    expect(goalNeedsFxRates({ source: { kind: "budgetCategory", refId: "c-income" } }, fxBudget)).toBe(true);
    expect(goalNeedsFxRates({ source: { kind: "budgetCategory", refId: "c-saving" } }, fxBudget)).toBe(false);
    expect(sourceProgress({ kind: "budgetCategory", refId: "c-income" }, { budget: fxBudget, fxRates }, "2026-11-29")).toBe(80);
    // Savings goals mirror the envelope exactly as Budget calculates it, even while Budget itself is single-currency.
    expect(sourceProgress({ kind: "budgetCategory", refId: "c-saving" }, { budget: fxBudget, fxRates }, "2026-11-29")).toBe(30);
    expect(sourceProgress({ kind: "budgetCategory", refId: "c-income" }, { budget: fxBudget, fxRates: { EUR: 25 } }, "2026-11-29")).toBeNull();
  });

  it("rounds converted financial progress to cents so exact targets stay complete", () => {
    expect(convertToBudgetCurrency(123.45, "USD", "EUR", { USD: 24.7, EUR: 1.2345 })).toBe(2470);
  });

  it("reads an account's current balance including movements after balanceOn", () => {
    expect(sourceProgress({ kind: "account", refId: "a1" }, { budget }, "2026-11-29")).toBe(10000 - 250);
    expect(sourceProgress({ kind: "account", refId: "missing" }, { budget }, "2026-11-29")).toBeNull();
  });

  it("reads a savings category as its envelope availability", () => {
    expect(sourceProgress({ kind: "budgetCategory", refId: "c-saving" }, { budget }, "2026-11-29")).toBe(2000 + 2000 - 250);
  });

  it("sums an income category's transactions", () => {
    expect(sourceProgress({ kind: "budgetCategory", refId: "c-income" }, { budget }, "2026-11-29")).toBe(42000);
  });
});

describe("monthsLeft", () => {
  it("counts the current partial month and later months", () => {
    expect(monthsLeft("2026-12-01", "2026-11-29")).toBe(1);
    expect(monthsLeft("2027-01-15", "2026-11-29")).toBe(2);
    expect(monthsLeft("2027-03-30", "2026-11-29")).toBe(5);
    expect(monthsLeft("2026-11-20", "2026-11-29")).toBe(1);
  });
});

describe("monthlyNeeded", () => {
  it("splits what is left over the months remaining", () => {
    expect(monthlyNeeded({ target: 12000, due: "2027-03-29" }, 3000, "2026-11-29")).toBe(2250);
    expect(monthlyNeeded({ target: 12000, due: "2027-03-29" }, 12000, "2026-11-29")).toBe(0);
    expect(monthlyNeeded({ target: 12000 }, 3000, "2026-11-29")).toBeNull();
  });
});
