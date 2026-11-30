/** Target allocation and rebalancing math. Pure logic; `rebalanceState.ts` persists the targets. */

export type TargetKind = "symbol" | "class";

export interface AllocationTarget {
  id: string;
  /** "symbol" pins one instrument (e.g. `AAPL`); "class" pins an asset class (e.g. `etf`). */
  kind: TargetKind;
  /** Instrument id or `AssetClass`. */
  key: string;
  /** Share of the portfolio this bucket should hold, 0 to 1. */
  weight: number;
}

export interface BucketValue {
  /** The target's `key`, or the raw bucket name for untargeted holdings. */
  key: string;
  /** Current value in the base currency. */
  valueCzk: number;
}

export interface DriftRow {
  key: string;
  kind: TargetKind | "other";
  valueCzk: number;
  /** Share of the priced portfolio, 0 to 1. */
  current: number;
  target: number;
  /** `current - target`, in percentage points. */
  drift: number;
  /** True when `|drift|` exceeds the threshold (also in percentage points). */
  offTarget: boolean;
}

export interface DeltaRow extends DriftRow {
  /** Signed crown amount to buy (positive) or sell (negative) to hit the target. */
  deltaCzk: number;
  targetCzk: number;
}

export interface CashSlice {
  key: string;
  /** Share of the inflow this bucket should receive, 0 to 1. */
  share: number;
  amountCzk: number;
}

export const MAX_TARGETS = 40;
export const DEFAULT_DRIFT_THRESHOLD_PCT = 5;

const cleanKey = (k: unknown): string | null =>
  typeof k === "string" && k.trim() ? k.trim().slice(0, 40) : null;

const cleanWeight = (w: unknown): number | null =>
  typeof w === "number" && Number.isFinite(w) ? Math.min(1, Math.max(0, w)) : null;

/** Keeps valid targets, drops duplicates on (kind, key), caps at `MAX_TARGETS`. */
export function cleanTargets(value: unknown): AllocationTarget[] {
  if (!Array.isArray(value)) return [];
  const out: AllocationTarget[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== "object") continue;
    const x = raw as Record<string, unknown>;
    const kind = x.kind === "symbol" || x.kind === "class" ? x.kind : null;
    const key = cleanKey(x.key);
    const weight = cleanWeight(x.weight);
    if (!kind || !key || weight === null) continue;
    if (out.some((o) => o.kind === kind && o.key === key)) continue;
    out.push({
      id: typeof x.id === "string" && x.id ? x.id.slice(0, 40) : `${kind}:${key}`,
      kind,
      key,
      weight,
    });
    if (out.length >= MAX_TARGETS) break;
  }
  return out;
}

/** Rescales weights so they sum to 1; leaves an empty or all-zero list untouched. */
export function normalizeTargets(targets: AllocationTarget[]): AllocationTarget[] {
  const total = targets.reduce((n, x) => n + x.weight, 0);
  if (total <= 0 || Math.abs(total - 1) < 1e-9) return targets;
  return targets.map((x) => ({ ...x, weight: x.weight / total }));
}

/** Weight not covered by any target — shown as the "other" bucket, always acceptable. */
export function untargetedWeight(targets: AllocationTarget[]): number {
  return Math.max(0, 1 - targets.reduce((n, x) => n + x.weight, 0));
}

/**
 * Compares current bucket values with the targets.
 * `values` must already be grouped the way targets address them: one entry per
 * target key, plus optionally a `"__other__"` entry for the rest.
 */
export function driftRows(values: BucketValue[], targets: AllocationTarget[], thresholdPct: number = DEFAULT_DRIFT_THRESHOLD_PCT): DriftRow[] {
  const total = values.reduce((n, v) => n + Math.max(0, v.valueCzk), 0);
  const byKey = new Map(values.map((v) => [v.key, Math.max(0, v.valueCzk)]));
  const rows: DriftRow[] = targets.map((t) => {
    const valueCzk = byKey.get(t.key) ?? 0;
    const current = total > 0 ? valueCzk / total : 0;
    const drift = (current - t.weight) * 100;
    return { key: t.key, kind: t.kind, valueCzk, current, target: t.weight, drift, offTarget: Math.abs(drift) > thresholdPct };
  });
  const targeted = targets.reduce((n, t) => n + (byKey.get(t.key) ?? 0), 0);
  const otherValue = Math.max(0, total - targeted);
  const otherTarget = untargetedWeight(targets);
  const otherCurrent = total > 0 ? otherValue / total : 0;
  const otherDrift = (otherCurrent - otherTarget) * 100;
  rows.push({ key: "__other__", kind: "other", valueCzk: otherValue, current: otherCurrent, target: otherTarget, drift: otherDrift, offTarget: false });
  return rows.sort((a, b) => Math.abs(b.drift) - Math.abs(a.drift));
}

/** Buy/sell amounts per bucket that bring the portfolio to target at current prices. */
export function rebalanceDeltas(values: BucketValue[], targets: AllocationTarget[], thresholdPct?: number): DeltaRow[] {
  const total = values.reduce((n, v) => n + Math.max(0, v.valueCzk), 0);
  return driftRows(values, targets, thresholdPct).map((r) => ({
    ...r,
    targetCzk: r.target * total,
    deltaCzk: r.target * total - r.valueCzk,
  }));
}

/**
 * Splits a cash inflow across buckets to minimize drift without selling.
 * Each bucket gets what it needs to reach its post-inflow target; any remainder
 * (over-target buckets can't receive cash back) is split by target weight.
 */
export function allocateInflow(values: BucketValue[], targets: AllocationTarget[], cashCzk: number): CashSlice[] {
  const total = values.reduce((n, v) => n + Math.max(0, v.valueCzk), 0);
  if (!(cashCzk > 0) || targets.length === 0) return [];
  const byKey = new Map(values.map((v) => [v.key, Math.max(0, v.valueCzk)]));
  const after = total + cashCzk;
  // Deficit of each bucket against its target share of the post-inflow total.
  const deficits = new Map<string, number>();
  let deficitSum = 0;
  for (const t of targets) {
    const d = Math.max(0, t.weight * after - (byKey.get(t.key) ?? 0));
    deficits.set(t.key, d);
    deficitSum += d;
  }
  const out: CashSlice[] = [];
  let assigned = 0;
  if (deficitSum > 0) {
    for (const t of targets) {
      const d = deficits.get(t.key) ?? 0;
      if (d <= 0) continue;
      // A bucket can absorb at most its deficit; scale down when deficits exceed the cash.
      const amount = deficitSum <= cashCzk ? d : (d / deficitSum) * cashCzk;
      assigned += amount;
      out.push({ key: t.key, share: amount / cashCzk, amountCzk: amount });
    }
  }
  const leftover = cashCzk - assigned;
  if (leftover > 1e-9) {
    // Split what's left by target weight so relative drift stays minimal.
    const weightSum = targets.reduce((n, t) => n + t.weight, 0) || 1;
    for (const t of targets) {
      const add = (t.weight / weightSum) * leftover;
      const row = out.find((o) => o.key === t.key);
      if (row) row.amountCzk += add;
      else out.push({ key: t.key, share: 0, amountCzk: add });
    }
  }
  const cash = cashCzk;
  for (const o of out) o.share = o.amountCzk / cash;
  return out.sort((a, b) => b.amountCzk - a.amountCzk);
}

/** Total drift score: sum of |drift| in percentage points, for a headline metric. */
export function totalDrift(rows: DriftRow[]): number {
  return rows.reduce((n, r) => n + Math.abs(r.drift), 0);
}
