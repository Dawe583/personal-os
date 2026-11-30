"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { uid } from "@/lib/utils";
import { cleanTargets, DEFAULT_DRIFT_THRESHOLD_PCT, MAX_TARGETS, normalizeTargets, type AllocationTarget, type TargetKind } from "./rebalance";

export const REBALANCE_KEY = "personal-os:finance:rebalance:v1";

interface RebalanceState {
  targets: AllocationTarget[];
  /** |drift| in percentage points that marks a bucket as off-target. */
  driftThresholdPct: number;
  /** Adds or replaces the target for (kind, key). Returns false when invalid or full. */
  setTarget: (kind: TargetKind, key: string, weight: number) => boolean;
  removeTarget: (kind: TargetKind, key: string) => void;
  setThreshold: (pct: number) => void;
  /** Rescales every target so weights sum to 100 %. */
  normalize: () => void;
}

/** Allocation targets and the drift threshold — one localStorage record, never leaves the device. */
export const useRebalance = create<RebalanceState>()(
  persist(
    (set, get) => ({
      targets: [],
      driftThresholdPct: DEFAULT_DRIFT_THRESHOLD_PCT,
      setTarget: (kind, key, weight) => {
        if (!Number.isFinite(weight) || weight < 0 || weight > 1 || !key.trim()) return false;
        const targets = get().targets;
        const clean = cleanTargets([...targets.filter((t) => !(t.kind === kind && t.key === key)), { id: `${kind}:${key}-${uid()}`, kind, key: key.trim(), weight }]);
        if (clean.length > MAX_TARGETS) return false;
        set({ targets: clean });
        return true;
      },
      removeTarget: (kind, key) => set((s) => ({ targets: s.targets.filter((t) => !(t.kind === kind && t.key === key)) })),
      setThreshold: (pct) => {
        if (!Number.isFinite(pct)) return;
        set({ driftThresholdPct: Math.min(50, Math.max(0.5, pct)) });
      },
      normalize: () => set((s) => ({ targets: normalizeTargets(s.targets) })),
    }),
    {
      name: REBALANCE_KEY,
      partialize: ({ targets, driftThresholdPct }) => ({ targets, driftThresholdPct }),
      merge: (persisted, current) => {
        const p = (persisted && typeof persisted === "object" ? persisted : {}) as Record<string, unknown>;
        const threshold = typeof p.driftThresholdPct === "number" && Number.isFinite(p.driftThresholdPct) ? Math.min(50, Math.max(0.5, p.driftThresholdPct)) : DEFAULT_DRIFT_THRESHOLD_PCT;
        return { ...current, targets: cleanTargets(p.targets), driftThresholdPct: threshold };
      },
    },
  ),
);
