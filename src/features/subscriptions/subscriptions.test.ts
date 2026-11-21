import { describe, expect, it } from "vitest";
import type { Subscription } from "@/lib/types";
import { chargeAt, chargeTransaction, costTotals, isBooked, lastCharge, monthlyCost, nextCharge, upcomingCharges } from "./subscriptions";

const sub = (patch: Partial<Subscription> = {}): Subscription => ({ id: "s", name: "Music", amount: 10, currency: "EUR", cycle: "monthly", next: "2026-01-31", createdAt: "2026-01-01T00:00:00Z", ...patch });

describe("charge dates", () => {
  it("keeps the day of the month after a short month", () => {
    expect([1, 2, 3].map((n) => chargeAt("2026-01-31", "monthly", n))).toEqual(["2026-02-28", "2026-03-31", "2026-04-30"]);
    expect(chargeAt("2024-02-29", "yearly", 1)).toBe("2025-02-28");
    expect(chargeAt("2026-01-31", "quarterly", 1)).toBe("2026-04-30");
    expect(chargeAt("2026-01-05", "weekly", 2)).toBe("2026-01-19");
  });

  it("finds the next and the last charge around today", () => {
    expect(nextCharge(sub(), "2026-03-01")).toBe("2026-03-31");
    expect(nextCharge(sub(), "2026-03-31")).toBe("2026-03-31");
    expect(nextCharge(sub(), "2025-12-01")).toBe("2026-01-31");
    expect(lastCharge(sub(), "2026-03-01")).toBe("2026-02-28");
    expect(lastCharge(sub(), "2026-03-31")).toBe("2026-03-31");
    expect(lastCharge(sub(), "2026-01-30")).toBeUndefined();
    expect(nextCharge(sub({ cycle: "weekly", next: "2026-01-05" }), "2026-01-13")).toBe("2026-01-19");
    expect(nextCharge(sub({ cycle: "yearly", next: "2020-06-15" }), "2026-07-01")).toBe("2027-06-15");
  });
});

describe("costTotals", () => {
  it("adds active subscriptions per currency as monthly and yearly costs", () => {
    expect(monthlyCost(sub({ cycle: "yearly", amount: 120 }))).toBe(10);
    expect(monthlyCost(sub({ cycle: "weekly", amount: 3 }))).toBe(13);
    const subs = [sub(), sub({ cycle: "yearly", amount: 60 }), sub({ cancelled: true }), sub({ currency: "CZK", amount: 199 })];
    expect(costTotals(subs)).toEqual([
      { currency: "CZK", monthly: 199, yearly: 2388, count: 1 },
      { currency: "EUR", monthly: 15, yearly: 180, count: 2 },
    ]);
    expect(costTotals([])).toEqual([]);
  });
});

describe("upcomingCharges", () => {
  it("lists active charges within the window, soonest first", () => {
    const subs = [sub({ id: "a", name: "B" }), sub({ id: "b", name: "A", next: "2026-02-05" }), sub({ id: "c", next: "2026-02-02", cancelled: true }), sub({ id: "d", next: "2026-03-20" })];
    expect(upcomingCharges(subs, "2026-02-20", 10).map(({ sub, date }) => [sub.id, date])).toEqual([["a", "2026-02-28"]]);
    expect(upcomingCharges(subs, "2026-03-01", 6).map(({ sub, date }) => [sub.id, date])).toEqual([["b", "2026-03-05"]]);
  });
});

describe("booking a charge", () => {
  it("books it as spending once", () => {
    const tx = { ...chargeTransaction(sub({ categoryId: "c" }), "2026-02-28", "now"), id: "t" };
    expect(tx).toMatchObject({ date: "2026-02-28", amount: -10, description: "Music", categoryId: "c" });
    expect(tx.subscriptionId).toBe(sub().id);
    expect(isBooked(sub(), "2026-02-28", [tx])).toBe(true);
    expect(isBooked(sub({ name: "Renamed", amount: 11 }), "2026-02-28", [tx])).toBe(true);
    expect(isBooked(sub(), "2026-03-31", [tx])).toBe(false);
    expect(isBooked(sub(), "2026-02-28", [{ ...tx, id: "other", subscriptionId: "other-sub" }])).toBe(false);
  });

  it("counts a charge already imported from the bank", () => {
    const bank = { id: "bank", date: "2026-03-02", amount: -10, description: "MUSIC 4471 STOCKHOLM", createdAt: "now" };
    expect(isBooked(sub(), "2026-02-28", [bank])).toBe(true);
    expect(isBooked(sub(), "2026-02-28", [{ ...bank, date: "2026-03-05" }])).toBe(false);
    expect(isBooked(sub(), "2026-02-28", [{ ...bank, amount: -12 }])).toBe(false);
    expect(isBooked(sub(), "2026-02-28", [{ ...bank, description: "Supermarket" }])).toBe(false);
  });
});
