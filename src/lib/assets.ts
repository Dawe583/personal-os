import { addDays, addMonthsClamped, diffDays, dayKey } from "./dates";
import { JOB_CURRENCIES, jobBudget, realJobDay } from "./jobs";
import type { CashEvent } from "./cashflow";
import type { TaxRules } from "./taxes/types";
import type { DayKey, ID, Job } from "./types";

export const MAX_ASSETS = 500;
export const MAX_ASSET_DOCS = 50;
export const MAX_ASSET_SHARES = 50;
/** Warranty and insurance ends this many days ahead surface in reminders and Today. */
export const ASSET_NOTICE_DAYS = 14;

export const ASSET_CATEGORIES = ["computer", "camera", "audio", "lighting", "vehicle", "furniture", "software", "other"] as const;
export type AssetCategory = (typeof ASSET_CATEGORIES)[number];

export interface Asset {
  id: ID;
  name: string;
  category: AssetCategory;
  purchasedOn: DayKey;
  priceMinor: number;
  currency: string;
  supplier?: string;
  serial?: string;
  warrantyUntil?: DayKey;
  insurance?: { provider: string; policy?: string; until?: DayKey; docId?: ID };
  docIds: ID[];
  financing?: { type: "lease" | "loan"; instalmentMinor: number; every: "monthly" | "quarterly"; firstOn: DayKey; count: number; residualMinor?: number };
  depreciation?: { method: "straight" | "accelerated"; group: number; startYear: number };
  jobShares: { jobId: ID; percent: number }[];
  disposedOn?: DayKey;
  disposalMinor?: number;
  createdAt: string;
  updatedAt: string;
}

const MAX_MONEY = 100_000_000_000;
const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown, max = 2000): v is string => typeof v === "string" && v.length <= max && !v.includes("\0");
const filled = (v: unknown, max = 200): v is string => text(v, max) && !!v.trim();
const integer = (v: unknown, max: number): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0 && v <= max;
const timestamp = (v: unknown): v is string => typeof v === "string" && realJobDay(v.slice(0, 10)) && Number.isFinite(Date.parse(v));
const optional = (v: unknown, check: (v: unknown) => boolean) => v === undefined || check(v);
const money = (v: unknown): v is number => integer(v, MAX_MONEY);
const ids = (v: unknown, max: number): v is ID[] => Array.isArray(v) && v.length <= max && v.every((s) => filled(s, 100)) && new Set(v).size === v.length;

/** Shared boundary for backups and store actions. */
export function validAsset(v: unknown): v is Asset {
  if (!obj(v)) return false;
  const f = v.financing;
  const financing = f === undefined || (obj(f) && (f.type === "lease" || f.type === "loan")
    && money(f.instalmentMinor) && f.instalmentMinor > 0 && (f.every === "monthly" || f.every === "quarterly")
    && realJobDay(f.firstOn) && integer(f.count, 600) && f.count > 0 && optional(f.residualMinor, money));
  const i = v.insurance;
  const insurance = i === undefined || (obj(i) && filled(i.provider) && optional(i.policy, (s) => text(s, 100)) && optional(i.until, realJobDay) && optional(i.docId, (s) => filled(s, 100)));
  const d = v.depreciation;
  const depreciation = d === undefined || (obj(d) && (d.method === "straight" || d.method === "accelerated") && integer(d.group, 6) && d.group >= 1 && integer(d.startYear, 3000) && d.startYear >= 1900);
  const disposed = v.disposedOn === undefined ? v.disposalMinor === undefined
    : realJobDay(v.disposedOn) && optional(v.disposalMinor, money) && v.disposedOn >= (v.purchasedOn as string);
  return filled(v.id, 100) && filled(v.name) && ASSET_CATEGORIES.includes(v.category as AssetCategory)
    && realJobDay(v.purchasedOn) && money(v.priceMinor) && v.priceMinor > 0
    && JOB_CURRENCIES.includes(v.currency as typeof JOB_CURRENCIES[number])
    && optional(v.supplier, (s) => text(s, 200)) && optional(v.serial, (s) => text(s, 100))
    && optional(v.warrantyUntil, realJobDay) && insurance && financing && depreciation && disposed
    && ids(v.docIds, MAX_ASSET_DOCS)
    && Array.isArray(v.jobShares) && v.jobShares.length <= MAX_ASSET_SHARES
    && v.jobShares.every((s: unknown) => obj(s) && filled(s.jobId, 100) && integer(s.percent, 100) && s.percent > 0)
    && new Set((v.jobShares as { jobId: string }[]).map((s) => s.jobId)).size === (v.jobShares as unknown[]).length
    && timestamp(v.createdAt) && timestamp(v.updatedAt);
}

/** Total cost of ownership: purchase price plus every financing charge and the residual. */
export function assetTotalCost(asset: Asset): number {
  if (!asset.financing) return asset.priceMinor;
  return asset.priceMinor + asset.financing.instalmentMinor * asset.financing.count + (asset.financing.residualMinor ?? 0);
}

export interface AssetCharge { id: string; date: DayKey; amountMinor: number; kind: "purchase" | "instalment" | "residual"; index?: number }

/** Every dated charge: the purchase itself, each instalment and the residual with the last one. */
export function assetCharges(asset: Asset): AssetCharge[] {
  const rows: AssetCharge[] = [{ id: `${asset.purchasedOn}:purchase`, date: asset.purchasedOn, amountMinor: asset.priceMinor, kind: "purchase" }];
  const f = asset.financing;
  if (f) {
    const step = f.every === "monthly" ? 1 : 3;
    for (let i = 0; i < f.count; i++) { const date = addMonthsClamped(f.firstOn, i * step); rows.push({ id: `${date}:instalment`, date, amountMinor: f.instalmentMinor, kind: "instalment", index: i }); }
    if (f.residualMinor) { const date = addMonthsClamped(f.firstOn, (f.count - 1) * step); rows.push({ id: `${date}:residual`, date, amountMinor: f.residualMinor, kind: "residual" }); }
  }
  return rows.sort((a, b) => a.date.localeCompare(b.date));
}

/** Dated payments plus the balance still owed after `today`. */
export function instalments(asset: Asset, today: DayKey) {
  const charges = assetCharges(asset).filter((c) => c.kind !== "purchase");
  const due = charges.filter((c) => c.date <= today);
  const total = charges.reduce((sum, c) => sum + c.amountMinor, 0);
  return { charges, paidCount: due.length, paidMinor: due.reduce((sum, c) => sum + c.amountMinor, 0), remainingMinor: total - due.reduce((sum, c) => sum + c.amountMinor, 0), totalMinor: total };
}

export interface BookValueYear { year: number; depreciationMinor: number; bookValueMinor: number }

/**
 * Tax depreciation schedule (§30–32 ZDP): straight-line by group rates,
 * accelerated by group coefficients. Returns undefined without rules for
 * the start year or an unknown group — nothing is guessed.
 */
export function bookValue(asset: Asset, rules: TaxRules | undefined): { schedule: BookValueYear[]; belowThreshold: boolean } | undefined {
  const d = asset.depreciation;
  if (!d || !rules?.depreciation || asset.currency !== "CZK") return undefined;
  const group = rules.depreciation.groups.find((g) => g.group === d.group);
  if (!group) return undefined;
  if (asset.priceMinor <= rules.depreciation.thresholdMinor) return { schedule: [], belowThreshold: true };
  const schedule: BookValueYear[] = [];
  let residual = asset.priceMinor;
  for (let i = 0; residual > 0 && (d.method === "straight" ? i < group.years : i < group.acceleratedNextCoeff); i++) {
    let amount: number;
    if (d.method === "straight") {
      // The final year takes whatever is left: rounding each year's rate to
      // whole minor units can otherwise strand a few haléře on the books
      // after the group's last year, so the asset never fully depreciates.
      amount = i === group.years - 1 ? residual
        : Math.round(asset.priceMinor * (i === 0 ? group.straightFirstRate : group.straightRate) / 100);
    } else if (i === 0) {
      amount = Math.round(asset.priceMinor / group.acceleratedFirstCoeff);
    } else {
      // 2 × zůstatková cena / (koeficient pro další roky − počet již odepsaných let)
      amount = Math.round(2 * residual / (group.acceleratedNextCoeff - i));
    }
    amount = Math.min(amount, residual);
    residual -= amount;
    schedule.push({ year: d.startYear + i, depreciationMinor: amount, bookValueMinor: residual });
  }
  return { schedule, belowThreshold: false };
}

export interface AssetReturn {
  costMinor: number;
  recoveredMinor: number;
  percent: number;
  /** Linked jobs whose margin is unknown; their share counts as unknown, not zero. */
  unknownShares: { jobId: ID; percent: number }[];
  /** Projected month the recovered share covers the cost, when it can be estimated. */
  paybackOn?: DayKey;
}

/** How much of the cost the linked jobs' margin has covered, and the projected payback month. */
export function assetReturn(asset: Asset, jobs: Job[], today: DayKey = dayKey()): AssetReturn {
  const costMinor = assetTotalCost(asset);
  const unknownShares: AssetReturn["unknownShares"] = [];
  let recovered = 0;
  let oldestStart: DayKey | undefined;
  for (const share of asset.jobShares) {
    const job = jobs.find((j) => j.id === share.jobId);
    if (!job || job.currency !== asset.currency) { unknownShares.push(share); continue; }
    const margin = jobBudget(job).marginMinor;
    if (margin === undefined) { unknownShares.push(share); continue; }
    recovered += Math.round(margin * share.percent / 100);
    const start = job.createdAt.slice(0, 10);
    if (!oldestStart || start < oldestStart) oldestStart = start;
  }
  const percent = costMinor > 0 ? recovered / costMinor * 100 : 0;
  const missing = costMinor - recovered;
  let paybackOn: DayKey | undefined;
  if (missing > 0 && unknownShares.length === 0 && oldestStart && recovered > 0) {
    const months = Math.max(1, diffDays(today, oldestStart) / 30.44);
    const monthly = recovered / months;
    const needed = Math.ceil(missing / monthly);
    if (needed <= 1200) paybackOn = `${addMonthsClamped(today, needed).slice(0, 7)}-01`;
  }
  return { costMinor, recoveredMinor: recovered, percent, unknownShares, paybackOn };
}

/** Cashflow outlook: every unpaid future instalment counts as an expense. */
export function assetEvents(assets: Asset[], today: DayKey): CashEvent[] {
  // Only charges of the current month onward: older ones are sunk cost inside the
  // opening balance, and a booked charge's transaction never reaches the baseline
  // (forecast uses prior months only), so every scheduled charge counts exactly once.
  const start = `${today.slice(0, 7)}-01`;
  const events: CashEvent[] = [];
  for (const asset of assets) {
    for (const charge of assetCharges(asset)) {
      if (charge.date >= start) events.push({ date: charge.date, amountMinor: -charge.amountMinor, source: "asset", id: `${asset.id}:${charge.date}` });
    }
  }
  return events;
}

export interface AssetExpiry { asset: Asset; kind: "warranty" | "insurance"; until: DayKey }

/** Warranty and insurance ends within `days` of `today`, most urgent first. */
export function assetExpiries(assets: Asset[], today: DayKey, days = ASSET_NOTICE_DAYS): AssetExpiry[] {
  const horizon = addDays(today, days);
  const rows: AssetExpiry[] = [];
  for (const asset of assets) {
    if (asset.disposedOn) continue;
    if (asset.warrantyUntil && asset.warrantyUntil <= horizon) rows.push({ asset, kind: "warranty", until: asset.warrantyUntil });
    if (asset.insurance?.until && asset.insurance.until <= horizon) rows.push({ asset, kind: "insurance", until: asset.insurance.until });
  }
  return rows.sort((a, b) => a.until.localeCompare(b.until) || a.asset.name.localeCompare(b.asset.name));
}

/** The budget transaction a charge books; `isAssetChargeBooked` finds it again so a charge is booked once. */
export function assetTransaction(asset: Asset, charge: Pick<AssetCharge, "id" | "date" | "amountMinor">, createdAt: string) {
  return { date: charge.date, amount: -charge.amountMinor / 100, description: asset.name, assetId: asset.id, chargeId: charge.id, createdAt };
}

export function isAssetChargeBooked(asset: Asset, charge: Pick<AssetCharge, "id" | "date" | "amountMinor">, transactions: { assetId?: ID; chargeId?: string; date?: string; amount?: number }[]): boolean {
  return transactions.some((t) => t.assetId === asset.id && (t.chargeId === charge.id
    || (t.chargeId == null && t.date === charge.date && Math.round(-(t.amount ?? 0) * 100) === charge.amountMinor)));
}
