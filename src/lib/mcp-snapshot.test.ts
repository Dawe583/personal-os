import { describe, expect, it } from "vitest";
import { defaultScope } from "./assistant-scope";
import { buildMcpSnapshot } from "./mcp-snapshot";
import { emptyData } from "./seed";
import type { AppData } from "./types";

const today = "2026-11-25";
const stamp = "2026-11-20T10:00:00.000Z";

function data(): AppData {
  const d = emptyData();
  d.projects = [{ id: "p1", name: "Website", color: "#fff", createdAt: stamp }];
  d.tasks = [
    { id: "t1", title: "Send invoice to Acme", status: "todo", priority: 2, due: "2026-11-26", projectId: "p1", createdAt: stamp, order: 0 },
    { id: "t2", title: "Done thing", status: "done", priority: 0, createdAt: stamp, order: 1 },
  ];
  d.notes = [{ id: "n1", title: "Ideas", body: "ship the MCP server", tags: ["work"], createdAt: stamp, updatedAt: stamp }];
  d.habits = [{ id: "h1", name: "Run", emoji: "🏃", color: "#fff", days: [1, 3, 5], log: ["2026-11-24"], createdAt: stamp }];
  d.goals = [{ id: "g1", title: "Emergency fund", target: 100000, current: 42000, unit: "Kč", color: "#fff", milestones: [{ id: "m", title: "Half", done: false }], createdAt: stamp }];
  d.meetings = [{ id: "m1", title: "Dentist", startsAt: "2026-11-27T09:00:00", minutes: 30, kind: "other", status: "booked", source: "manual", createdAt: stamp, updatedAt: stamp } as AppData["meetings"][number]];
  d.people = [{ id: "p1", name: "Jana Nováková", circle: "friends", every: 14, phone: "+420 777 000 111", email: "jana@example.com", notes: "private", touches: [{ id: "x", on: "2026-10-01", kind: "call" }], createdAt: stamp, updatedAt: stamp } as AppData["people"][number]];
  d.documents = [{ id: "d1", title: "Passport", kind: "id", expires: "2027-01-10", notice: 30, number: "AB123456", notes: "safe", createdAt: stamp, updatedAt: stamp } as AppData["documents"][number]];
  d.budget.accounts = [{ id: "a1", name: "Main", number: "2000000000/2010", iban: "CZ6508000000192000145399" } as never];
  d.budget.transactions = [
    { id: "tx", date: "2026-11-24", amount: -320, description: "Groceries Billa", createdAt: stamp, accountId: "a1", bankRef: "FIO-123" },
    { id: "tx3", date: "2026-11-24", amount: -100, description: "Equipment invoice 2026/001 · 2000000000/2010", createdAt: stamp },
    { id: "tx4", date: "2026-11-24", amount: -50, description: "Platba na IBAN CZ6508000000192000145399 dekuji", createdAt: stamp },
    { id: "tx5", date: "2026-11-24", amount: -200, description: "Najem za byt RENT CZ6508000000192000145399", createdAt: stamp },
    { id: "tx6", date: "2026-11-24", amount: -60, description: "Equipment invoice 2026/0001", createdAt: stamp },
    { id: "tx7", date: "2026-11-24", amount: -70, description: "Ucet 1011/2010 · vraceni GB29NWBK60161331926819", createdAt: stamp },
    { id: "tx8", date: "2026-11-24", amount: -80, description: "Faktura 2026/0100 · ucet 12345/0900 · cislo uctu 12345/2010", createdAt: stamp },
    { id: "tx9", date: "2026-11-24", amount: -90, description: "prevod CZ6508000000192000145399 GB29NWBK60161331926819", createdAt: stamp },
    { id: "tx2", date: "2026-10-01", amount: -999, description: "Old purchase", createdAt: stamp },
  ];
  d.budget.subscriptions = [{ id: "s1", name: "iCloud", amount: 79, currency: "CZK", cycle: "monthly", next: "2026-12-01", url: "https://private.example/feed.ics", createdAt: stamp }];
  d.invoices = [{ id: "i1", number: "2026-07", client: "Acme", issued: "2026-11-01", due: "2026-11-20", amount: 45000, currency: "CZK", createdAt: stamp, updatedAt: stamp }];
  d.jobs = [{ id: "j1", title: "Shop redesign", client: "Acme", status: "active", baselineDue: "2026-12-15", work: [], changes: [], createdAt: stamp, updatedAt: stamp } as unknown as AppData["jobs"][number]];
  d.timeEntries = [
    { id: "e1", jobId: "j1", clientId: "Acme", date: "2026-11-24", minutes: 120, billable: true, createdAt: stamp, updatedAt: stamp },
    { id: "e2", jobId: "j1", clientId: "Acme", date: "2026-10-20", minutes: 60, billable: false, createdAt: stamp, updatedAt: stamp },
  ];
  return d;
}

describe("MCP snapshot", () => {
  it("includes whitelisted data for every module with the read-toggle on", () => {
    const snap = buildMcpSnapshot(data(), defaultScope(), today);
    expect(snap.format).toBe("personal-os-mcp-snapshot");
    expect(snap.modules).toHaveLength(9);
    expect(snap.data.tasks?.tasks).toHaveLength(1);
    expect(snap.data.tasks?.tasks[0]).toMatchObject({ title: "Send invoice to Acme", project: "Website", due: "2026-11-26" });
    expect(snap.data.habits?.goals[0].title).toBe("Emergency fund");
    expect(snap.data.work?.unpaidInvoices).toEqual([{ number: "2026-07", client: "Acme", amount: 45000, currency: "CZK", due: "2026-11-20", overdue: true }]);
    expect(snap.data.work?.time.minutes30d).toBe(120);
    expect(snap.data.work?.time.byClient).toEqual([{ client: "Acme", minutes: 120 }]);
    expect(snap.data.finance?.transactions.map((t) => t.description)).toEqual(["Groceries Billa", "Equipment invoice 2026/001", "Platba na IBAN [account] dekuji", "Najem za byt RENT [account]", "Equipment invoice 2026/0001", "Ucet [account] · vraceni [account]", "Faktura 2026/0100 · ucet [account] · cislo uctu [account]", "prevod [account] [account]"]);
    expect(snap.data.calendar?.events[0]).toMatchObject({ day: "2026-11-27", time: "09:00", title: "Dentist" });
  });

  it("never exposes secrets, contact details, account numbers or feed URLs", () => {
    const text = JSON.stringify(buildMcpSnapshot(data(), defaultScope(), today));
    expect(text).toContain("Jana Nováková");
    expect(text).toContain("Passport");
    expect(text).toContain("iCloud");
    for (const secret of ["+420", "jana@example.com", "private", "AB123456", "2000000000/2010", "CZ65", "FIO-123", "private.example"])
      expect(text).not.toContain(secret);
  });

  it("omits modules whose read-toggle is off", () => {
    const scope = defaultScope();
    scope.read.finance = false;
    scope.read.work = false;
    const snap = buildMcpSnapshot(data(), scope, today);
    expect(snap.modules).not.toContain("finance");
    expect(snap.data.finance).toBeUndefined();
    expect(snap.data.work).toBeUndefined();
    expect(JSON.stringify(snap)).not.toContain("Groceries Billa");
  });
});
