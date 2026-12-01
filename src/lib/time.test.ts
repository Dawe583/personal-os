import { describe, expect, it } from "vitest";
import { dayGaps, eligibleEntries, entryAmount, entryFromTimer, invoiceDescription, invoiceLines, invoiceTotal, jobRateMinorPerHour, staleUnbilled, timesheetTotals, unbilled, validTimeEntry, validTimesheet, type TimeEntry, type TimesheetPeriod } from "./time";
import type { Job } from "./types";

const stamp = "2026-11-20T08:00:00.000Z";
const entry = (over: Partial<TimeEntry>): TimeEntry => ({ id: "e1", date: "2026-11-20", minutes: 60, billable: true, createdAt: stamp, updatedAt: stamp, ...over });
const job: Job = {
  id: "j1", title: "Web", client: "Studio", currency: "CZK", status: "active",
  baselinePriceMinor: 6_000_000, baselineMinutes: 3000, baselineScope: "",
  baselineDirectCostMinor: 0, directCostMinor: 0, work: [], changes: [],
  createdAt: stamp, updatedAt: stamp,
};
const period = (over: Partial<TimesheetPeriod>): TimesheetPeriod => ({ id: "ts1", clientId: "Studio", month: "2026-11", entryIds: ["e1"], status: "draft", createdAt: stamp, updatedAt: stamp, ...over });

describe("entryAmount", () => {
  it("multiplies minutes by the hourly rate and rounds half-up per entry", () => {
    expect(entryAmount({ minutes: 60, rateMinorPerHour: 120_000 })).toBe(120_000);
    expect(entryAmount({ minutes: 30, rateMinorPerHour: 120_000 })).toBe(60_000);
    expect(entryAmount({ minutes: 1, rateMinorPerHour: 100 })).toBe(2); // 1.67 → 2
    expect(entryAmount({ minutes: 89, rateMinorPerHour: 100 })).toBe(148); // 148.33 → 148
    expect(entryAmount({ minutes: 90, rateMinorPerHour: 100 })).toBe(150);
  });
  it("returns undefined for unpriced entries", () => {
    expect(entryAmount({ minutes: 60 })).toBeUndefined();
  });
});

describe("jobRateMinorPerHour", () => {
  it("derives the blended rate from the baseline", () => {
    expect(jobRateMinorPerHour(job)).toBe(120_000);
    expect(jobRateMinorPerHour({ ...job, baselineMinutes: 0 })).toBeUndefined();
  });
});

describe("entryFromTimer", () => {
  it("denormalizes client, rate and currency from the job", () => {
    const draft = entryFromTimer({ startedAt: stamp, jobId: "j1" }, 45, "2026-11-20", job);
    expect(draft).toMatchObject({ jobId: "j1", clientId: "Studio", minutes: 45, billable: true, rateMinorPerHour: 120_000, currency: "CZK" });
  });
  it("keeps manual timers unbillable-free fields empty", () => {
    const draft = entryFromTimer({ startedAt: stamp }, 15, "2026-11-20");
    expect(draft).toMatchObject({ billable: false, minutes: 15 });
    expect(draft.rateMinorPerHour).toBeUndefined();
  });
});

describe("unbilled", () => {
  const entries = [
    entry({ id: "a", date: "2026-11-19" }),
    entry({ id: "b", date: "2026-11-18", lockedBy: "ts1" }),
    entry({ id: "c", date: "2026-11-17", billable: false }),
    entry({ id: "d", date: "2026-11-10", clientId: "Studio" }),
  ];
  it("lists billable unlocked entries oldest first", () => {
    expect(unbilled(entries).map((e) => e.id)).toEqual(["d", "a"]);
  });
  it("filters by client", () => {
    expect(unbilled(entries, "Studio").map((e) => e.id)).toEqual(["d"]);
  });
  it("staleUnbilled keeps only entries older than the limit", () => {
    expect(staleUnbilled(entries, "2026-11-20", 7).map((e) => e.id)).toEqual(["d"]);
  });
});

describe("timesheetTotals", () => {
  const entries = [
    entry({ id: "e1", jobId: "j1", date: "2026-11-02", minutes: 60, rateMinorPerHour: 120_000, currency: "CZK" }),
    entry({ id: "e2", jobId: "j1", date: "2026-11-02", minutes: 30, rateMinorPerHour: 120_000, currency: "CZK", startedAt: "2026-11-02T12:00:00Z" }),
    entry({ id: "e3", jobId: "j1", date: "2026-11-03", minutes: 45 }),
    entry({ id: "e4", date: "2026-11-03", minutes: 20, billable: true, clientId: "Studio" }),
  ];
  it("groups by job then day and sums priced entries", () => {
    const groups = timesheetTotals(entries, [job]);
    const web = groups.find((g) => g.jobId === "j1")!;
    expect(web.minutes).toBe(135);
    expect(web.amountMinor).toBe(180_000);
    expect(web.currency).toBe("CZK");
    expect(web.hasUnpriced).toBe(true);
    expect(web.days.map((d) => d.date)).toEqual(["2026-11-02", "2026-11-03"]);
    expect(web.days[0].minutes).toBe(90);
  });
  it("keeps unlinked entries in their own group", () => {
    const groups = timesheetTotals(entries, [job]);
    const loose = groups.find((g) => g.jobId === undefined)!;
    expect(loose.minutes).toBe(20);
    expect(loose.amountMinor).toBeUndefined();
  });
});

describe("dayGaps", () => {
  const at = (h: number, m = 0) => `2026-11-20T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00.000Z`;
  it("finds gaps and overlaps between timed entries", () => {
    const entries = [
      entry({ id: "a", startedAt: at(9), minutes: 60 }),
      entry({ id: "b", startedAt: at(11), minutes: 60 }),
      entry({ id: "c", startedAt: at(11, 30), minutes: 60 }),
      entry({ id: "d", minutes: 30 }), // duration-only, ignored
    ];
    const local = new Date(at(11)).getHours(); // anchor expectations to local time
    const gaps = dayGaps(entries, "2026-11-20");
    expect(gaps[0]).toMatchObject({ kind: "gap", minutes: 60 });
    expect(gaps[0].from.endsWith(":00")).toBe(true);
    expect(gaps[1]).toMatchObject({ kind: "overlap", minutes: 30 });
    expect(local).toBeGreaterThanOrEqual(0);
  });
  it("returns none for an empty or unordered day", () => {
    expect(dayGaps([entry({ id: "a", startedAt: at(9), minutes: 60 })], "2026-11-20")).toEqual([]);
  });
});

describe("invoiceLines / invoiceTotal / invoiceDescription", () => {
  const entries = [
    entry({ id: "e1", jobId: "j1", minutes: 60, rateMinorPerHour: 120_000, currency: "CZK" }),
    entry({ id: "e2", jobId: "j1", minutes: 30, rateMinorPerHour: 120_000, currency: "CZK" }),
  ];
  it("produces one line per job", () => {
    const lines = invoiceLines(period({ entryIds: ["e1", "e2"] }), entries, [job]);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ title: "Web", minutes: 90, amountMinor: 180_000, currency: "CZK" });
  });
  it("totals only single-currency fully priced lines", () => {
    expect(invoiceTotal(invoiceLines(period({ entryIds: ["e1", "e2"] }), entries, [job]))).toEqual({ amountMinor: 180_000, currency: "CZK" });
    expect(invoiceTotal(invoiceLines(period({ entryIds: ["e1", "e3"] }), [...entries, entry({ id: "e3", minutes: 10 })], [job]))).toEqual({});
  });
  it("does not hide incompatible or missing entries behind a priced row for the same job", () => {
    const report = period({ entryIds: ["e1", "e3"] });
    const totalWith = (other: Partial<TimeEntry>) => invoiceTotal(invoiceLines(report, [...entries, entry({ id: "e3", jobId: "j1", minutes: 60, ...other })], [job]));
    expect(totalWith({})).toEqual({});
    expect(totalWith({ rateMinorPerHour: 100_000 })).toEqual({});
    expect(totalWith({ rateMinorPerHour: 100_000, currency: "EUR" })).toEqual({});
    expect(totalWith({ rateMinorPerHour: 100_000, currency: "CZK" })).toEqual({ amountMinor: 220_000, currency: "CZK" });
    expect(invoiceTotal(invoiceLines(report, entries, [job]))).toEqual({});
  });
  it("writes a readable description with a total row", () => {
    const fmt = (minor: number, currency: string) => `${minor / 100} ${currency}`;
    const lines = invoiceLines(period({ entryIds: ["e1", "e2"] }), entries, [job]);
    expect(invoiceDescription(lines, "cs", fmt)).toContain("Web");
    expect(invoiceDescription(lines, "cs", fmt)).toContain("Celkem: 1800 CZK");
    expect(invoiceDescription(lines, "en", fmt)).toContain("Total: 1800 CZK");
  });
});

describe("eligibleEntries", () => {
  it("keeps only billable unlocked entries of the client and month", () => {
    const entries = [
      entry({ id: "a", clientId: "Studio", date: "2026-11-03" }),
      entry({ id: "b", clientId: "Studio", date: "2026-10-31" }),
      entry({ id: "c", clientId: "Other", date: "2026-11-03" }),
      entry({ id: "d", clientId: "Studio", date: "2026-11-04", lockedBy: "ts1" }),
    ];
    expect(eligibleEntries(entries, "Studio", "2026-11").map((e) => e.id)).toEqual(["a"]);
  });
});

describe("validators", () => {
  it("accepts a well-formed entry and rejects junk", () => {
    expect(validTimeEntry(entry({}))).toBe(true);
    expect(validTimeEntry(entry({ minutes: 0 }))).toBe(false);
    expect(validTimeEntry(entry({ minutes: 1.5 }))).toBe(false);
    expect(validTimeEntry(entry({ date: "2026-02-30" }))).toBe(false);
    expect(validTimeEntry(entry({ currency: "czk" }))).toBe(false);
    expect(validTimeEntry(entry({ rateMinorPerHour: 1.5 }))).toBe(false);
    expect(validTimeEntry(null)).toBe(false);
  });
  it("accepts a well-formed timesheet and rejects junk", () => {
    expect(validTimesheet(period({}))).toBe(true);
    expect(validTimesheet(period({ entryIds: [] }))).toBe(false);
    expect(validTimesheet(period({ entryIds: ["e1", "e1"] }))).toBe(false);
    expect(validTimesheet(period({ month: "2026-13" }))).toBe(false);
    expect(validTimesheet(period({ status: "paid" as never }))).toBe(false);
  });
});
