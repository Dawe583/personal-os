import { describe, expect, it } from "vitest";
import { findOverdueApprovals, utcDay } from "./approval-deadlines";
import type { ApprovalRequest } from "./approval-data";
import type { PortalDeliverable } from "./data";

const deliverable = (id: string, status: PortalDeliverable["status"] = "delivered"): PortalDeliverable => ({
  id, status, title: id, description: "", due_on: "2026-11-18",
});
const request = (deliverable_id: string, review_by: string | null): ApprovalRequest => ({ deliverable_id, review_by });

describe("overdue portal approvals", () => {
  it("uses whole UTC calendar days, not the viewer's time zone", () => {
    expect(utcDay(new Date("2026-11-26T00:01:00+02:00"))).toBe("2026-11-25");
    expect(utcDay(new Date("2026-11-25T20:01:00-04:00"))).toBe("2026-11-26");
    const deliverables = [deliverable("today")];
    const requests = [request("today", "2026-11-25")];
    expect(findOverdueApprovals(deliverables, requests, new Set(), "2026-11-25")).toEqual([]);
    expect(findOverdueApprovals(deliverables, requests, new Set(), "2026-11-26")).toEqual([
      { id: "today", title: "today", reviewBy: "2026-11-25" },
    ]);
  });

  it("only labels delivered requests in this visible workspace without a decision, sorting oldest first", () => {
    const deliverables = [
      deliverable("newer"), deliverable("oldest"), deliverable("nodate"), deliverable("norequest"),
      deliverable("approved"), deliverable("changes"), deliverable("building", "in_progress"),
      deliverable("impossible"), deliverable("future"),
    ];
    const requests = [
      request("newer", "2026-11-24"), request("oldest", "2026-11-22"), request("nodate", null),
      request("approved", "2026-11-24"), request("changes", "2026-11-24"), request("building", "2026-11-24"),
      request("impossible", "2026-02-31"), request("future", "2026-11-28"), request("other-client", "2026-11-24"),
    ];
    expect(findOverdueApprovals(deliverables, requests, new Set(["approved", "changes"]), "2026-11-25"))
      .toEqual([{ id: "oldest", title: "oldest", reviewBy: "2026-11-22" }, { id: "newer", title: "newer", reviewBy: "2026-11-24" }]);
  });

  it("does not compute a reminder until the UTC date is available", () => {
    expect(findOverdueApprovals([deliverable("proof")], [request("proof", "2026-11-24")], new Set(), "")).toEqual([]);
  });
});
