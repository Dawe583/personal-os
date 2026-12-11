import { activeContracts, uncontractedJobs as findUncontractedJobs, type Contract } from "./contracts";
import { addDays } from "./dates";
import { jobBudget } from "./jobs";
import { offerStage, offerTotals } from "./offers";
import { entryAmount, unbilled } from "./time";
import type { AppData, Offer } from "./types";

/** The evidence the Expert surface reads. It is derived only; nothing here is persisted separately. */
export type ExpertData = Pick<AppData, "offers" | "jobs" | "contracts" | "timeEntries" | "budget">;

export interface ExpertCurrencyMetrics {
  currency: string;
  monthlyRecurringMinor: number;
  annualRecurringMinor: number;
  pipelineMinor: number;
  weightedPipelineMinor: number;
  effectiveHourlyMinor?: number;
  completedJobs: number;
  unbilledMinor: number;
  unbilledMinutes: number;
}

export interface ExpertPattern {
  key: string;
  label: string;
  currency: string;
  offerCount: number;
  clientCount: number;
  averageMinutes: number;
  averageRateMinor: number;
  suggestedPackageMinor: number;
  evidence: string[];
}

export type ExpertMoveKind = "follow_up" | "bill_time" | "productize" | "contract_coverage" | "recurring_gap" | "rate_evidence" | "pipeline_gap" | "renewal" | "month_close" | "rate_raise";

export interface ExpertMove {
  kind: ExpertMoveKind;
  href: string;
  count?: number;
  patternKey?: string;
  currency?: string;
}

export interface ExpertClientRate {
  client: string;
  currency: string;
  effectiveHourlyMinor: number;
  completedJobs: number;
  minutes: number;
  /** Source jobs used to calculate this rate, kept local with the source data. */
  evidence: { id: string; title: string; netMinor: number; minutes: number }[];
}

export interface ExpertSnapshot {
  metrics: ExpertCurrencyMetrics[];
  primaryCurrency?: string;
  winRate?: number;
  decidedOffers: number;
  openOffers: number;
  sentOffers: number;
  followUps: number;
  uncontractedJobs: number;
  missingCostOffers: number;
  missingJobRates: number;
  patterns: ExpertPattern[];
  /** All completed-client rates for local comparison tools; the page shows only the top five. */
  allClientRates: ExpertClientRate[];
  clientRates: ExpertClientRate[];
  moves: ExpertMove[];
}

const OPEN_WEIGHT = 0.25;
const SENT_WEIGHT = 0.6;
const EXPIRED_WEIGHT = 0.15;
const FOLLOW_UP_DAYS = 7;

const metric = (map: Map<string, ExpertCurrencyMetrics>, currency: string) => {
  let row = map.get(currency);
  if (!row) {
    row = { currency, monthlyRecurringMinor: 0, annualRecurringMinor: 0, pipelineMinor: 0, weightedPipelineMinor: 0, completedJobs: 0, unbilledMinor: 0, unbilledMinutes: 0 };
    map.set(currency, row);
  }
  return row;
};

/** Monthly-equivalent recurring income explicitly represented by a live contract. */
export function contractMonthlyRecurringMinor(contract: Contract): number | undefined {
  if (contract.status !== "active" && contract.status !== "signed") return undefined;
  if (contract.retainer) {
    const factor = contract.retainer.every === "weekly" ? 52 / 12 : contract.retainer.every === "biweekly" ? 26 / 12 : 1;
    return Math.round(contract.retainer.amountMinor * factor);
  }
  if (contract.valueKind === "monthly") return contract.valueMinor;
  return undefined;
}

function pipelineWeight(offer: Offer, today: string): number {
  const stage = offerStage(offer, today);
  if (stage === "sent") return SENT_WEIGHT;
  if (stage === "expired") return EXPIRED_WEIGHT;
  if (offer.status === "open") return OPEN_WEIGHT;
  return 0;
}

/** Approved offers containing the repeated service a pattern was built from. */
export function patternOffers(offers: Offer[], pattern: ExpertPattern): Offer[] {
  return offers.filter((offer) => offer.status === "approved" && offer.work.some((item) => normalizeService(item.title) === pattern.key));
}

/** Round a package guess to two significant digits so it reads like a deliberate price. */
export function roundPackageMinor(minor: number): number {
  if (!Number.isFinite(minor) || minor <= 0) return 0;
  const digits = Math.floor(Math.log10(minor));
  const step = 10 ** Math.max(0, digits - 1);
  return Math.round(minor / step) * step;
}

export const normalizeService = (title: string) => title
  .normalize("NFKD")
  .replace(/\p{M}/gu, "")
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, " ")
  .trim();

const GENERIC_SERVICES = new Set([
  "analysis", "consultation", "design", "development", "implementation", "support", "testing", "web", "website", "work",
  "analyza", "implementace", "konzultace", "navrh", "prace", "podpora", "testovani", "vyvoj", "web",
]);

/** Repeated priced work items across live pipeline and won work — candidates for a productized service. */
export function servicePatterns(offers: Offer[], limit = 5): ExpertPattern[] {
  type Group = ExpertPattern & { occurrences: number; minutesTotal: number; ratedMinutes: number; offerIds: Set<string>; clients: Set<string>; labels: Map<string, number> };
  const groups = new Map<string, Group>();
  for (const offer of offers) {
    if (offer.status === "declined") continue;
    const seenInOffer = new Set<string>();
    for (const item of offer.work) {
      const key = normalizeService(item.title);
      if (!key || GENERIC_SERVICES.has(key)) continue;
      const groupKey = `${offer.currency}:${key}`;
      let group = groups.get(groupKey);
      if (!group) {
        group = { key, label: item.title.trim(), currency: offer.currency, offerCount: 0, clientCount: 0, averageMinutes: 0, averageRateMinor: 0, suggestedPackageMinor: 0, evidence: [], occurrences: 0, minutesTotal: 0, ratedMinutes: 0, offerIds: new Set(), clients: new Set(), labels: new Map() };
        groups.set(groupKey, group);
      }
      group.occurrences += 1;
      group.minutesTotal += item.minutes;
      group.ratedMinutes += item.minutes;
      group.averageRateMinor += item.minutes * item.rateMinor;
      group.labels.set(item.title.trim(), (group.labels.get(item.title.trim()) ?? 0) + 1);
      if (!seenInOffer.has(groupKey)) {
        group.offerIds.add(offer.id);
        group.clients.add(offer.client);
        if (group.evidence.length < 3 && !group.evidence.includes(offer.title)) group.evidence.push(offer.title);
        seenInOffer.add(groupKey);
      }
    }
  }
  return [...groups.values()]
    .map((group) => {
      const averageMinutes = Math.round(group.minutesTotal / Math.max(1, group.occurrences));
      const averageRateMinor = group.ratedMinutes ? Math.round(group.averageRateMinor / group.ratedMinutes) : 0;
      const label = [...group.labels.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? group.label;
      return {
        key: group.key,
        label,
        currency: group.currency,
        offerCount: group.offerIds.size,
        clientCount: group.clients.size,
        averageMinutes,
        averageRateMinor,
        suggestedPackageMinor: roundPackageMinor(Math.round(averageMinutes * averageRateMinor / 60 * 1.15)),
        evidence: group.evidence,
      };
    })
    .filter((group) => group.offerCount >= 2)
    .sort((a, b) => b.clientCount - a.clientCount || b.offerCount - a.offerCount || b.suggestedPackageMinor - a.suggestedPackageMinor)
    .slice(0, limit);
}

/** A source-linked operating picture for a one-person expert business. */
export function expertSnapshot(data: ExpertData, today: string): ExpertSnapshot {
  const byCurrency = new Map<string, ExpertCurrencyMetrics>();

  for (const contract of activeContracts(data)) {
    const monthly = contractMonthlyRecurringMinor(contract);
    if (!monthly || !contract.currency) continue;
    const row = metric(byCurrency, contract.currency);
    row.monthlyRecurringMinor += monthly;
    row.annualRecurringMinor += monthly * 12;
  }

  let openOffers = 0;
  let sentOffers = 0;
  let followUps = 0;
  let missingCostOffers = 0;
  for (const offer of data.offers) {
    if (offer.status !== "open" && offer.status !== "sent") continue;
    if (offer.status === "open") openOffers++;
    if (offer.status === "sent") sentOffers++;
    if (offer.status === "sent" && offer.sentAt && addDays(offer.sentAt.slice(0, 10), FOLLOW_UP_DAYS) <= today && offerStage(offer, today) !== "expired") followUps++;
    if (offer.work.length > 0 && offer.costRateMinor === undefined) missingCostOffers++;
    const totals = offerTotals(offer);
    const weight = pipelineWeight(offer, today);
    if (!weight || !totals.priceMinor) continue;
    const row = metric(byCurrency, offer.currency);
    row.pipelineMinor += totals.priceMinor;
    row.weightedPipelineMinor += Math.round(totals.priceMinor * weight);
  }

  const approved = data.offers.filter((offer) => offer.status === "approved").length;
  const declined = data.offers.filter((offer) => offer.status === "declined").length;
  const decidedOffers = approved + declined;

  const effective = new Map<string, { netMinor: number; minutes: number; jobs: number }>();
  let missingJobRates = 0;
  for (const job of data.jobs) {
    if (job.status === "active" && job.costRateMinor === undefined) missingJobRates++;
    if (job.status !== "completed") continue;
    const budget = jobBudget(job);
    if (!budget.actualMinutes) continue;
    const row = effective.get(job.currency) ?? { netMinor: 0, minutes: 0, jobs: 0 };
    row.netMinor += budget.priceMinor - job.directCostMinor;
    row.minutes += budget.actualMinutes;
    row.jobs++;
    effective.set(job.currency, row);
  }
  for (const [currency, row] of effective) {
    const target = metric(byCurrency, currency);
    target.completedJobs = row.jobs;
    target.effectiveHourlyMinor = Math.round(row.netMinor * 60 / row.minutes);
  }

  const jobsById = new Map(data.jobs.map((job) => [job.id, job]));
  for (const entry of unbilled(data.timeEntries)) {
    const job = entry.jobId ? jobsById.get(entry.jobId) : undefined;
    const currency = entry.currency ?? job?.currency ?? data.budget.currency;
    const row = metric(byCurrency, currency);
    row.unbilledMinutes += entry.minutes;
    row.unbilledMinor += entryAmount(entry) ?? 0;
  }

  const clientRows = new Map<string, ExpertClientRate & { netMinor: number }>();
  for (const job of data.jobs) {
    if (job.status !== "completed" || !job.client.trim()) continue;
    const budget = jobBudget(job);
    if (!budget.actualMinutes) continue;
    const key = `${job.currency}:${job.client.trim().toLowerCase()}`;
    const jobNetMinor = budget.priceMinor - job.directCostMinor;
    const row = clientRows.get(key) ?? { client: job.client.trim(), currency: job.currency, effectiveHourlyMinor: 0, completedJobs: 0, minutes: 0, netMinor: 0, evidence: [] };
    row.netMinor += jobNetMinor;
    row.minutes += budget.actualMinutes;
    row.completedJobs++;
    row.evidence.push({ id: job.id, title: job.title, netMinor: jobNetMinor, minutes: budget.actualMinutes });
    clientRows.set(key, row);
  }
  const allClientRates = [...clientRows.values()]
    .map(({ netMinor, ...row }) => ({ ...row, effectiveHourlyMinor: Math.round(netMinor * 60 / row.minutes) }))
    .sort((a, b) => b.effectiveHourlyMinor - a.effectiveHourlyMinor);
  const clientRates = allClientRates.slice(0, 5);

  const metrics = [...byCurrency.values()].sort((a, b) => (a.currency === data.budget.currency ? -1 : b.currency === data.budget.currency ? 1 : a.currency.localeCompare(b.currency)));
  const primaryCurrency = metrics.find((row) => row.monthlyRecurringMinor || row.pipelineMinor || row.effectiveHourlyMinor !== undefined || row.unbilledMinutes)?.currency;
  const uncontracted = findUncontractedJobs(data).length;
  const patterns = servicePatterns(data.offers);
  const moves: ExpertMove[] = [];
  const sameCurrency = clientRates.filter((row) => row.currency === clientRates[0]?.currency && row.minutes >= 120);
  if (sameCurrency.length >= 2) {
    const best = sameCurrency[0].effectiveHourlyMinor;
    const worst = sameCurrency[sameCurrency.length - 1];
    if (best > 0 && worst.effectiveHourlyMinor > 0 && worst.effectiveHourlyMinor < best * 0.7) {
      moves.push({ kind: "rate_raise", href: "/expert", currency: worst.currency, patternKey: worst.client });
    }
  }
  if (followUps) moves.push({ kind: "follow_up", href: "/offers", count: followUps });
  const unbilledCurrency = metrics.find((row) => row.unbilledMinutes > 0);
  if (unbilledCurrency) moves.push({ kind: "bill_time", href: "/time", count: Math.round(unbilledCurrency.unbilledMinutes / 60), currency: unbilledCurrency.currency });
  if (patterns[0]) moves.push({ kind: "productize", href: "/packages", patternKey: patterns[0].key, currency: patterns[0].currency });
  const notices = activeContracts(data).filter((contract) => {
    if (!contract.endsOn) return false;
    const horizon = contract.autoRenew && contract.noticeDays ? addDays(contract.endsOn, -contract.noticeDays) : contract.endsOn;
    return horizon <= addDays(today, 30) && horizon >= today;
  }).length;
  if (notices) moves.push({ kind: "renewal", href: "/contracts", count: notices });
  if (data.jobs.some((job) => job.status === "completed") && followUps === 0) moves.push({ kind: "month_close", href: "/monthly-close" });
  if (uncontracted) moves.push({ kind: "contract_coverage", href: "/contracts", count: uncontracted });
  const hasRecurring = metrics.some((row) => row.monthlyRecurringMinor > 0);
  if (!hasRecurring && (approved > 0 || data.jobs.length > 0)) moves.push({ kind: "recurring_gap", href: "/contracts" });
  if (missingCostOffers + missingJobRates) moves.push({ kind: "rate_evidence", href: missingJobRates ? "/jobs" : "/offers", count: missingCostOffers + missingJobRates });
  if (!openOffers && !sentOffers && (data.jobs.length > 0 || approved > 0)) moves.push({ kind: "pipeline_gap", href: "/offers" });

  return {
    metrics,
    primaryCurrency,
    winRate: decidedOffers ? approved / decidedOffers : undefined,
    decidedOffers,
    openOffers,
    sentOffers,
    followUps,
    uncontractedJobs: uncontracted,
    missingCostOffers,
    missingJobRates,
    patterns,
    allClientRates,
    clientRates,
    moves,
  };
}
