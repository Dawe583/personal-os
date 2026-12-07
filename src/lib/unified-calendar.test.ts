import { describe, expect, it } from "vitest";
import { resolveUnifiedGoalProgress, subscriptionChargeDays, unifiedCalendarEvents, type UnifiedCalendarInput } from "./unified-calendar";

const at = "2026-01-01T08:00:00.000Z";
const input: UnifiedCalendarInput = {
  tasks: [
    { id: "t1", title: "Timed task", status: "todo", priority: 0, due: "2026-12-10", time: "14:30", createdAt: at, order: 0 },
    { id: "t2", title: "Done task", status: "done", priority: 0, due: "2026-12-10", createdAt: at, order: 1 },
    { id: "t3", title: "Outside", status: "todo", priority: 0, due: "2026-12-31", createdAt: at, order: 2 },
  ],
  meetings: [
    { id: "m1", title: "Client call", startsAt: "2026-12-10T09:15:00", minutes: 45, status: "confirmed" },
    { id: "m2", title: "Cancelled", startsAt: "2026-12-10T11:00:00", minutes: 30, status: "cancelled" },
  ],
  habits: [
    { id: "h1", name: "Run", emoji: "🏃", color: "#000", days: [4], log: ["2026-12-10"], createdAt: "2026-01-01T00:00:00Z" },
    { id: "h2", name: "Archived", emoji: "x", color: "#000", days: [4], log: [], archived: true, createdAt: "2026-01-01T00:00:00Z" },
  ],
  invoices: [{ id: "i1", number: "2026-001", client: "Acme", due: "2026-12-12", amount: 1200, currency: "EUR" }],
  subscriptions: [
    { id: "s1", name: "Weekly", amount: 10, currency: "EUR", cycle: "weekly", next: "2026-12-01" },
    { id: "s2", name: "Monthly", amount: 20, currency: "EUR", cycle: "monthly", next: "2026-10-31" },
    { id: "s3", name: "Cancelled", amount: 20, currency: "EUR", cycle: "monthly", next: "2026-12-05", cancelled: true },
  ],
  documents: [{ id: "d1", title: "Insurance", kind: "insurance", expires: "2026-12-20" }],
  goals: [{ id: "g1", title: "Emergency fund", due: "2026-12-25", unit: "EUR", target: 1000, current: 1200 }],
};

describe("unifiedCalendarEvents", () => {
  it("projects module records into sorted inclusive day events", () => {
    const events = unifiedCalendarEvents(input, "2026-12-10", "2026-12-25");
    expect(events.map((event) => event.id)).toContain("task:t1");
    expect(events.map((event) => event.id)).not.toContain("task:t3");
    expect(events.find((event) => event.id === "task:t2")).toMatchObject({ done: true, href: "/tasks" });
    expect(events.find((event) => event.id === "meeting:m1")).toMatchObject({ date: "2026-12-10", time: "09:15", detail: "45 min" });
    expect(events.find((event) => event.id === "meeting:m2")).toMatchObject({ cancelled: true });
    expect(events.find((event) => event.id === "habit:h1:2026-12-10")).toMatchObject({ done: true });
    expect(events.some((event) => event.sourceId === "h2")).toBe(false);
    expect(events.find((event) => event.id === "invoice:i1")).toMatchObject({ amount: 1200, currency: "EUR" });
    expect(events.find((event) => event.id === "document:d1")).toMatchObject({ detail: "insurance" });
    expect(events.find((event) => event.id === "goal:g1")).toMatchObject({ done: true, detail: "1200/1000 EUR", href: "/goals?goal=g1" });

    const tenth = events.filter((event) => event.date === "2026-12-10");
    expect(tenth.map((event) => `${event.kind}:${event.time ?? "all-day"}`)).toEqual([
      "habit:all-day",
      "task:all-day",
      "meeting:09:15",
      "meeting:11:00",
      "task:14:30",
    ]);
  });

  it("expands weekly and month-end-clamped subscriptions only inside the range", () => {
    expect(eventsIds("2026-12-01", "2026-12-15")).toEqual([
      "subscription:s1:2026-12-01",
      "subscription:s1:2026-12-08",
      "subscription:s1:2026-12-15",
    ]);
    expect(eventsIds("2026-12-01", "2026-12-31")).toContain("subscription:s2:2026-12-31");
    expect(eventsIds("2026-12-01", "2026-12-31")).not.toContain("subscription:s3:2026-12-05");
  });

  it("returns an empty projection for an inverted range", () => {
    expect(unifiedCalendarEvents(input, "2026-12-20", "2026-12-10")).toEqual([]);
  });
});

function eventsIds(from: string, to: string) {
  return unifiedCalendarEvents({ ...input, tasks: [], meetings: [], habits: [], invoices: [], documents: [], goals: [] }, from, to).map((event) => event.id);
}

describe("subscriptionChargeDays", () => {
  it("never charges before its anchor", () => {
    const sub = input.subscriptions[1];
    expect(subscriptionChargeDays(sub, "2026-10-01", "2026-10-30")).toEqual([]);
    expect(subscriptionChargeDays(sub, "2026-10-01", "2026-10-31")).toEqual(["2026-10-31"]);
  });
});

describe("resolveUnifiedGoalProgress", () => {
  it("uses live linked-source progress and keeps unavailable sources incomplete", () => {
    const budget = {
      currency: "CZK",
      categories: [],
      transactions: [],
      subscriptions: [],
      accounts: [{ id: "a1", name: "Bank", provider: "manual" as const, currency: "CZK", balance: 10000, balanceOn: "2026-11-01", createdAt: "" }],
      allocations: [],
    };
    const goals = [
      { id: "g-live", title: "Reserve", due: "2026-12-10", unit: "CZK", target: 9000, current: 0, source: { kind: "account" as const, refId: "a1" } },
      { id: "g-missing", title: "Missing", due: "2026-12-10", unit: "CZK", target: 9000, current: 9000, source: { kind: "account" as const, refId: "missing" } },
      { id: "g-manual", title: "Manual", due: "2026-12-10", unit: "km", target: 10, current: 4 },
    ];
    const resolved = resolveUnifiedGoalProgress(goals, budget, null, "2026-12-07");
    expect(resolved.map((goal) => goal.current)).toEqual([10000, undefined, 4]);
    expect(resolved.map((goal) => goal.unit)).toEqual(["CZK", "CZK", "km"]);

    const events = unifiedCalendarEvents({ ...input, goals: resolved }, "2026-12-10", "2026-12-10");
    expect(events.find((event) => event.id === "goal:g-missing")).toMatchObject({ detail: undefined, done: false, href: "/goals?goal=g-missing" });
    expect(events.find((event) => event.id === "goal:g-live")?.detail).toBe("10000/9000 CZK");
  });

  it("denominates linked financial goals in the budget currency", () => {
    const budget = {
      currency: "EUR",
      categories: [],
      transactions: [],
      subscriptions: [],
      accounts: [{ id: "usd", name: "USD account", provider: "manual" as const, currency: "USD", balance: 100, balanceOn: "2026-11-01", createdAt: "" }],
      allocations: [],
    };
    const goals = [
      { id: "account", title: "Account", due: "2026-12-10", unit: "EUR", target: 90, current: 0, source: { kind: "account" as const, refId: "usd" } },
      { id: "net", title: "Net worth", due: "2026-12-10", unit: "EUR", target: 150, current: 0, source: { kind: "netWorth" as const } },
    ];

    const resolved = resolveUnifiedGoalProgress(goals, budget, 2500, "2026-12-07", { EUR: 25, USD: 20 });
    expect(resolved.map((goal) => goal.current)).toEqual([80, 100]);
  });
});

