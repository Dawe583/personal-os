import { describe, expect, it } from "vitest";
import { incomeByClient, incomeByMonth, invoiceStatus, invoiceYears, invoicesCsv, nextInvoiceNumber, outstanding, overdueInvoices, taxBase } from "./invoices";
import type { Invoice } from "./types";

const at = "2026-01-01T09:00:00.000Z";
const inv = (over: Partial<Invoice>): Invoice => ({ id: "i", number: "2026001", client: "Acme", issued: "2026-03-01", due: "2026-03-15", amount: 1000, currency: "CZK", createdAt: at, updatedAt: at, ...over });

describe("invoices", () => {
  it("tells paid, open and overdue apart", () => {
    expect(invoiceStatus(inv({}), "2026-03-15")).toBe("open");
    expect(invoiceStatus(inv({}), "2026-03-16")).toBe("overdue");
    expect(invoiceStatus(inv({ paidOn: "2026-04-01" }), "2026-05-01")).toBe("paid");
    const list = [inv({ id: "a", due: "2026-03-10" }), inv({ id: "b", due: "2026-02-01" }), inv({ id: "c", due: "2026-02-01", paidOn: "2026-02-02" })];
    expect(overdueInvoices(list, "2026-03-11").map((x) => [x.invoice.id, x.days])).toEqual([["b", 38], ["a", 1]]);
  });

  it("numbers invoices per year", () => {
    expect(nextInvoiceNumber([], 2026)).toBe("2026001");
    expect(nextInvoiceNumber([{ number: "2026007" }, { number: "2025099" }, { number: "X-1" }, { number: "20261000" }], 2026)).toBe("20261001");
    expect(nextInvoiceNumber([{ number: "2025099" }], 2026)).toBe("2026001");
  });

  it("counts income on the day it was paid, by month and client", () => {
    const list = [
      inv({ id: "a", amount: 1000, paidOn: "2026-01-20" }),
      inv({ id: "b", amount: 2500.5, paidOn: "2026-01-31", client: "acme" }),
      inv({ id: "c", amount: 4000, paidOn: "2026-06-02", client: "Beta" }),
      inv({ id: "d", amount: 99, paidOn: "2025-12-31" }),
      inv({ id: "e", amount: 50, currency: "EUR", paidOn: "2026-02-01" }),
      inv({ id: "f", amount: 700 }),
    ];
    const months = incomeByMonth(list, 2026, "CZK");
    expect(months[0]).toBe(3500.5);
    expect(months[5]).toBe(4000);
    expect(months.reduce((a, b) => a + b)).toBe(7500.5);
    expect(incomeByClient(list, 2026, "CZK")).toEqual([{ client: "Beta", total: 4000, count: 1 }, { client: "Acme", total: 3500.5, count: 2 }]);
    expect(outstanding(list)).toEqual({ CZK: 700 });
    expect(taxBase(100000, 60)).toBe(40000);
    expect(invoiceYears(list, 2027)).toEqual([2027, 2026, 2025]);
  });

  it("counts invoices issued or paid in the year, not lines in their descriptions", () => {
    const { csv, count } = invoicesCsv([
      inv({ client: "Novák, s.r.o.", description: 'Web\r\n"redesign"', paidOn: "2026-03-20" }),
      inv({ number: "2025050", issued: "2025-05-01" }),
      inv({ number: "2025051", issued: "2025-12-31", paidOn: "2026-01-01" }),
    ], 2026);
    expect(count).toBe(2);
    expect(csv).toBe('number,client,issued,due,paid,amount,currency,description\n2025051,Acme,2025-12-31,2026-03-15,2026-01-01,1000,CZK,\n2026001,"Novák, s.r.o.",2026-03-01,2026-03-15,2026-03-20,1000,CZK,"Web\r\n""redesign"""\n');
  });

  it.each(["=", "+", "-", "@", "\t", "\r", "\n", "  =", "＝"])("exports text starting with %j as spreadsheet text", (prefix) => {
    const { csv } = invoicesCsv([inv({ number: `${prefix}1`, client: `${prefix}2`, description: `${prefix}3` })], 2026);
    expect(csv).toContain(`\n"'${prefix}1","'${prefix}2",2026-03-01,2026-03-15,,1000,CZK,"'${prefix}3"\n`);
  });
});
