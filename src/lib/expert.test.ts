import { describe, expect, it } from "vitest";
import { contractMonthlyRecurringMinor, expertSnapshot, roundPackageMinor, servicePatterns } from "./expert";
import type { Contract } from "./contracts";
import type { Job, Offer } from "./types";
import type { TimeEntry } from "./time";

const iso = "2026-12-01T10:00:00.000Z";
const today = "2026-12-08";

const offer = (over: Partial<Offer>): Offer => ({
  id: "offer-1", title: "Shop build", client: "Client A", currency: "CZK", status: "open", inquiry: "", receivedOn: today, scope: "Scope",
  work: [], expenses: [], contingencyPercent: 0, discountPercent: 0, createdAt: iso, updatedAt: iso, ...over,
});

const job = (over: Partial<Job>): Job => ({
  id: "job-1", title: "Website", client: "Client A", currency: "CZK", status: "completed", baselinePriceMinor: 6_000_000, baselineMinutes: 3000,
  baselineScope: "Scope", baselineDirectCostMinor: 370_000, directCostMinor: 370_000, work: [], changes: [], createdAt: iso, updatedAt: iso, ...over,
});

const contract = (over: Partial<Contract>): Contract => ({
  id: "contract-1", title: "Care plan", kind: "maintenance", status: "active", valueMinor: 4_500_000, currency: "CZK", valueKind: "monthly",
  obligations: [], jobIds: [], offerIds: [], docIds: [], createdAt: iso, updatedAt: iso, ...over,
});

const timeEntry = (over: Partial<TimeEntry>): TimeEntry => ({
  id: "time-1", date: today, minutes: 240, billable: true, rateMinorPerHour: 120_000, currency: "CZK", createdAt: iso, updatedAt: iso, ...over,
});

describe("expert intelligence", () => {
  it("normalizes recurring contract income to MRR and ARR", () => {
    expect(contractMonthlyRecurringMinor(contract({}))).toBe(4_500_000);
    expect(contractMonthlyRecurringMinor(contract({ valueKind: "total", retainer: { every: "weekly", amountMinor: 120_000 } }))).toBe(520_000);
    expect(contractMonthlyRecurringMinor(contract({ status: "draft" }))).toBeUndefined();
  });

  it("rounds package prices to deliberate-looking significant digits", () => {
    expect(roundPackageMinor(2_070_000)).toBe(2_100_000);
    expect(roundPackageMinor(12_345)).toBe(12_000);
    expect(roundPackageMinor(0)).toBe(0);
  });

  it("finds repeated service patterns with a package suggestion", () => {
    const first = offer({ id: "o1", client: "Client A", work: [{ id: "w1", title: "Shop design and setup", minutes: 1200, rateMinor: 120_000 }] });
    const second = offer({ id: "o2", client: "Client B", work: [{ id: "w2", title: "shop design   and setup", minutes: 600, rateMinor: 120_000 }] });
    const declined = offer({ id: "o3", status: "declined", sentAt: iso, decidedAt: iso, decisionNote: "No", work: [{ id: "w3", title: "Shop design and setup", minutes: 600, rateMinor: 120_000 }] });
    const [pattern] = servicePatterns([first, second, declined]);
    expect(pattern).toMatchObject({ offerCount: 2, clientCount: 2, averageMinutes: 900, averageRateMinor: 120_000, suggestedPackageMinor: 2_100_000 });
    expect(pattern.evidence).toEqual(["Shop build"]);
  });

  it("aggregates revenue, pipeline, delivery and next moves without persisting new state", () => {
    const sent = offer({
      id: "sent", status: "sent", sentAt: "2026-11-20T10:00:00.000Z", validUntil: "2026-12-20", costRateMinor: 65_000,
      work: [{ id: "w1", title: "Shop design and setup", minutes: 600, rateMinor: 120_000 }],
    });
    const approved = offer({ id: "approved", status: "approved", sentAt: iso, decidedAt: iso, decisionNote: "Yes" });
    const declined = offer({ id: "declined", status: "declined", sentAt: iso, decidedAt: iso, decisionNote: "No" });
    const delivered = job({ work: [{ id: "jw1", date: today, minutes: 2520, note: "Delivery", costRateMinor: 65_000 }] });
    const snapshot = expertSnapshot({
      offers: [sent, approved, declined], jobs: [delivered], contracts: [contract({})], timeEntries: [timeEntry({})],
      budget: { currency: "CZK", categories: [], transactions: [], subscriptions: [] },
    }, today);

    const czk = snapshot.metrics.find((row) => row.currency === "CZK")!;
    expect(czk.monthlyRecurringMinor).toBe(4_500_000);
    expect(czk.annualRecurringMinor).toBe(54_000_000);
    expect(czk.pipelineMinor).toBe(1_200_000);
    expect(czk.weightedPipelineMinor).toBe(720_000);
    expect(czk.effectiveHourlyMinor).toBe(Math.round((6_000_000 - 370_000) * 60 / 2520));
    expect(czk.unbilledMinor).toBe(480_000);
    expect(snapshot.winRate).toBe(0.5);
    expect(snapshot.followUps).toBe(1);
    expect(snapshot.moves.map((move) => move.kind)).toContain("follow_up");
    expect(snapshot.moves.map((move) => move.kind)).toContain("bill_time");
  });

  it("keeps each completed job as traceable evidence for a client's effective rate", () => {
    const first = job({ id: "job-a", title: "Storefront", work: [{ id: "work-a", date: today, minutes: 1200, note: "Delivery", costRateMinor: 40_000 }] });
    const second = job({ id: "job-b", title: "Campaign", baselinePriceMinor: 3_000_000, directCostMinor: 150_000, work: [{ id: "work-b", date: today, minutes: 600, note: "Delivery", costRateMinor: 40_000 }] });
    const snapshot = expertSnapshot({
      offers: [], jobs: [first, second], contracts: [], timeEntries: [],
      budget: { currency: "CZK", categories: [], transactions: [], subscriptions: [] },
    }, today);

    const client = snapshot.clientRates[0];
    expect(client).toMatchObject({ client: "Client A", completedJobs: 2, minutes: 1800 });
    expect(client.effectiveHourlyMinor).toBe(Math.round(((6_000_000 - 370_000) + (3_000_000 - 150_000)) * 60 / 1800));
    expect(client.evidence).toEqual([
      { id: "job-a", title: "Storefront", netMinor: 5_630_000, minutes: 1200 },
      { id: "job-b", title: "Campaign", netMinor: 2_850_000, minutes: 600 },
    ]);
  });
});
