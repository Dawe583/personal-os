import { describe, expect, it } from "vitest";
import recorded from "@/lib/fixtures/fio-statement.json";
import { parseFioStatement } from "@/lib/fio";
import type { Budget, CategoryRule, Transaction } from "@/lib/types";
import { categorize, currentBalance, detectRecurring, envelopeMonth, fioTransactions, matchRule, openingBalance, payeeName, quickAssign, ruleMatches } from "./engine";

const at = "2026-11-24T10:00:00.000Z";
const rule = (id: string, match: string, categoryId: string, direction?: "in" | "out"): CategoryRule => ({ id, match, categoryId, ...(direction ? { direction } : {}), createdAt: at });
const tx = (id: string, date: string, amount: number, description: string, extra: Partial<Transaction> = {}): Transaction => ({ id, date, amount, description, createdAt: at, ...extra });
const statement = parseFioStatement(recorded)!;
const withIds = (items: Omit<Transaction, "id">[]) => items.map((t, i) => ({ ...t, id: `t${i}` }));

describe("rules", () => {
  const rules = [rule("r1", "albert", "food"), rule("r2", "Nájem", "home", "out"), rule("r3", "studio nord", "salary", "in")];

  it("matches text ignoring case and accents, first rule wins, direction respected", () => {
    expect(matchRule(rules, { description: "Nákup: ALBERT 0412", amount: -10 })).toBe("food");
    expect(matchRule(rules, { description: "Bytové družstvo · najem", amount: -12000 })).toBe("home");
    expect(matchRule(rules, { description: "najem refund", amount: 500 })).toBeUndefined();
    expect(matchRule([rule("x", "  ", "y"), ...rules], { description: "anything", amount: -1 })).toBeUndefined();
    expect(matchRule([rule("a", "alb", "first"), ...rules], { description: "albert", amount: -1 })).toBe("first");
  });

  it("falls back to payee history and files only uncategorized transactions", () => {
    const history = [tx("h", "2026-10-01", -50, "Kino Svetozor", { categoryId: "fun" })];
    expect(categorize({ description: "KINO SVETOZOR", amount: -50 }, rules, history)).toBe("fun");
    const list = [tx("a", "2026-11-01", -5, "Albert"), tx("b", "2026-11-01", -5, "Albert", { categoryId: "other" }), tx("c", "2026-11-01", -5, "Lidl")];
    expect([...ruleMatches(list, rules)]).toEqual([["a", "food"]]);
  });
});

describe("fioTransactions", () => {
  it("imports each bank movement once, on the account, filed by rules", () => {
    const first = fioTransactions(statement, "acc", [], [rule("r", "albert", "food")], at);
    expect(first).toHaveLength(12);
    expect(first.filter((t) => t.categoryId === "food")).toHaveLength(3);
    expect(first.every((t) => t.accountId === "acc" && t.bankRef?.startsWith("fio:"))).toBe(true);
    expect(fioTransactions(statement, "acc", withIds(first), [], at)).toEqual([]);
  });
});

describe("balances", () => {
  it("derives the opening balance and adds later manual entries", () => {
    const list = withIds(fioTransactions(statement, "acc", [], [], at));
    const account = { id: "acc", balance: statement.account.balance, balanceOn: statement.account.balanceOn };
    expect(openingBalance(account, list)).toBe(30000);
    expect(currentBalance(account, [...list, tx("late", "2026-11-25", -100, "cash", { accountId: "acc" }), tx("other", "2026-11-25", -1, "x")])).toBe(112262.5);
  });
});

describe("detectRecurring", () => {
  const list = withIds(fioTransactions(statement, "acc", [], [], at));
  const budget = { transactions: list, subscriptions: [], dismissedRecurring: [] };

  it("finds steady monthly payments and skips groceries with changing amounts", () => {
    const found = detectRecurring(budget, "2026-11-24");
    expect(found.map((s) => [s.name, s.amount, s.cycle, s.next, s.count])).toEqual([
      ["Bytové družstvo Vinohrady", 12000, "monthly", "2026-12-15", 3],
      ["Spotify", 249, "monthly", "2026-12-05", 3],
    ]);
  });

  it("leaves out existing subscriptions, dismissed payees and stopped payments", () => {
    const sub = { id: "s", name: "Spotify", amount: 249, currency: "CZK", cycle: "monthly" as const, next: "2026-12-05", createdAt: at };
    expect(detectRecurring({ ...budget, subscriptions: [sub] }, "2026-11-24").map((s) => s.name)).toEqual(["Bytové družstvo Vinohrady"]);
    expect(detectRecurring({ ...budget, dismissedRecurring: ["bytove druzstvo vinohrady"] }, "2026-11-24").map((s) => s.name)).toEqual(["Spotify"]);
    expect(detectRecurring(budget, "2027-03-01")).toEqual([]);
  });

  it("names merchants plainly", () => {
    expect(payeeName("Nákup: SPOTIFY P1234, Stockholm")).toBe("Spotify");
    expect(payeeName("Netflix.com · card")).toBe("Netflix.com");
  });
});

describe("envelopeMonth", () => {
  const base: Budget = {
    currency: "CZK",
    categories: [{ id: "food", name: "Food", color: "#f00", limit: 3000 }, { id: "fun", name: "Fun", color: "#0f0" }, { id: "pay", name: "Salary", color: "#00f", income: true }],
    transactions: [
      tx("1", "2026-10-01", 40000, "salary", { categoryId: "pay" }),
      tx("2", "2026-10-10", -2000, "Albert", { categoryId: "food" }),
      tx("3", "2026-10-12", -700, "Kino", { categoryId: "fun" }),
      tx("4", "2026-11-03", -1500, "Albert", { categoryId: "food" }),
      tx("5", "2026-11-04", -300, "unknown"),
    ],
    subscriptions: [],
    allocations: [
      { month: "2026-10", categoryId: "food", amount: 3000 },
      { month: "2026-10", categoryId: "fun", amount: 500 },
      { month: "2026-11", categoryId: "food", amount: 1000 },
    ],
  };

  it("rolls leftovers forward and takes overspending out of next month's Ready to assign", () => {
    const oct = envelopeMonth(base, "2026-10");
    expect(oct.ready).toBe(36500);
    expect(oct.envelopes.map((e) => [e.category.id, e.carried, e.assigned, e.spent, e.available])).toEqual([["food", 0, 3000, 2000, 1000], ["fun", 0, 500, 700, -200]]);
    const nov = envelopeMonth(base, "2026-11");
    // 36 500 − 200 overspent − 1 000 assigned − 300 uncategorized
    expect(nov.ready).toBe(35000);
    expect(nov.envelopes.map((e) => [e.category.id, e.carried, e.available])).toEqual([["food", 1000, 500], ["fun", 0, 0]]);
    expect(envelopeMonth(base, "2026-12").envelopes[0]).toMatchObject({ carried: 500, available: 500 });
  });

  it("counts real opening balances as money to assign", () => {
    const withAccount = { ...base, accounts: [{ id: "a", name: "Fio", provider: "fio" as const, currency: "CZK", balance: 10000, balanceOn: "2026-11-24", createdAt: at }] };
    expect(envelopeMonth(withAccount, "2026-10").ready).toBe(46500);
  });

  it("quick-assigns up to the target or last month's amount", () => {
    expect(quickAssign(base, "2026-11")).toEqual([{ categoryId: "food", amount: 2000 }, { categoryId: "fun", amount: 500 }]);
  });
});

describe("backup and net worth with accounts", () => {
  it("keeps accounts, rules and envelopes in a backup and never a token", async () => {
    const { createBackup, parseBackup } = await import("@/lib/backup");
    const { emptyData } = await import("@/lib/seed");
    const data = emptyData();
    data.budget = {
      ...data.budget,
      categories: [{ id: "food", name: "Food", color: "#f00" }],
      transactions: [tx("t", "2026-11-01", -10, "Albert", { accountId: "a", bankRef: "fio:1", categoryId: "food" }), tx("u", "2026-11-01", -5, "x", { accountId: "gone" })],
      accounts: [{ id: "a", name: "Fio", provider: "fio", currency: "CZK", balance: 100, balanceOn: "2026-11-24", createdAt: at, token: "secret" } as never],
      rules: [rule("r", "albert", "food"), rule("orphan", "x", "missing")],
      allocations: [{ month: "2026-11", categoryId: "food", amount: 500 }],
      dismissedRecurring: ["spotify"],
    };
    const json = JSON.stringify(createBackup(data, new Date(at)));
    const back = parseBackup(json).data.budget;
    expect(back.accounts).toEqual([{ id: "a", name: "Fio", provider: "fio", currency: "CZK", balance: 100, balanceOn: "2026-11-24", createdAt: at }]);
    expect(back.rules?.map((r) => r.id)).toEqual(["r"]);
    expect(back.allocations).toEqual([{ month: "2026-11", categoryId: "food", amount: 500 }]);
    expect(back.dismissedRecurring).toEqual(["spotify"]);
    expect(back.transactions.map((t) => t.accountId)).toEqual(["a", undefined]);
    expect(JSON.stringify(back)).not.toContain("secret");
  });

  it("uses the real account balance for cash in net worth", async () => {
    const { netWorthSeries } = await import("@/features/finance/netWorth");
    const series = netWorthSeries({
      days: ["2026-10-31", "2026-11-24"],
      holdings: () => 0,
      budget: { currency: "CZK", transactions: [tx("a", "2026-11-10", -1000, "rent", { accountId: "acc" }), tx("m", "2026-11-01", 50, "cash")], accounts: [{ id: "acc", currency: "CZK", balance: 9000, balanceOn: "2026-11-24" }] },
      invoices: [], assets: [], fxOn: () => undefined,
    });
    expect(series.points.map((p) => p.cash)).toEqual([10000, 9050]);
  });
});
