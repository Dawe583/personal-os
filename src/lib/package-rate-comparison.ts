import type { ExpertClientRate } from "./expert";
import type { Offer } from "./types";

export interface PackageRateComparisonInput {
  sourceOfferIds: readonly string[];
  offers: readonly Offer[];
  allClientRates: readonly ExpertClientRate[];
  currency: string;
  priceMinor: number;
  priceFloorMinor?: number;
}

export interface PackageRateEvidence {
  id: string;
  title: string;
  netMinor: number;
  minutes: number;
}

export interface PackageRateComparison {
  sourceOfferCount: number;
  linkedJobCount: number;
  evidence: PackageRateEvidence[];
  excludedCurrencyCount: number;
  missingWorkCount: number;
  totalMinutes: number;
  realizedNetHourlyMinor?: number;
  medianMinutes?: number;
  proposedHourlyMinor?: number;
  floorHourlyMinor?: number;
  sparse: boolean;
}

function median(values: number[]): number | undefined {
  if (!values.length) return undefined;
  values.sort((a, b) => a - b);
  const middle = Math.floor(values.length / 2);
  return values.length % 2 ? values[middle] : (values[middle - 1] + values[middle]) / 2;
}

function hourlyEquivalent(priceMinor: number | undefined, minutes: number | undefined): number | undefined {
  if (priceMinor === undefined || minutes === undefined || minutes <= 0) return undefined;
  return Math.round(priceMinor * 60 / minutes);
}

/**
 * Compare a package only with completed jobs that came from its source offers.
 * Prices are shown as an hourly equivalent at the median logged duration;
 * realized net/hour is weighted by each comparable job's logged minutes.
 */
export function packageRateComparison(input: PackageRateComparisonInput): PackageRateComparison {
  const sourceIds = new Set(input.sourceOfferIds);
  const sourceOffers = input.offers.filter((offer) => sourceIds.has(offer.id) && offer.status === "approved");
  const linkedJobIds = new Set(sourceOffers.flatMap((offer) => offer.jobId ? [offer.jobId] : []));
  const evidenceByJobId = new Map<string, { currency: string; evidence: PackageRateEvidence }>();
  for (const rate of input.allClientRates) for (const evidence of rate.evidence) {
    evidenceByJobId.set(evidence.id, { currency: rate.currency, evidence });
  }

  const evidence: PackageRateEvidence[] = [];
  let excludedCurrencyCount = 0;
  let missingWorkCount = 0;
  for (const id of linkedJobIds) {
    const row = evidenceByJobId.get(id);
    if (!row) { missingWorkCount++; continue; }
    if (row.currency !== input.currency) { excludedCurrencyCount++; continue; }
    evidence.push(row.evidence);
  }

  const totalMinutes = evidence.reduce((sum, row) => sum + row.minutes, 0);
  const netMinor = evidence.reduce((sum, row) => sum + row.netMinor, 0);
  const medianMinutes = median(evidence.map((row) => row.minutes));
  const proposedHourlyMinor = hourlyEquivalent(input.priceMinor, medianMinutes);
  const floorHourlyMinor = hourlyEquivalent(input.priceFloorMinor, medianMinutes);

  return {
    sourceOfferCount: sourceOffers.length,
    linkedJobCount: linkedJobIds.size,
    evidence,
    excludedCurrencyCount,
    missingWorkCount,
    totalMinutes,
    realizedNetHourlyMinor: totalMinutes > 0 ? Math.round(netMinor * 60 / totalMinutes) : undefined,
    medianMinutes,
    proposedHourlyMinor,
    floorHourlyMinor,
    sparse: evidence.length < 3,
  };
}
