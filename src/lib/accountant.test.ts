import { describe, expect, it } from "vitest";
import { strFromU8, unzipSync } from "fflate";
import { accountantPacket, accountantZip, periodLabel, periodRange } from "./accountant";
import { lockOn, validPaperwork, type PeriodLock } from "./paperwork";
import type { Expense } from "./expenses";
import type { Invoice, Transaction } from "./types";

const at = "2026-01-01T00:00:00.000Z";
const invoice = (id: string, issued: string, currency = "CZK"): Invoice => ({ id, number: `2026-${id}`, client: "Acme <s.r.o.>", issued, due: issued, amount: 1000, currency, createdAt: at, updatedAt: at });
const expense = (id: string, date: string, receipt = false): Expense => ({ id, date, vendor: "Alza", totalMinor: 12100, vatMinor: 2100, currency: "CZK", category: "other", paidBy: "business", deductible: true, ...(receipt ? { receipt: { blobKey: `b-${id}`, mime: "image/png", name: "r.png" } } : {}), createdAt: at, updatedAt: at });
const tx = (id: string, date: string, amount: number): Transaction => ({ id, date, amount, description: "=SUM(A1)", createdAt: at });

const input = {
  invoices: [invoice("1", "2026-02-10"), invoice("2", "2026-05-01"), invoice("3", "2026-03-31", "EUR")],
  expenses: [expense("e1", "2026-01-05", true), expense("e2", "2026-07-01"), expense("e3", "2025-12-31")],
  transactions: [tx("t1", "2026-03-01", -121), tx("t2", "2026-04-01", 5000)],
  categories: [], accounts: [], currency: "CZK", supplier: { name: "Me", profile: { businessId: "12345678", addresses: [] } },
};

describe("accountant packet", () => {
  it("covers exactly the quarter or the year", () => {
    expect(periodRange({ year: 2024, quarter: 1 })).toEqual({ from: "2024-01-01", to: "2024-03-31" });
    expect(periodRange({ year: 2026, quarter: 4 })).toEqual({ from: "2026-10-01", to: "2026-12-31" });
    expect(periodRange({ year: 2026 })).toEqual({ from: "2026-01-01", to: "2026-12-31" });
    expect(periodLabel({ year: 2026, quarter: 2 })).toBe("Q2 2026");

    const q1 = accountantPacket({ ...input, period: { year: 2026, quarter: 1 } });
    expect(q1.invoices.map((i) => i.id)).toEqual(["1", "3"]);
    expect(q1.expenses.map((e) => e.id)).toEqual(["e1"]);
    expect(q1.transactions.map((t) => t.id)).toEqual(["t1"]);
    expect(q1.receipts).toEqual([{ blobKey: "b-e1", name: "e1-r.png" }]);
    expect(q1.skippedIsdoc).toBe(1);
    expect(Object.keys(q1.files).sort()).toEqual(["csv/bank-transactions-2026-Q1.csv", "csv/expenses-2026-Q1.csv", "csv/invoices-2026-Q1.csv", "isdoc/2026-1.isdoc", "pohoda-2026-Q1.xml"]);

    const year = accountantPacket({ ...input, period: { year: 2026 } });
    expect(year.expenses.map((e) => e.id)).toEqual(["e1", "e2"]);
    expect(year.files["csv/expenses-2026.csv"].trim().split("\r\n")).toHaveLength(3);
  });

  it("writes escaped Pohoda XML, formula-safe CSV and a complete ZIP", async () => {
    const packet = accountantPacket({ ...input, period: { year: 2026, quarter: 1 } });
    const pohoda = packet.files["pohoda-2026-Q1.xml"];
    expect(pohoda).toContain('ico="12345678"');
    expect(pohoda).toContain("<inv:invoiceType>issuedInvoice</inv:invoiceType>");
    expect(pohoda).toContain("<inv:invoiceType>receivedInvoice</inv:invoiceType>");
    expect(pohoda).toContain("<typ:priceHigh>100.00</typ:priceHigh><typ:priceHighVAT>21.00</typ:priceHighVAT>");
    expect(pohoda).toContain("<typ:ids>EUR</typ:ids>");
    expect(pohoda).toContain("<bnk:bankType>expense</bnk:bankType>");
    expect(pohoda).toContain("Acme &#60;s.r.o.&#62;");
    expect(pohoda).not.toContain("<s.r.o.>");
    expect(packet.files["csv/bank-transactions-2026-Q1.csv"]).toContain("'=SUM(A1)");

    const zip = unzipSync(await accountantZip(packet, async (key) => (key === "b-e1" ? new Blob(["png"]) : undefined)));
    expect(strFromU8(zip["receipts/e1-r.png"])).toBe("png");
    expect(strFromU8(zip["isdoc/2026-1.isdoc"])).toContain("<ID>2026-1</ID>");
  });

  it("uses exactly the selected month for every export format, including receipts", async () => {
    const period = { year: 2024, month: 2 };
    expect(periodRange(period)).toEqual({ from: "2024-02-01", to: "2024-02-29" });
    const packet = accountantPacket({
      ...input, period,
      invoices: [invoice("jan", "2024-01-31"), invoice("feb", "2024-02-29"), invoice("mar", "2024-03-01")],
      expenses: [expense("jan", "2024-01-31", true), expense("feb", "2024-02-01", true), expense("mar", "2024-03-01")],
      transactions: [tx("jan", "2024-01-31", 1), tx("feb", "2024-02-29", 1), tx("mar", "2024-03-01", 1)],
    });
    expect(packet.invoices.map((entry) => entry.id)).toEqual(["feb"]);
    expect(packet.expenses.map((entry) => entry.id)).toEqual(["feb"]);
    expect(packet.transactions.map((entry) => entry.id)).toEqual(["feb"]);
    const zip = unzipSync(await accountantZip(packet, async () => new Blob(["receipt"])));
    expect(Object.keys(zip).sort()).toEqual(["csv/bank-transactions-2024-02.csv", "csv/expenses-2024-02.csv", "csv/invoices-2024-02.csv", "isdoc/2026-feb.isdoc", "pohoda-2024-02.xml", "receipts/feb-r.png"]);
    expect(strFromU8(zip["csv/expenses-2024-02.csv"])).not.toMatch(/2024-0[13]/);
  });

  it("finds the lock that covers a day", () => {
    const lock: PeriodLock = { kind: "lock", id: "lock-2026-Q1", from: "2026-01-01", to: "2026-03-31", label: "Q1 2026", lockedAt: at, updatedAt: at };
    expect(validPaperwork(lock)).toBe(true);
    expect(validPaperwork({ ...lock, from: "2026-04-01" })).toBe(false);
    expect(lockOn([lock], "2026-03-31")?.id).toBe("lock-2026-Q1");
    expect(lockOn([lock], "2026-04-01")).toBeUndefined();
    expect(lockOn([lock], undefined)).toBeUndefined();
  });
});

describe("bank account currency", () => {
  it("labels synced movements with their account's currency", () => {
    const eur = { id: "a1", name: "EUR účet", provider: "fio" as const, currency: "EUR", balance: 0, balanceOn: "2026-01-01", createdAt: at };
    const packet = accountantPacket({ ...input, accounts: [eur], transactions: [{ ...tx("t3", "2026-02-01", 40), accountId: "a1" }, tx("t4", "2026-02-02", -5)], period: { year: 2026, quarter: 1 } });
    const csv = packet.files["csv/bank-transactions-2026-Q1.csv"];
    expect(csv).toMatch(/2026-02-01,40.00,EUR,.*EUR účet/);
    expect(csv).toMatch(/2026-02-02,.-5.00,CZK/);
    expect(packet.files["pohoda-2026-Q1.xml"]).toContain("<typ:ids>EUR</typ:ids>");
  });
});
