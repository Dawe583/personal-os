import { describe, expect, it } from "vitest";
import type { Budget, BudgetCategory, Subscription, Transaction } from "./types";
import type { Expense } from "./expenses";
import { cashflowLeaks, duplicateCharges, moneyInsights, risingSubscriptions, spendingSpikes, uncategorizedSpending, unexpectedRecurring } from "./money-insights";

const at = "2026-11-24T10:00:00.000Z";
const today = "2026-11-24";
const tx = (id: string, date: string, amount: number, description: string, extra: Partial<Transaction> = {}): Transaction => ({ id, date, amount, description, createdAt: at, ...extra });
const cat = (id: string, name: string, extra: Partial<BudgetCategory> = {}): BudgetCategory => ({ id, name, color: "#fff", ...extra });
const sub = (id: string, name: string, amount: number, extra: Partial<Subscription> = {}): Subscription => ({ id, name, amount, currency: "CZK", cycle: "monthly", next: "2026-10-01", createdAt: at, ...extra });
const budget = (partial: Partial<Budget> = {}): Budget => ({ currency: "CZK", categories: [], transactions: [], subscriptions: [], ...partial });
const expense = (id: string, date: string, totalMinor: number, extra: Partial<Expense> = {}): Expense => ({ id, date, totalMinor, currency: "CZK", category: "other", paidBy: "card", deductible: false, receipt: { blobKey: "b", mime: "image/jpeg", name: "r.jpg" }, createdAt: at, updatedAt: at, ...extra });

describe("spendingSpikes", () => {
  const cats = [cat("food", "Groceries"), cat("fun", "Fun"), cat("pay", "Salary", { income: true })];

  it("flags a category way above its rolling average, with its records", () => {
    const b = budget({
      categories: cats,
      transactions: [
        tx("h1", "2026-08-10", -1000, "Albert", { categoryId: "food" }),
        tx("h2", "2026-09-10", -1000, "Albert", { categoryId: "food" }),
        tx("h3", "2026-10-10", -1000, "Albert", { categoryId: "food" }),
        tx("n1", "2026-11-05", -4000, "Albert", { categoryId: "food" }),
        tx("n2", "2026-11-06", -2000, "Lidl", { categoryId: "food" }),
      ],
    });
    const insights = spendingSpikes(b, today);
    expect(insights).toHaveLength(1);
    expect(insights[0].id).toBe("spike:food@2026-11");
    expect(insights[0].severity).toBe("alert");
    expect(insights[0].params.ratio).toBe(6);
    expect(insights[0].records.map((r) => r.id)).toEqual(["n2", "n1"]);
  });

  it("stays silent below the ratio and the absolute floor, and for income categories", () => {
    const b = budget({
      categories: cats,
      transactions: [
        tx("h1", "2026-10-10", -1000, "Albert", { categoryId: "food" }),
        tx("n1", "2026-11-05", -1400, "Albert", { categoryId: "food" }),
        tx("f1", "2026-10-10", -80, "Kino", { categoryId: "fun" }),
        tx("f2", "2026-11-05", -160, "Kino", { categoryId: "fun" }),
        tx("s1", "2026-10-05", 30000, "Employer", { categoryId: "pay" }),
        tx("s2", "2026-11-05", 90000, "Employer", { categoryId: "pay" }),
      ],
    });
    expect(spendingSpikes(b, today)).toEqual([]);
  });

  it("needs at least one full month of history", () => {
    const b = budget({ categories: cats, transactions: [tx("n1", "2026-11-05", -5000, "Albert", { categoryId: "food" })] });
    expect(spendingSpikes(b, today)).toEqual([]);
  });
});

describe("duplicateCharges", () => {
  it("flags the same payee charged the same amount within a few days", () => {
    const b = budget({
      transactions: [
        tx("d1", "2026-11-20", -499, "SPOTIFY P123"),
        tx("d2", "2026-11-22", -499, "Spotify P123"),
      ],
    });
    const insights = duplicateCharges(b, today);
    expect(insights).toHaveLength(1);
    expect(insights[0].params.count).toBe(2);
    expect(insights[0].records).toHaveLength(2);
  });

  it("ignores a normal monthly cadence and small purchases", () => {
    const b = budget({
      transactions: [
        tx("d1", "2026-10-20", -499, "SPOTIFY P123"),
        tx("d2", "2026-11-20", -499, "Spotify P123"),
        tx("c1", "2026-11-20", -50, "Coffee"),
        tx("c2", "2026-11-21", -50, "Coffee"),
      ],
    });
    expect(duplicateCharges(b, today)).toEqual([]);
  });
});

describe("risingSubscriptions", () => {
  it("flags a booked charge higher than the previous one", () => {
    const s = sub("s1", "Netflix", 299);
    const b = budget({
      subscriptions: [s],
      transactions: [
        tx("c1", "2026-10-01", -299, "Netflix", { subscriptionId: "s1" }),
        tx("c2", "2026-11-01", -349, "Netflix", { subscriptionId: "s1" }),
      ],
    });
    const insights = risingSubscriptions(b);
    expect(insights).toHaveLength(1);
    expect(insights[0].id).toBe("subrise:s1@2026-11-01");
    expect(insights[0].params).toMatchObject({ was: 299, now: 349 });
    expect(insights[0].records.at(-1)).toMatchObject({ kind: "subscription", id: "s1" });
  });

  it("matches imported charges by payee and stays silent on a flat price", () => {
    const b = budget({
      subscriptions: [sub("s1", "Netflix", 299)],
      transactions: [
        tx("c1", "2026-10-01", -299, "NETFLIX.COM"),
        tx("c2", "2026-11-01", -299, "NETFLIX.COM"),
      ],
    });
    expect(risingSubscriptions(b)).toEqual([]);
  });
});

describe("unexpectedRecurring", () => {
  it("surfaces a steady payment that is not a subscription yet", () => {
    const b = budget({
      transactions: [
        tx("r1", "2026-09-10", -199, "ICLOUD"),
        tx("r2", "2026-10-10", -199, "ICLOUD"),
        tx("r3", "2026-11-10", -199, "ICLOUD"),
      ],
    });
    const insights = unexpectedRecurring(b, today);
    expect(insights).toHaveLength(1);
    expect(insights[0].kind).toBe("recurring");
    expect(insights[0].params.cycle).toBe("monthly");
    expect(insights[0].records).toHaveLength(3);
  });

  it("skips payees already tracked as subscriptions or dismissed", () => {
    const transactions = [
      tx("r1", "2026-09-10", -199, "ICLOUD"),
      tx("r2", "2026-10-10", -199, "ICLOUD"),
      tx("r3", "2026-11-10", -199, "ICLOUD"),
    ];
    expect(unexpectedRecurring(budget({ transactions, subscriptions: [sub("s", "iCloud", 199)] }), today)).toEqual([]);
    expect(unexpectedRecurring(budget({ transactions, dismissedRecurring: ["icloud"] }), today)).toEqual([]);
  });
});

describe("uncategorizedSpending", () => {
  it("counts recent money out with no category and unsorted receipts", () => {
    const b = budget({
      categories: [cat("food", "Groceries")],
      transactions: [
        tx("u1", "2026-11-10", -300, "???"),
        tx("u2", "2026-11-12", -200, "???", { categoryId: "gone" }),
        tx("u3", "2026-11-12", -500, "Albert", { categoryId: "food" }),
        tx("old", "2026-01-01", -999, "???"),
      ],
    });
    const expenses = [expense("e1", "2026-11-15", 15000)];
    const insights = uncategorizedSpending(b, expenses, today);
    expect(insights).toHaveLength(1);
    expect(insights[0].params.count).toBe(3);
    expect(insights[0].params.amount).toBe(650);
    expect(insights[0].records.some((r) => r.kind === "expense")).toBe(true);
  });

  it("returns nothing when everything is filed", () => {
    const b = budget({ categories: [cat("food", "Groceries")], transactions: [tx("u3", "2026-11-12", -500, "Albert", { categoryId: "food" })] });
    expect(uncategorizedSpending(b, [], today)).toEqual([]);
  });
});

describe("cashflowLeaks", () => {
  const forecast = {
    months: [
      { month: "2026-11", invoices: 0, pipeline: 0, expenses: 0, net: 5000, balance: 10000 },
      { month: "2026-12", invoices: 0, pipeline: 0, expenses: 0, net: -3000, balance: 7000 },
      { month: "2027-01", invoices: 0, pipeline: 0, expenses: 0, net: -9000, balance: -2000 },
    ],
  } as never;

  it("flags negative months, alert when the balance runs out", () => {
    const insights = cashflowLeaks(forecast, "CZK");
    expect(insights.map((i) => i.id)).toEqual(["leak:2026-12", "leak:2027-01"]);
    expect(insights[0].severity).toBe("warn");
    expect(insights[1].severity).toBe("alert");
    expect(insights[1].params.amount).toBe(9000);
  });
});

describe("moneyInsights", () => {
  it("sorts alerts before warnings before info", () => {
    const b = budget({
      categories: [cat("food", "Groceries")],
      transactions: [
        tx("h1", "2026-10-10", -1000, "Albert", { categoryId: "food" }),
        tx("n1", "2026-11-05", -6000, "Albert", { categoryId: "food" }),
        tx("u1", "2026-11-10", -300, "???"),
      ],
      subscriptions: [],
    });
    const insights = moneyInsights({ budget: b, expenses: [] }, today);
    expect(insights.map((i) => i.kind)).toEqual(["spike", "uncategorized"]);
    expect(insights[0].severity).toBe("alert");
    expect(insights[1].severity).toBe("info");
  });
});
