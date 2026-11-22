import { describe, expect, it } from "vitest";
import { assessLaunch, launchBlockers, launchClientSummary, safeEvidenceUrl, validLaunch, websiteLaunchChecks, type LaunchRun } from "./launches";
import { createBackup, parseBackup, summarizeBackup } from "./backup";
import { emptyData } from "./seed";

const now = "2026-11-22T22:00:00.000Z";
function run(): LaunchRun {
  return { id: "run-1", title: "Bakery web", client: "Bakery", template: { id: "website-launch", title: "Website launch", version: 1 }, checks: websiteLaunchChecks("en"), createdAt: now, updatedAt: now };
}
function ready() {
  return run().checks.reduce((r, c) => assessLaunch(r, c.id, { result: "passed", note: "PRIVATE checked manually", evidenceUrl: "https://private.example/evidence?token=secret", exceptionReason: "" }, now), run());
}
describe("launch procedures", () => {
  it("keeps checks independent, records evidence and blocks incomplete or failed runs", () => {
    const original = run();
    expect(validLaunch(original)).toBe(true);
    expect(launchBlockers(original)).toHaveLength(4);
    expect(launchClientSummary(original, "en")).toBeUndefined();
    expect(assessLaunch(original, "form", { result: "passed", note: "", evidenceUrl: "", exceptionReason: "" }, now)).toBe(original);
    const failed = assessLaunch(original, "form", { result: "failed", note: " No email arrived ", evidenceUrl: "", exceptionReason: "" }, now);
    expect(failed.checks[0]).toMatchObject({ result: "failed", note: "No email arrived", checkedAt: now });
    expect(failed.checks[1]).toEqual(original.checks[1]);
    expect(launchBlockers(failed)).toHaveLength(4);
    const waived = assessLaunch(failed, "form", { result: "waived", note: "", evidenceUrl: "", exceptionReason: "Client requested later delivery" }, now);
    expect(launchBlockers(waived)).toHaveLength(3);
    expect(assessLaunch(failed, "form", { result: "waived", note: "", evidenceUrl: "", exceptionReason: " " }, now)).toBe(failed);
    const reset = assessLaunch(waived, "form", { result: "pending", note: "old", evidenceUrl: "old", exceptionReason: "old" }, now);
    expect(reset.checks[0]).toMatchObject({ result: "pending", note: "", evidenceUrl: "", exceptionReason: "", checkedAt: undefined });
  });
  it("freezes a handed-over snapshot and exports an allowlist only", () => {
    const r = assessLaunch(ready(), "content", { result: "waived", note: "PRIVATE conversation", evidenceUrl: "https://internal.example", exceptionReason: "PRIVATE internal agreement" }, now);
    const done = { ...r, handedOverAt: now };
    expect(validLaunch(done)).toBe(true);
    expect(assessLaunch(done, "form", { result: "failed", note: "new", evidenceUrl: "", exceptionReason: "" }, now)).toBe(done);
    const summary = launchClientSummary(done, "en")!;
    expect(summary).toContain("Accepted exception: Content & mobile layout");
    expect(summary).toContain("Website launch · v1");
    for (const privateValue of ["PRIVATE", "private.example", "internal.example", "secret", "taskId"]) expect(summary).not.toContain(privateValue);
    expect(validLaunch({ ...run(), handedOverAt: now })).toBe(false);
    expect(validLaunch({ ...r, checks: [] })).toBe(false);
    expect(validLaunch({ ...r, checks: [r.checks[0], r.checks[0]] })).toBe(false);
    expect(validLaunch({ ...r, template: { ...r.template, version: 0 } })).toBe(false);
  });
  it.each(["javascript:alert(1)", "file:///private", "https://user:password@example.com", "not a url"])("rejects unsafe evidence URL %s", (value) => expect(safeEvidenceUrl(value)).toBe(false));
  it.each(["cs", "en"] as const)("formats every client-facing date in %s without changing stored timestamps", (locale) => {
    const local = new Date(2026, 10, 22, 14, 35).toISOString();
    const r = ready();
    const done = { ...r, createdAt: local, updatedAt: local, handedOverAt: local, checks: r.checks.map((c) => ({ ...c, checkedAt: local })) };
    const summary = launchClientSummary(done, locale)!;
    expect(summary).not.toMatch(/\d{4}-\d{2}-\d{2}T/);
    expect(summary).toMatch(locale === "cs" ? /22\.\s*11\.\s*2026/ : /22 Nov 2026/);
    expect(summary.match(/14:35/g)).toHaveLength(done.checks.length + 2);
    expect(summary.match(/GMT/g)).toHaveLength(done.checks.length + 2);
    expect(done.createdAt).toBe(local);
  });
  it("round-trips evidence and migrates all prior backup versions", () => {
    const data = { ...emptyData(), launches: [ready()] };
    const backup = createBackup(data);
    expect(parseBackup(JSON.stringify(backup)).data.launches).toEqual(data.launches);
    expect(summarizeBackup(data).launches).toBe(1);
    const { launches: _runs, ...older } = data;
    void _runs;
    for (let version = 1; version < 15; version++) expect(parseBackup(JSON.stringify({ ...backup, version, data: older })).data.launches).toEqual([]);
    expect(() => parseBackup(JSON.stringify({ ...backup, data: { ...data, launches: [run(), run()] } }))).toThrow();
    expect(() => parseBackup(JSON.stringify({ ...backup, data: { ...data, launches: [{ ...run(), handedOverAt: now }] } }))).toThrow();
  });
});
