"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { uid } from "@/lib/utils";
import type { FinanceBackup } from "@/lib/backup";
import { useFinance } from "./state";
import { cleanAlerts, cleanPositions, MAX_ALERTS, MAX_POSITIONS, mergePosition, type AlertDirection, type Position, type PriceAlert } from "./portfolio";

interface PortfolioState {
  positions: Position[];
  alerts: PriceAlert[];
  /** Adds a position, or updates the one with `id`. Returns false when the list is full. */
  savePosition: (input: Omit<Position, "id"> & { id?: string }) => boolean;
  removePosition: (id: string) => void;
  /** Puts a removed position back as it was (undo). */
  restorePosition: (position: Position) => void;
  addAlert: (input: { symbol: string; direction: AlertDirection; target: number }) => boolean;
  removeAlert: (id: string) => void;
  markTriggered: (hits: { id: string; price: number }[], now?: number) => void;
  rearmAlert: (id: string) => void;
}

/** Holdings and price alerts. They never leave the device: one `localStorage` record, apart from the main workspace store. */
export const usePortfolio = create<PortfolioState>()(
  persist(
    (set, get) => ({
      positions: [],
      alerts: [],
      savePosition: ({ id, ...rest }) => {
        const positions = get().positions;
        const [clean] = cleanPositions([{ ...rest, id: id ?? uid() }]);
        if (!clean) return false;
        const next = mergePosition(positions, clean);
        if (next.length > MAX_POSITIONS) return false;
        set({ positions: next });
        return true;
      },
      removePosition: (id) => set((s) => ({ positions: s.positions.filter((p) => p.id !== id) })),
      restorePosition: (position) => set((s) => (s.positions.some((p) => p.id === position.id || p.symbol === position.symbol) ? s : { positions: [...s.positions, position] })),
      addAlert: (input) => {
        const [clean] = cleanAlerts([{ ...input, id: uid(), createdAt: Date.now(), triggeredAt: null, triggeredPrice: null }]);
        if (!clean || get().alerts.length >= MAX_ALERTS) return false;
        set((s) => ({ alerts: [clean, ...s.alerts] }));
        return true;
      },
      removeAlert: (id) => set((s) => ({ alerts: s.alerts.filter((a) => a.id !== id) })),
      markTriggered: (hits, now = Date.now()) => {
        if (hits.length === 0) return;
        const byId = new Map(hits.map((h) => [h.id, h.price]));
        set((s) => ({ alerts: s.alerts.map((a) => (byId.has(a.id) && a.triggeredAt === null ? { ...a, triggeredAt: now, triggeredPrice: byId.get(a.id)! } : a)) }));
      },
      rearmAlert: (id) => set((s) => ({ alerts: s.alerts.map((a) => (a.id === id ? { ...a, triggeredAt: null, triggeredPrice: null } : a)) })),
    }),
    {
      name: "personal-os:finance:portfolio:v1",
      partialize: ({ positions, alerts }) => ({ positions, alerts }),
      merge: (persisted, current) => {
        const p = (persisted && typeof persisted === "object" ? persisted : {}) as Record<string, unknown>;
        return { ...current, positions: cleanPositions(p.positions), alerts: cleanAlerts(p.alerts) };
      },
    },
  ),
);

/** Alerts that fired and are still waiting to be re-armed or removed. */
export const useTriggeredCount = (): number => usePortfolio((s) => s.alerts.reduce((n, a) => n + (a.triggeredAt === null ? 0 : 1), 0));

export function readFinanceBackup(): FinanceBackup {
  const { positions, alerts } = usePortfolio.getState();
  return { positions, alerts, customTickers: useFinance.getState().custom };
}

export function restoreFinanceBackup(finance?: FinanceBackup): void {
  if (!finance) return;
  usePortfolio.setState({ positions: finance.positions, alerts: finance.alerts });
  useFinance.setState({ custom: finance.customTickers });
}
