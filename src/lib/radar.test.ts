import { describe, expect, it } from "vitest";
import { RADAR_DONE, isHidden, pruneHidden, radarCounts, radarItems, radarUrgency } from "./radar";
import { emptyData, seedData } from "./seed";
import { MAX_CHECKS } from "./sites";
import { newTaxYear } from "./taxes";
import type { AppData } from "./types";

const today = "2026-11-29";
const at = "2026-11-01T09:00:00.000Z";
const data = (over: Partial<AppData> = {}): AppData => ({ ...emptyData(), ...over });

describe("radar", () => {
  it("buckets dates into now, soon and later", () => {
    expect(radarUrgency("2026-11-20", today)).toBe("now");
    expect(radarUrgency(today, today)).toBe("now");
    expect(radarUrgency("2026-12-06", today)).toBe("soon");
    expect(radarUrgency("2026-12-07", today)).toBe("later");
  });

  it("lists unpaid invoices in the horizon with a paid action, most urgent first", () => {
    const inv = (id: string, due: string, paidOn?: string) => ({ id, number: id, client: "ACME", issued: "2026-11-01", due, amount: 100, currency: "CZK", paidOn, createdAt: at, updatedAt: at });
    const items = radarItems(data({ invoices: [inv("late", "2027-02-01"), inv("soon", "2026-12-03"), inv("over", "2026-11-10"), inv("paid", "2026-11-10", "2026-11-11")] }), today);
    expect(items.map((i) => [i.ref, i.urgency, i.action])).toEqual([["over", "now", "paid"], ["soon", "soon", "paid"]]);
    expect(items[0].href).toBe("/invoices");
  });

  it("flags down and slow sites from Project status, keyed by when the problem started", () => {
    const check = (min: number, ok: boolean, ms = 100) => ({ at: `2026-11-29T08:${String(min).padStart(2, "0")}:00.000Z`, ok, status: ok ? 200 : 0, ms });
    const site = (id: string, checks: ReturnType<typeof check>[]) => ({ id, name: id, url: `https://${id}.test/`, pinned: false, checks, createdAt: at, updatedAt: at });
    const down = site("down", [check(1, true), check(2, false), check(3, false)]);
    const items = radarItems(data({ sites: [down, site("slow", [check(1, true, 5000)]), site("up", [check(1, true)]), site("new", [])] }), today);
    expect(items.map((i) => [i.ref, i.kind, i.urgency])).toEqual([["down", "siteDown", "now"], ["slow", "siteSlow", "soon"]]);
    const later = radarItems(data({ sites: [{ ...down, checks: [...down.checks, check(4, false)] }] }), today);
    expect(later[0].id).toBe(items[0].id);
    const allDown = (checks: ReturnType<typeof check>[]) => radarItems(data({ sites: [site("down", checks)] }), today)[0].id;
    expect(allDown([check(1, false)])).not.toBe(allDown([check(2, false)]));
    const full = (from: number) => Array.from({ length: MAX_CHECKS }, (_, i) => ({ at: new Date(Date.UTC(2026, 10, 1) + (from + i) * 60_000).toISOString(), ok: false, status: 0, ms: 100 }));
    expect(allDown(full(0))).toBe(allDown(full(1)));
  });

  it("keeps vehicle papers inside the horizon even with a short notice period", () => {
    const doc = (id: string, kind: "vehicle" | "id") => ({ id, title: id, kind, expires: "2026-12-20", notice: 7, createdAt: at, updatedAt: at });
    const items = radarItems(data({ documents: [doc("stk", "vehicle"), doc("passport", "id")] as AppData["documents"] }), today);
    expect(items.map((i) => i.ref)).toEqual(["stk"]);
  });

  it("gathers signals across modules from the sample data with unique ids", () => {
    const items = radarItems(seedData("en", new Date("2026-11-29T10:00:00")), today);
    expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
    expect(new Set(items.map((i) => i.module)).size).toBeGreaterThanOrEqual(4);
    expect(radarCounts(items).all).toBe(items.length);
  });

  it("reminds to update standing orders only in January of a year with rules", () => {
    const ty = newTaxYear(2026);
    const items = radarItems(data({ taxYears: [ty] }), "2027-01-10");
    const notice = items.find((i) => i.id === "tax:standing-orders:2027");
    expect(notice?.titleKey).toBe("tax.radar.standingOrders");
    expect(notice?.urgency).toBe("now");
    expect(radarItems(data({ taxYears: [ty] }), "2027-02-10").some((i) => i.id.startsWith("tax:standing-orders"))).toBe(false);
    // No tax tracking yet -> no tax reminders.
    expect(radarItems(data(), "2027-01-10").some((i) => i.module === "taxes")).toBe(false);
  });

  it("hides done items for good and snoozed ones until the day comes", () => {
    const hidden = { a: RADAR_DONE, b: "2026-11-30", c: today, gone: RADAR_DONE };
    expect(isHidden(hidden, "a", today)).toBe(true);
    expect(isHidden(hidden, "b", today)).toBe(true);
    expect(isHidden(hidden, "c", today)).toBe(false);
    expect(pruneHidden(hidden, today, new Set(["a", "b"]))).toEqual({ a: RADAR_DONE, b: "2026-11-30" });
  });
});
