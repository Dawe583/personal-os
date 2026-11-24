import { describe, expect, it } from "vitest";
import { buildScope, cloudModules, defaultScope, parseExpense, sanitizeScope, scopedReply, SCOPE_MODULES, searchScope } from "./assistant-scope";
import { emptyData } from "./seed";
import type { AppData } from "./types";

const today = "2026-11-25";
const stamp = "2026-11-20T10:00:00.000Z";

function data(): AppData {
  const d = emptyData();
  d.tasks = [
    { id: "t1", title: "Send invoice to Acme", status: "todo", priority: 2, due: "2026-11-26", createdAt: stamp, order: 0 },
    { id: "t2", title: "Done thing", status: "done", priority: 0, createdAt: stamp, order: 1 },
  ];
  d.meetings = [{ id: "m1", title: "Dentist", startsAt: "2026-11-27T09:00:00", minutes: 30, kind: "other", status: "planned", source: "manual", createdAt: stamp, updatedAt: stamp } as AppData["meetings"][number]];
  d.people = [{ id: "p1", name: "Jana Nováková", circle: "friends", every: 14, phone: "+420 777 000 111", email: "jana@example.com", notes: "private", touches: [{ id: "x", on: "2026-10-01", kind: "call" }], createdAt: stamp, updatedAt: stamp } as AppData["people"][number]];
  d.documents = [{ id: "d1", title: "Passport", kind: "id", expires: "2027-01-10", notice: 30, number: "AB123456", notes: "safe", createdAt: stamp, updatedAt: stamp } as AppData["documents"][number]];
  d.budget.accounts = [{ id: "a1", name: "Main", iban: "CZ6508000000192000145399" } as never];
  d.budget.transactions = [{ id: "tx", date: "2026-11-24", amount: -320, description: "Groceries Billa", createdAt: stamp }];
  return d;
}

describe("assistant scope", () => {
  it("summarizes allowed modules without secrets or contact details", () => {
    const text = JSON.stringify(buildScope(data(), SCOPE_MODULES, today));
    expect(text).toContain("Send invoice to Acme");
    expect(text).not.toContain("Done thing");
    expect(text).toContain("Dentist");
    expect(text).toContain("Jana Nováková · friends · last in touch 2026-10-01 · due for a reach-out");
    expect(text).toContain("Passport · id · expires 2027-01-10");
    expect(text).toContain("Groceries Billa");
    for (const secret of ["+420", "jana@example.com", "private", "AB123456", "safe", "CZ65", "t1"]) expect(text).not.toContain(secret);
  });

  it("only builds the requested modules", () => {
    expect(buildScope(data(), ["tasks"], today).map((s) => s.module)).toEqual(["tasks"]);
  });

  it("keeps cloud sharing off by default and only for modules that can be read", () => {
    expect(cloudModules(defaultScope())).toEqual([]);
    const scope = sanitizeScope({ read: { finance: false, tasks: true }, cloud: { finance: true, tasks: true, people: "yes" } });
    expect(cloudModules(scope)).toEqual(["tasks"]);
    expect(sanitizeScope("junk")).toEqual(defaultScope());
  });

  it("finds lines across modules, tolerating accents and plurals", () => {
    const sections = buildScope(data(), SCOPE_MODULES, today);
    expect(searchScope(sections, "When are my invoices due?")).toEqual([
      { module: "tasks", line: "Send invoice to Acme · due 2026-11-26 · priority 2" },
      { module: "calendar", line: "2026-11-26 · task: Send invoice to Acme" },
    ]);
    expect(searchScope(sections, "jana novakova").map((h) => h.module)).toEqual(["people"]);
    expect(searchScope(sections, "the")).toEqual([]);
  });

  it("parses expense requests into proposals", () => {
    expect(parseExpense("expense 12.50 EUR taxi to airport", today, "CZK")).toEqual({ type: "add_expense", title: "taxi to airport", amountMinor: 1250, currency: "EUR", due: today, category: "travel" });
    expect(parseExpense("výdaj 250 Kč oběd včera", today, "EUR")).toEqual({ type: "add_expense", title: "oběd", amountMinor: 25000, currency: "CZK", due: "2026-11-24", category: "other" });
    expect(parseExpense("expense 0 coffee", today, "EUR")).toBeUndefined();
    expect(parseExpense("expense coffee", today, "EUR")).toBeUndefined();
    expect(parseExpense("add task buy milk", today, "EUR")).toBeUndefined();
  });

  it("answers agenda and free-form questions from allowed modules only", () => {
    const all = buildScope(data(), SCOPE_MODULES, today);
    expect(scopedReply("What's on my calendar?", all, today, "en", "EUR", false)?.content).toContain("Dentist");
    expect(scopedReply("passport", all, today, "en", "EUR", false)?.content).toContain("**Documents**");
    expect(scopedReply("passport", buildScope(data(), ["tasks"], today), today, "en", "EUR", false)).toBeUndefined();
    expect(scopedReply("Summarise my day", all, today, "en", "EUR", true)).toBeUndefined();
    expect(scopedReply("anything", [], today, "en", "EUR", false)?.content).toContain("Context");
  });
});
