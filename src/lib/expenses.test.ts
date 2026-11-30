import { describe, expect, it } from "vitest";
import { deductibleTotal, expenseMonths, expenseTotals, quarterOf, quarterPacket, reimbursable, uncategorized, validExpense, type Expense } from "./expenses";

const stamp = "2026-11-20T08:00:00.000Z";
const entry = (over: Partial<Expense>): Expense => ({
  id: "e1", date: "2026-11-20", totalMinor: 100_00, currency: "CZK",
  category: "material", paidBy: "card", deductible: false,
  createdAt: stamp, updatedAt: stamp, ...over,
});

describe("validExpense", () => {
  it("accepts a minimal expense", () => {
    expect(validExpense(entry({}))).toBe(true);
  });
  it("rejects unknown category, bad currency and non-positive total", () => {
    expect(validExpense(entry({ category: "fun" as never }))).toBe(false);
    expect(validExpense(entry({ currency: "czk" }))).toBe(false);
    expect(validExpense(entry({ totalMinor: 0 }))).toBe(false);
    expect(validExpense(entry({ date: "2026-13-01" }))).toBe(false);
    expect(validExpense(entry({ vatMinor: -1 }))).toBe(false);
  });
  it("accepts a receipt with blobKey/mime/name", () => {
    expect(validExpense(entry({ receipt: { blobKey: "b1", mime: "image/webp", name: "u.webp" } }))).toBe(true);
    expect(validExpense(entry({ receipt: { blobKey: "", mime: "image/webp", name: "u.webp" } }))).toBe(false);
  });
});

describe("expenseTotals", () => {
  const items = [
    entry({ id: "a", totalMinor: 100_00, vatMinor: 21_00, date: "2026-11-03" }),
    entry({ id: "b", totalMinor: 50_00, currency: "EUR", date: "2026-11-05" }),
    entry({ id: "c", totalMinor: 70_00, date: "2026-10-01" }),
  ];
  it("sums per currency in first-seen order", () => {
    const totals = expenseTotals(items);
    expect(totals.map((r) => [r.currency, r.totalMinor])).toEqual([["CZK", 170_00], ["EUR", 50_00]]);
  });
  it("filters by month and category", () => {
    expect(expenseTotals(items, { month: "2026-11" }).map((r) => [r.currency, r.totalMinor])).toEqual([["CZK", 100_00], ["EUR", 50_00]]);
    expect(expenseTotals(items, { category: "travel" })).toEqual([]);
  });
  it("keeps VAT undefined while any expense lacks it", () => {
    const priced = expenseTotals([items[0], entry({ id: "d", totalMinor: 10_00, vatMinor: 2_10 })]);
    expect(priced[0].vatMinor).toBe(23_10);
    const mixed = expenseTotals([items[0], entry({ id: "d", totalMinor: 10_00 })]);
    expect(mixed[0].vatMinor).toBeUndefined();
  });
});

describe("quarterPacket", () => {
  const items = [
    entry({ id: "a", date: "2026-11-05", vendor: "B", receipt: { blobKey: "k1", mime: "image/webp", name: "b.webp" } }),
    entry({ id: "b", date: "2026-10-01", vendor: "A" }),
    entry({ id: "c", date: "2026-09-30", vendor: "Q3" }),
  ];
  it("orders rows by date and lists receipt keys", () => {
    const packet = quarterPacket(items, { year: 2026, quarter: 4 });
    expect(packet.count).toBe(2);
    expect(packet.rows[0][0]).toBe("date");
    expect(packet.rows[1][0]).toBe("2026-10-01");
    expect(packet.rows[2][0]).toBe("2026-11-05");
    expect(packet.rows[2][3]).toBe("100,00");
    expect(packet.receipts).toEqual([{ blobKey: "k1", name: "a-b.webp" }]);
  });
  it("computes quarters and shifts across year ends", () => {
    expect(quarterOf("2026-01-15")).toEqual({ year: 2026, quarter: 1 });
    expect(quarterOf("2026-12-31")).toEqual({ year: 2026, quarter: 4 });
    expect(quarterOf("2026-01-15", -1)).toEqual({ year: 2025, quarter: 4 });
    expect(quarterOf("2026-12-31", 1)).toEqual({ year: 2027, quarter: 1 });
  });
});

describe("deductibleTotal and reimbursable", () => {
  const items = [
    entry({ id: "a", deductible: true, paidBy: "personal", date: "2026-01-10", totalMinor: 30_00 }),
    entry({ id: "b", deductible: true, paidBy: "card", date: "2026-03-02", totalMinor: 40_00 }),
    entry({ id: "c", deductible: false, paidBy: "personal", date: "2026-02-02", totalMinor: 50_00 }),
    entry({ id: "d", deductible: true, paidBy: "personal", date: "2025-12-20", totalMinor: 60_00 }),
  ];
  it("sums deductible expenses of the tax year per currency", () => {
    expect(deductibleTotal(items, 2026)).toEqual([{ currency: "CZK", totalMinor: 70_00, vatMinor: undefined, count: 2 }]);
  });
  it("lists personally paid deductible expenses oldest first", () => {
    expect(reimbursable(items).map((e) => e.id)).toEqual(["d", "a"]);
  });
  it("flags receipts still on the default category", () => {
    expect(uncategorized([entry({ id: "x", receipt: { blobKey: "k", mime: "m", name: "n" }, category: "other" }), entry({ id: "y", receipt: { blobKey: "k2", mime: "m", name: "n2" }, category: "travel" })]).map((e) => e.id)).toEqual(["x"]);
  });
});

describe("expenseMonths", () => {
  it("returns months newest first", () => {
    expect(expenseMonths([entry({ date: "2026-03-01" }), entry({ id: "b", date: "2026-01-02" }), entry({ id: "c", date: "2026-03-05" })])).toEqual(["2026-03", "2026-01"]);
  });
});
