import { describe, expect, it } from "vitest";
import { closeInvoices, closeMonths, closeTime, validCloseMonth } from "./monthly-close";
import type { TimeEntry, TimesheetPeriod } from "./time";
import type { Invoice } from "./types";

const stamp = "2026-11-19T09:00:00Z";
const entry = (id: string, patch: Partial<TimeEntry> = {}): TimeEntry => ({
  id, clientId: "Studio", date: "2026-11-19", minutes: 60, billable: true,
  rateMinorPerHour: 120_000, currency: "CZK", createdAt: stamp, updatedAt: stamp, ...patch,
});
const invoice = (id: string, issued: string, paidOn?: string): Invoice => ({
  id, number: id, client: "Studio", issued, due: issued, amount: 1200, currency: "CZK", paidOn, createdAt: stamp, updatedAt: stamp,
});

describe("monthly close", () => {
  it("groups only unreported billable time in the month and never combines currencies", () => {
    const summary = closeTime([
      entry("czk"), entry("eur", { currency: "EUR" }), entry("unpriced", { rateMinorPerHour: undefined }),
      entry("no-client", { clientId: undefined }), entry("locked", { lockedBy: "report" }),
      entry("internal", { billable: false }), entry("other-month", { date: "2026-12-01" }),
    ], "2026-11");
    expect(summary.minutes).toBe(240);
    expect(summary.blockedMinutes).toBe(120);
    expect([...summary.groups.values()].map(({ currency, entryIds, amountMinor }) => [currency, entryIds, amountMinor]))
      .toEqual([["CZK", ["czk"], 120_000], ["EUR", ["eur"], 120_000]]);
  });

  it("shows invoices issued, paid, or linked to work in the month once each", () => {
    const report: TimesheetPeriod = { id: "report", clientId: "Studio", month: "2026-11", entryIds: ["czk"], status: "invoiced", invoiceId: "linked", createdAt: stamp, updatedAt: stamp };
    const invoices = [
      invoice("linked", "2026-12-01"), invoice("issued", "2026-11-30", "2026-11-30"),
      invoice("paid", "2026-10-31", "2026-11-01"), invoice("other", "2026-12-01"),
    ];
    expect(closeInvoices(invoices, [report], "2026-11").map((i) => i.id)).toEqual(["linked", "issued", "paid"]);
  });

  it("keeps zero-total groups unlocked without excluding zero-rated lines from a positive group", () => {
    const summary = closeTime([
      entry("paid"), entry("included-zero", { rateMinorPerHour: 0 }),
      entry("free", { currency: "EUR", rateMinorPerHour: 0 }),
      entry("rounded-zero", { currency: "EUR", minutes: 1, rateMinorPerHour: 1 }),
    ], "2026-11");
    expect(summary.minutes).toBe(181);
    expect(summary.blockedMinutes).toBe(61);
    expect([...summary.groups.values()].map(({ entryIds, amountMinor }) => [entryIds, amountMinor]))
      .toEqual([[["paid", "included-zero"], 120_000]]);
  });

  it("offers recent months, historical months with data and deep-linked empty months", () => {
    expect(validCloseMonth("2026-13")).toBe(false);
    expect(validCloseMonth("0000-01")).toBe(false);
    expect(closeMonths("2026-01-01", ["2020-02-29", "malformed"], "2024-07")).toEqual([
      "2026-01", "2025-12", "2025-11", "2025-10", "2025-09", "2025-08", "2025-07", "2025-06",
      "2025-05", "2025-04", "2025-03", "2025-02", "2024-07", "2020-02",
    ]);
  });
});
