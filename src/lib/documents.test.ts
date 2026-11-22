import { describe, expect, it } from "vitest";
import { docStatus, expiryMonths, needsAttention, renewedExpiry, yearlyCost } from "./documents";
import type { Doc } from "./types";

const doc = (over: Partial<Doc> = {}): Doc => ({ id: "d", title: "Car insurance", kind: "insurance", notice: 30, createdAt: "2026-01-01T09:00:00.000Z", updatedAt: "2026-01-01T09:00:00.000Z", ...over });

describe("documents", () => {
  it("tells expired, soon and fine apart by the notice window", () => {
    expect(docStatus(doc(), "2026-05-01")).toBe("none");
    expect(docStatus(doc({ expires: "2026-04-30" }), "2026-05-01")).toBe("expired");
    expect(docStatus(doc({ expires: "2026-05-01" }), "2026-05-01")).toBe("soon");
    expect(docStatus(doc({ expires: "2026-05-31" }), "2026-05-01")).toBe("soon");
    expect(docStatus(doc({ expires: "2026-06-01" }), "2026-05-01")).toBe("ok");
    const list = [doc({ id: "a", expires: "2026-05-20" }), doc({ id: "b", expires: "2026-04-02" }), doc({ id: "c", expires: "2027-01-01" }), doc({ id: "e" })];
    expect(needsAttention(list, "2026-05-01").map((d) => d.id)).toEqual(["b", "a"]);
  });

  it("renews by whole periods past today and clamps month ends", () => {
    expect(renewedExpiry(doc({ expires: "2026-05-20" }), "2026-05-01")).toBeUndefined();
    expect(renewedExpiry(doc({ expires: "2026-05-20", every: 12 }), "2026-05-01")).toBe("2027-05-20");
    expect(renewedExpiry(doc({ expires: "2024-01-31", every: 1 }), "2024-04-15")).toBe("2024-04-30");
    expect(renewedExpiry(doc({ expires: "2026-01-31", every: 24 }), "2026-05-01")).toBe("2028-01-31");
  });

  it("adds up yearly costs per currency and buckets expiries by month", () => {
    const list = [doc({ amount: 1200, currency: "CZK", every: 12 }), doc({ amount: 100, currency: "CZK", every: 1 }), doc({ amount: 50, currency: "EUR" }), doc({ amount: 10 })];
    expect(yearlyCost(list)).toEqual({ CZK: 2400, EUR: 50 });
    const months = expiryMonths([doc({ id: "a", expires: "2026-07-03" }), doc({ id: "b", expires: "2026-05-31" }), doc({ id: "c", expires: "2027-09-01" })], "2026-05-15", 3);
    expect(months.map((m) => [m.month, m.docs.map((d) => d.id)])).toEqual([["2026-05", ["b"]], ["2026-06", []], ["2026-07", ["a"]]]);
  });
});
