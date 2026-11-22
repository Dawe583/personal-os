import { describe, expect, it } from "vitest";
import { jobBudget, jobClientSummary, jobWorkCsv, previewJobWork, validJob } from "./jobs";
import { seedData } from "./seed";
import { createBackup, parseBackup, summarizeBackup } from "./backup";

const job = () => seedData("en").jobs[0];

describe("job budget", () => {
  it("uses only booked labor after completion and restores the estimate on reopen", () => {
    const j = job();
    const before = jobBudget(j);
    const completed = jobBudget({ ...j, status: "completed" });
    expect(completed.forecastMinutes).toBe(before.actualMinutes);
    expect(completed.forecastCostMinor).toBe(j.work.reduce((sum, w) => sum + Math.round(w.minutes * w.costRateMinor! / 60), 0) + j.directCostMinor);
    expect(jobBudget({ ...j, status: "active" })).toEqual(before);
    expect(jobBudget({ ...j, status: "completed", work: [{ id: "missing-rate", date: "2026-11-02", minutes: 60, note: "Unknown" }] }).forecastCostMinor).toBeUndefined();
  });
  it("forecasts the research example without counting unapproved work as revenue", () => {
    const j = job();
    expect(validJob(j)).toBe(true);
    expect(jobBudget(j)).toMatchObject({ priceMinor: 6000000, plannedMinutes: 3000, actualMinutes: 2520, forecastMinutes: 3720, forecastCostMinor: 4400000, marginMinor: 1600000, overMinutes: 720, pending: 1, atRisk: true });
    expect(jobBudget(j).marginPercent).toBeCloseTo(26.6667);
    const approved = { ...j, changes: j.changes.map((c) => ({ ...c, status: "approved" as const, decisionNote: "Email from client", decidedAt: j.updatedAt })) };
    expect(jobBudget(approved)).toMatchObject({ priceMinor: 6800000, plannedMinutes: 3480, overMinutes: 240, pending: 0 });
    const rejected = { ...j, changes: j.changes.map((c) => ({ ...c, status: "rejected" as const, decisionNote: "Not this time", decidedAt: j.updatedAt })) };
    expect(jobBudget(rejected).priceMinor).toBe(6000000);
    expect(jobBudget(approved).due).not.toBe(j.baselineDue);
    expect(j.baselinePriceMinor).toBe(6000000);
  });
  it("keeps historic rates and treats missing estimates or rates as unknown", () => {
    const j = job();
    expect(jobBudget({ ...j, costRateMinor: 100000 }).forecastCostMinor).toBe(5100000);
    expect(jobBudget({ ...j, remainingMinutes: undefined }).forecastCostMinor).toBeUndefined();
    expect(jobBudget({ ...j, baselineMinutes: 60, remainingMinutes: undefined }).atRisk).toBe(true);
    expect(jobBudget({ ...j, costRateMinor: undefined }).marginMinor).toBeUndefined();
    expect(jobBudget({ ...j, work: [{ ...j.work[0], costRateMinor: undefined }] }).marginMinor).toBeUndefined();
    expect(jobBudget({ ...j, costRateMinor: 0, work: [], remainingMinutes: 0, baselinePriceMinor: 0 }).marginPercent).toBeUndefined();
  });
  it("never exports private notes, costs, rates or proposed requests to a client", () => {
    const j = job();
    j.work[0].note = "PRIVATE salary discussion";
    const summary = jobClientSummary(j, "en");
    expect(summary).toContain(j.baselineScope);
    for (const forbidden of ["PRIVATE", "650", "3,700", j.changes[0].title]) expect(summary).not.toContain(forbidden);
    expect(summary).toContain("not an invoice");
    expect(jobWorkCsv(j)).toContain("cost_rate");
  });
});

describe("job work import", () => {
  it("keeps literal apostrophe-prefixed notes distinct and round-trips both safely", () => {
    const mapping = { date: 0, minutes: 1, note: 2 };
    const preview = previewJobWork("date,minutes,note\n2026-11-02,60,-Design\n2026-11-02,60,'-Design", mapping, []);
    expect(preview.entries.map((w) => w.note)).toEqual(["-Design", "'-Design"]);
    const j = job();
    j.work = preview.entries.map((w, i) => ({ ...w, id: String(i) }));
    expect(previewJobWork(jobWorkCsv(j), mapping, []).entries.map((w) => w.note)).toEqual(["-Design", "'-Design"]);
    expect(previewJobWork(jobWorkCsv(j), mapping, j.work)).toMatchObject({ entries: [], duplicates: 2 });
  });
  it.each([";", "\t"])("detects %s after a multiline quoted header cell", (separator) => {
    const preview = previewJobWork(`"date\nworked"${separator}minutes${separator}note\n2026-11-02${separator}60${separator}Design, build, deliver`, { date: 0, minutes: 1, note: 2 }, []);
    expect(preview.entries).toEqual([{ date: "2026-11-02", minutes: 60, note: "Design, build, deliver" }]);
  });
  it("uses the header dialect even when semicolon notes contain many commas", () => {
    const preview = previewJobWork("date;minutes;note\n2026-11-02;60;One, two, three, four, five", { date: 0, minutes: 1, note: 2 }, []);
    expect(preview.entries).toEqual([{ date: "2026-11-02", minutes: 60, note: "One, two, three, four, five" }]);
  });
  it("blocks all work on unterminated quotes but accepts escaped and multiline notes", () => {
    const mapping = { date: 0, minutes: 1, note: 2 };
    expect(previewJobWork('date,minutes,note\n2026-11-02,60,"Open\n2026-11-03,120,Lost', mapping, [])).toMatchObject({ entries: [], malformed: true });
    expect(previewJobWork('date,minutes,note\n2026-11-02,60,"One\n""two"""', mapping, []).entries[0].note).toBe('One\n"two"');
  });
  it("does not reimport spreadsheet-safe exported work as extra billable time", () => {
    const j = job();
    j.work = ["-Design", "=HYPERLINK(1)", "+Build", "@Review"].map((note, i) => ({ id: `work-${i}`, date: "2026-11-02", minutes: 60, note, costRateMinor: 65000 }));
    expect(previewJobWork(jobWorkCsv(j), { date: 0, minutes: 1, note: 2 }, j.work)).toMatchObject({ entries: [], duplicates: 4 });
  });
  it("maps columns, skips duplicates, validates dates and limits, and rechecks existing work", () => {
    const csv = 'description;day;duration\n"Build; header";2026-11-02;120\n"Build; header";2026-11-02;120\nbad;2026-02-30;60\nlong;2026-11-02;1441\nmissing;2026-11-02;\n';
    const mapping = { date: 1, minutes: 2, note: 0 };
    const result = previewJobWork(csv, mapping, []);
    expect(result).toEqual({ entries: [{ date: "2026-11-02", minutes: 120, note: "Build; header" }], invalid: 3, duplicates: 1 });
    expect(previewJobWork(csv, mapping, [{ ...result.entries[0], id: "x" }]).entries).toEqual([]);
  });
});

describe("job backups", () => {
  it("round trips and migrates every older backup without jobs", () => {
    const data = seedData("cs");
    const backup = createBackup(data);
    expect(parseBackup(JSON.stringify(backup)).data.jobs).toEqual(data.jobs);
    expect(summarizeBackup(data).jobs).toBe(1);
    const old = { ...data } as Partial<typeof data>;
    delete old.jobs;
    for (let version = 1; version <= 12; version++) expect(parseBackup(JSON.stringify({ ...backup, version, data: old })).data.jobs).toEqual([]);
  });
  it.each([
    { baselinePriceMinor: 1.5 }, { currency: "JPY" }, { remainingMinutes: -1 }, { directCostMinor: Infinity },
    { baselineDue: "2026-02-30" }, { work: [{ id: "x", date: "2026-01-01", minutes: 60, note: "", costRateMinor: -1 }] },
    { changes: [{ id: "x", title: "x", priceMinor: 1, minutes: 1, delayDays: 0, status: "approved" }] },
  ])("rejects malformed finance or decision data %o", (patch) => {
    const data = seedData("en");
    const backup = { ...createBackup(data), data: { ...data, jobs: [{ ...data.jobs[0], ...patch }] } };
    expect(() => parseBackup(JSON.stringify(backup))).toThrow();
  });
});
