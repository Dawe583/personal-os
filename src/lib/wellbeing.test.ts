import { describe, expect, it } from "vitest";
import { effectiveRate, rateReviews, runway, sinceDayOff, workedDays } from "./wellbeing";
import type { TimeEntry } from "./time";
import type { Invoice, Job } from "./types";

const today = "2026-06-15";
const at = "2025-01-10T09:00:00.000Z";
const entry = (date: string, patch: Partial<TimeEntry> = {}): TimeEntry => ({ id: date, date, minutes: 120, billable: true, clientId: "Studio", rateMinorPerHour: 100_000, currency: "CZK", createdAt: at, updatedAt: at, ...patch });
const job = (patch: Partial<Job> = {}): Job => ({ id: "j", title: "Web", client: "studio ", currency: "CZK", status: "active", baselinePriceMinor: 600_000, baselineMinutes: 360, baselineScope: "", baselineDirectCostMinor: 0, directCostMinor: 0, work: [], changes: [], createdAt: at, updatedAt: at, ...patch });
const invoice = (amount: number, currency = "CZK"): Invoice => ({ id: String(amount), number: "1", client: "Studio", issued: today, due: today, amount, currency, createdAt: at, updatedAt: at });

describe("runway", () => {
  it("covers the whole balance, reserve included, in months of baseline costs", () => {
    expect(runway({ currency: "CZK", balanceMinor: 30_000_00, reserveMinor: 12_000_00 }, 6_000_00)).toMatchObject({ months: 5, reserveMonths: 2 });
    expect(runway({ currency: "CZK", balanceMinor: -5, reserveMinor: 10 }, 5)).toMatchObject({ months: 0, reserveMonths: 0 });
    expect(runway({ currency: "CZK", balanceMinor: 100, reserveMinor: 0 }, 0)).toBeUndefined();
  });
});

describe("sinceDayOff", () => {
  const streak = (n: number) => Array.from({ length: n }, (_, i) => entry(`2026-06-${String(14 - i).padStart(2, "0")}`));
  it("counts days back to the last day without time or focus", () => {
    expect(sinceDayOff(workedDays(streak(5), {}), today)).toEqual({ days: 6, lastOff: "2026-06-09" });
    expect(sinceDayOff(workedDays(streak(3), { "2026-06-11": { sessions: 1, minutes: 25 } }), today)).toEqual({ days: 5, lastOff: "2026-06-10" });
    expect(sinceDayOff(workedDays([entry(today)], {}), today)).toEqual({ days: 1, lastOff: "2026-06-14" });
  });
  it("stays quiet without recent work and ignores empty entries", () => {
    expect(sinceDayOff(workedDays([entry("2026-04-01")], {}), today)).toBeUndefined();
    expect(sinceDayOff(workedDays([entry("2026-06-14", { minutes: 0 })], { "2026-06-13": { sessions: 0, minutes: 0 } }), today)).toBeUndefined();
  });
});

describe("rateReviews", () => {
  it("flags current clients whose rate has not moved for a year", () => {
    const rows = rateReviews([job()], [entry("2025-03-01"), entry("2026-06-01")], today);
    expect(rows).toEqual([{ client: "Studio", currency: "CZK", rateMinor: 100_000, since: "2025-01-10", days: 521 }]);
  });
  it("restarts the clock on a rate change and skips past clients", () => {
    expect(rateReviews([job()], [entry("2025-12-01", { rateMinorPerHour: 120_000 }), entry("2026-06-01", { rateMinorPerHour: 120_000 })], today)).toEqual([]);
    expect(rateReviews([job()], [entry("2025-02-01")], today)).toEqual([]);
    expect(rateReviews([job()], [entry("2025-03-01"), entry("2026-06-01", { billable: false, rateMinorPerHour: 1 }), entry("2026-06-02")], today)).toHaveLength(1);
  });
});

describe("effectiveRate", () => {
  it("divides invoiced and unbilled value by every tracked hour", () => {
    const sheet = (id: string, status: "draft" | "invoiced") => ({ id, clientId: "Studio", month: "2026-06", entryIds: [], status, createdAt: at, updatedAt: at });
    const hub = { invoices: [invoice(3000), invoice(99, "EUR")], timesheets: [sheet("inv", "invoiced"), sheet("draft", "draft")], timeEntries: [entry(today, { lockedBy: "inv" }), entry(today, { lockedBy: "draft" }), entry(today, { billable: false })] };
    expect(effectiveRate(hub, "CZK")).toEqual({ currency: "CZK", rateMinor: 83_333, listMinor: 100_000, earnedMinor: 500_000, minutes: 360 });
    expect(effectiveRate({ ...hub, timeEntries: [entry(today, { rateMinorPerHour: 0 })] }, "CZK")?.listMinor).toBeUndefined();
  });
  it("needs an hour of time and some income", () => {
    expect(effectiveRate({ invoices: [invoice(100)], timesheets: [], timeEntries: [entry(today, { minutes: 30 })] }, "CZK")).toBeUndefined();
    expect(effectiveRate({ invoices: [], timesheets: [], timeEntries: [entry(today, { billable: false })] }, "CZK")).toBeUndefined();
    expect(effectiveRate({ invoices: [invoice(100)], timesheets: [], timeEntries: [entry(today)] }, undefined)).toBeUndefined();
  });
});
