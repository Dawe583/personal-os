import { describe, expect, it } from "vitest";
import type { Budget, Transaction } from "@/lib/types";
import { detectColumns, importStatement, monthProgress, parseAmount, parseBankDate, payeeKey, shiftMonth, suggestCategory, summarizeMonth } from "./budget";

const tx = (id: string, date: string, amount: number, description: string, categoryId?: string, createdAt = "2026-11-01T10:00:00.000Z"): Transaction => ({ id, date, amount, description, ...(categoryId ? { categoryId } : {}), createdAt });

describe("parseAmount", () => {
  it.each([
    ["-1 234,50", -1234.5],
    ["1\u00a0234,5 Kč", 1234.5],
    ["−99", -99],
    ["-1,234.56", -1234.56],
    ["1.234,56", 1234.56],
    ["1.234", 1234],
    ["12.5", 12.5],
    ["(12.00)", -12],
    ["+300 CZK", 300],
    ["250-", -250],
  ])("reads %s", (raw, value) => expect(parseAmount(raw)).toBe(value));

  it("rejects text without digits", () => {
    expect(parseAmount("")).toBeUndefined();
    expect(parseAmount("CZK")).toBeUndefined();
  });
});

describe("parseBankDate", () => {
  it.each([
    ["21.11.2026", "2026-11-21"],
    ["1. 2. 2026", "2026-02-01"],
    ["2026-11-21", "2026-11-21"],
    ["2026-11-21T08:15:00", "2026-11-21"],
    ["21/11/26", "2026-11-21"],
    ["21.11.2026 14:02", "2026-11-21"],
  ])("reads %s", (raw, day) => expect(parseBankDate(raw)).toBe(day));

  it("rejects days that do not exist", () => {
    expect(parseBankDate("31.2.2026")).toBeUndefined();
    expect(parseBankDate("yesterday")).toBeUndefined();
  });
});

describe("detectColumns", () => {
  it("finds Czech and English headers, preferring a signed amount", () => {
    expect(detectColumns(["Datum zaúčtování", "Částka", "Měna", "Název protiúčtu", "Zpráva pro příjemce"])).toEqual({ date: 0, amount: 1, currency: 2, description: [3, 4] });
    expect(detectColumns(["Date", "Description", "Amount"])).toEqual({ date: 0, amount: 2, description: [1] });
  });

  it("uses money-out and money-in columns when there is no amount", () => {
    expect(detectColumns(["Date", "Details", "Debit", "Credit"])).toEqual({ date: 0, debit: 2, credit: 3, description: [1] });
  });

  it("gives up without a date or an amount", () => {
    expect(detectColumns(["Value date", "Booking date", "Amount", "Payee"])).toEqual({ date: 1, amount: 2, description: [3] });
    expect(detectColumns(["Date", "Value Date", "Amount (Debit)", "Amount (Credit)", "Payee"])).toEqual({ date: 0, debit: 2, credit: 3, description: [4] });
    expect(detectColumns(["Date", "Amount (Debit/Credit)", "Payee"])).toEqual({ date: 0, amount: 1, description: [2] });
    expect(detectColumns(["Account", "Balance"])).toBeUndefined();
    expect(detectColumns(["Date", "Note"])).toBeUndefined();
  });
});

describe("suggestCategory", () => {
  it("uses the latest category given to the same payee", () => {
    expect(payeeKey("KAUFLAND 1234 Praha 5")).toBe("kaufland praha");
    const history = [tx("a", "2026-10-01", -10, "Kaufland 99 Praha", "food"), tx("b", "2026-10-05", -10, "KAUFLAND 12 PRAHA", "home", "2026-11-02T10:00:00.000Z"), tx("c", "2026-10-06", -5, "Lidl")];
    expect(suggestCategory("Kaufland 1234 Praha", history)).toBe("home");
    expect(suggestCategory("Lidl", history)).toBeUndefined();
    expect(suggestCategory("1234", history)).toBeUndefined();
  });
});

describe("importStatement", () => {
  const csv = [
    "Account statement 11/2026",
    "Datum;Částka;Název protiúčtu;Zpráva",
    "01.11.2026;-1 240,00;Albert;Nákup",
    "01.11.2026;-1 240,00;Albert;Nákup",
    "02.11.2026;42 000,00;Zaměstnavatel;Výplata",
    "03.11.2026;;Poplatek;",
    "nonsense;12;x;y",
  ].join("\n");

  it("skips preamble and bad rows, keeps same-day repeats and files payees it knows", () => {
    const known = [tx("k", "2026-10-03", -900, "Albert · Nákup", "food")];
    const result = importStatement(csv, known, "2026-11-21T10:00:00.000Z");
    expect(result).toMatchObject({ recognized: true, duplicates: 0, skipped: 2 });
    expect(result.added).toEqual([
      { date: "2026-11-01", amount: -1240, description: "Albert · Nákup", categoryId: "food", createdAt: "2026-11-21T10:00:00.000Z", fromBankCsv: true },
      { date: "2026-11-01", amount: -1240, description: "Albert · Nákup", categoryId: "food", createdAt: "2026-11-21T10:00:00.000Z", fromBankCsv: true },
      { date: "2026-11-02", amount: 42000, description: "Zaměstnavatel · Výplata", createdAt: "2026-11-21T10:00:00.000Z", fromBankCsv: true },
    ]);
  });

  it("leaves out rows already imported, as many times as they are there", () => {
    const first = importStatement(csv, [], "2026-11-21T10:00:00.000Z").added.map((t, i) => ({ ...t, id: String(i) }));
    const again = importStatement(csv, first.slice(0, 2), "2026-11-22T10:00:00.000Z");
    expect(again).toMatchObject({ duplicates: 2, added: [{ amount: 42000 }] });
  });

  it("reads debit and credit columns and reports a file it cannot read", () => {
    const result = importStatement("Date,Details,Debit,Credit\n2026-11-04,Coffee,3.50,\n2026-11-05,Refund,,10", [], "2026-11-21T10:00:00.000Z");
    expect(result.added.map((t) => t.amount)).toEqual([-3.5, 10]);
    expect(importStatement("a,b\n1,2", [], "x")).toMatchObject({ recognized: false, added: [] });
  });

  it("keeps distinct references and backfills only an unambiguous CSV receipt", () => {
    const at = "2026-11-22T10:00:00.000Z";
    const statement = (...symbols: string[]) => ["Datum;Částka;Měna;Variabilní symbol;Popis", ...symbols.map((ref) => `2026-11-03;42;CZK;${ref};Payer`)].join("\n");
    const manual = tx("m", "2026-11-03", 42, "Payer");
    const first = importStatement(statement("000100"), [manual], at, "CZK");
    expect(first.backfills.size).toBe(0);
    expect(first.added).toMatchObject([{ bankVariableSymbol: "100", fromBankCsv: true }]);
    expect(first.possibleDuplicates.has(first.added[0])).toBe(true);
    const csvReceipt: Transaction = { ...manual, id: "k", fromBankCsv: true };
    const reimport = importStatement(statement("000100"), [manual, csvReceipt], at, "CZK");
    expect(reimport.added).toEqual([]);
    expect(reimport.backfills.get("k")).toEqual({ bankVariableSymbol: "100", bankCurrency: "CZK" });
    const saved = { ...csvReceipt, ...reimport.backfills.get("k") };
    expect(importStatement(statement("100"), [saved], at, "CZK").duplicates).toBe(1);
    expect(importStatement(statement("101"), [saved], at, "CZK").added).toMatchObject([{ bankVariableSymbol: "101" }]);
    const ambiguous = importStatement(statement("100", "101"), [csvReceipt], at, "CZK");
    expect(ambiguous.backfills.size).toBe(0);
    expect(ambiguous.added.map((tx) => tx.bankVariableSymbol)).toEqual(["100", "101"]);
    expect(ambiguous.possibleDuplicates.size).toBe(2);
  });
});

describe("summarizeMonth", () => {
  const budget: Budget = {
    currency: "CZK",
    categories: [{ id: "food", name: "Food", color: "#000", limit: 1000 }, { id: "pay", name: "Salary", color: "#000", income: true }, { id: "fun", name: "Fun", color: "#000" }],
    transactions: [
      tx("1", "2026-11-02", -600, "Albert", "food"),
      tx("2", "2026-11-03", -650.5, "Lidl", "food"),
      tx("3", "2026-11-01", 30000, "Pay", "pay"),
      tx("4", "2026-11-04", -200, "Kiosk"),
      tx("5", "2026-11-05", 100, "Refund", "food"),
      tx("6", "2026-10-30", -999, "Old", "food"),
    ],
    subscriptions: [],
  };

  it("counts a link to a deleted category as uncategorized", () => {
    expect(summarizeMonth({ ...budget, transactions: [tx("7", "2026-11-06", -50, "Gone", "deleted")] }, "2026-11")).toMatchObject({ spent: 50, uncategorized: 50 });
  });

  it("totals the month by category against its limit", () => {
    const s = summarizeMonth(budget, "2026-11");
    expect(s).toMatchObject({ income: 30100, spent: 1450.5, net: 28649.5, limit: 1000, uncategorized: 200 });
    expect(s.transactions.map((t) => t.id)).toEqual(["5", "4", "2", "1", "3"]);
    expect(s.categories.map(({ category, total, share }) => [category.id, total, share])).toEqual([["food", 1150.5, 1.1505], ["pay", 30000, undefined], ["fun", 0, undefined]]);
  });
});

describe("months", () => {
  it("shifts across years and measures how much of a month is gone", () => {
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(monthProgress("2026-11", "2026-11-15")).toBe(0.5);
    expect(monthProgress("2026-10", "2026-11-15")).toBe(1);
    expect(monthProgress("2026-12", "2026-11-15")).toBe(0);
  });
});

describe("importStatement edge cases", () => {
  const at = "2026-11-21T10:00:00.000Z";
  it("finds a semicolon header even when descriptions hold more commas", () => {
    const csv = ["Datum;Částka;Popis", "01.11.2026;-10;a, b, c, d", "02.11.2026;-20;e, f, g, h"].join("\n");
    expect(importStatement(csv, [], at).added.map((t) => t.amount)).toEqual([-10, -20]);
  });

  it("leaves out rows in another currency than the budget", () => {
    const csv = ["Date;Amount;Currency;Payee", "2026-11-01;-100;EUR;Hotel", "2026-11-02;-250;CZK;Bakery", "2026-11-03;-30;;Kiosk"].join("\n");
    const result = importStatement(csv, [], at, "CZK");
    expect(result).toMatchObject({ foreign: 1 });
    expect(result.added.map((t) => t.description)).toEqual(["Bakery", "Kiosk"]);
    expect(importStatement(["Date,Amount,Payee", "2026-11-01,-12 EUR,Hotel"].join("\n"), [], at, "CZK").foreign).toBe(1);
    expect(importStatement(csv, [], at).foreign).toBe(0);
  });

  it("follows a category corrected by hand over newer imports", () => {
    const tx = (id: string, categoryId: string, createdAt: string, categorizedAt?: string) => ({ id, date: "2026-11-01", amount: -1, description: "Kaufland", categoryId, createdAt, ...(categorizedAt ? { categorizedAt } : {}) });
    expect(suggestCategory("KAUFLAND", [tx("a", "fun", "2026-11-01T00:00:00Z", "2026-11-20T00:00:00Z"), tx("b", "food", "2026-11-10T00:00:00Z")])).toBe("fun");
  });
});
