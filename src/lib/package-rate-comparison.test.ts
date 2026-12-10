import { describe, expect, it } from "vitest";
import { packageRateComparison } from "./package-rate-comparison";
import type { ExpertClientRate } from "./expert";
import type { Offer } from "./types";

const offer = (over: Partial<Offer>): Offer => ({
  id: "offer-1", title: "Repeat service", client: "Example", currency: "CZK", status: "approved", inquiry: "",
  receivedOn: "2026-12-01", scope: "Scope", work: [], expenses: [], contingencyPercent: 0, discountPercent: 0,
  createdAt: "2026-12-01T10:00:00.000Z", updatedAt: "2026-12-01T10:00:00.000Z", ...over,
});

const rate = (currency: string, id: string, netMinor: number, minutes: number): ExpertClientRate => ({
  client: `Client ${id}`, currency, effectiveHourlyMinor: Math.round(netMinor * 60 / minutes), completedJobs: 1, minutes,
  evidence: [{ id, title: `Completed ${id}`, netMinor, minutes }],
});

describe("package rate comparison", () => {
  it("compares approved source work in the package currency and rounds hourly equivalents", () => {
    const comparison = packageRateComparison({
      sourceOfferIds: ["a", "b", "eur", "open"],
      offers: [
        offer({ id: "a", jobId: "job-a" }),
        offer({ id: "b", jobId: "job-b" }),
        offer({ id: "eur", currency: "EUR", jobId: "job-eur" }),
        offer({ id: "open", status: "open", jobId: "job-open" }),
      ],
      allClientRates: [rate("CZK", "job-a", 600_001, 60), rate("CZK", "job-b", 900_000, 180), rate("EUR", "job-eur", 1_000_000, 120)],
      currency: "CZK", priceMinor: 2_000_000, priceFloorMinor: 1_000_000,
    });

    expect(comparison).toMatchObject({
      sourceOfferCount: 3, linkedJobCount: 3, excludedCurrencyCount: 1, missingWorkCount: 0,
      totalMinutes: 240, realizedNetHourlyMinor: 375_000, medianMinutes: 120,
      proposedHourlyMinor: 1_000_000, floorHourlyMinor: 500_000, sparse: true,
    });
    expect(comparison.evidence.map(({ id }) => id)).toEqual(["job-a", "job-b"]);
  });

  it("does not invent a rate when linked jobs lack completed logged work", () => {
    const comparison = packageRateComparison({
      sourceOfferIds: ["unconverted", "unfinished"],
      offers: [offer({ id: "unconverted" }), offer({ id: "unfinished", jobId: "job-active" })],
      allClientRates: [], currency: "CZK", priceMinor: 2_000_000, priceFloorMinor: 1_500_000,
    });

    expect(comparison).toMatchObject({
      sourceOfferCount: 2, linkedJobCount: 1, missingWorkCount: 1, totalMinutes: 0,
      realizedNetHourlyMinor: undefined, medianMinutes: undefined,
      proposedHourlyMinor: undefined, floorHourlyMinor: undefined, sparse: true,
    });
    expect(comparison.evidence).toEqual([]);
  });

  it("excludes foreign-currency evidence without treating it as missing work", () => {
    const comparison = packageRateComparison({
      sourceOfferIds: ["euro"], offers: [offer({ id: "euro", currency: "EUR", jobId: "job-eur" })],
      allClientRates: [rate("EUR", "job-eur", 800_000, 90)], currency: "CZK", priceMinor: 2_000_000,
    });
    expect(comparison).toMatchObject({ excludedCurrencyCount: 1, missingWorkCount: 0, evidence: [], realizedNetHourlyMinor: undefined, proposedHourlyMinor: undefined });
  });
});
