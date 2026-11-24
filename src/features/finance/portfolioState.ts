"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { uid } from "@/lib/utils";
import type { FinanceBackup } from "@/lib/backup";
import { dayKey } from "@/lib/dates";
import { useFinance } from "./state";
import { DEFAULT_INSTRUMENTS } from "./market/instruments";
import { cleanAlerts, cleanPositions, MAX_ALERTS, MAX_POSITIONS, type AlertDirection, type Position, type PriceAlert } from "./portfolio";
import { cleanTrade, cleanTrades, ledgerIsConsistent, MAX_TRADES, positionsFromTrades, sortTrades, tradesFromPositions, type PortfolioTrade } from "./ledger";

export const PORTFOLIO_KEY = "personal-os:finance:portfolio:v1";

/** Last known crowns per unit of a currency, kept so the portfolio still reads in CZK offline. */
export interface FxRate {
  rate: number;
  asOf: string;
}

export type SaveTradeResult = "ok" | "invalid" | "full" | "oversold" | "positions";

interface PortfolioState {
  /** Open holdings, always derived from `trades`. */
  positions: Position[];
  trades: PortfolioTrade[];
  alerts: PriceAlert[];
  fxRates: Record<string, FxRate>;
  /** Adds a ledger entry, or replaces the one with the same `id`. */
  saveTrade: (input: Omit<PortfolioTrade, "id" | "createdAt"> & { id?: string; createdAt?: number }) => SaveTradeResult;
  /** Removes one entry; refuses when a later sale would then sell units never bought. */
  removeTrade: (id: string) => PortfolioTrade | null;
  /** Removes every entry of one instrument and returns them for undo. */
  removeSymbol: (symbol: string) => PortfolioTrade[];
  /** Puts removed entries back as they were (undo). */
  restoreTrades: (trades: PortfolioTrade[]) => void;
  rememberFx: (rates: Record<string, number>, asOf?: string) => void;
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
      trades: [],
      alerts: [],
      fxRates: {},
      saveTrade: ({ id, createdAt, ...rest }) => {
        const trades = get().trades;
        const previous = id ? trades.find((t) => t.id === id) : undefined;
        const clean = cleanTrade({ ...rest, id: id ?? uid(), createdAt: createdAt ?? previous?.createdAt ?? Date.now() });
        if (!clean) return "invalid";
        const next = sortTrades([...trades.filter((t) => t.id !== clean.id), clean]);
        if (next.length > MAX_TRADES) return "full";
        if (!ledgerIsConsistent(next)) return "oversold";
        const positions = positionsFromTrades(next);
        if (positions.length > MAX_POSITIONS && positions.length > get().positions.length) return "positions";
        set({ trades: next, positions });
        return "ok";
      },
      removeTrade: (id) => {
        const trades = get().trades;
        const gone = trades.find((t) => t.id === id);
        const next = trades.filter((t) => t.id !== id);
        if (!gone || !ledgerIsConsistent(next)) return null;
        set({ trades: next, positions: positionsFromTrades(next) });
        return gone;
      },
      removeSymbol: (symbol) => {
        const trades = get().trades;
        const gone = trades.filter((t) => t.symbol === symbol);
        const next = trades.filter((t) => t.symbol !== symbol);
        set({ trades: next, positions: positionsFromTrades(next) });
        return gone;
      },
      restoreTrades: (restored) =>
        set((s) => {
          const ids = new Set(s.trades.map((t) => t.id));
          const next = sortTrades([...s.trades, ...restored.filter((t) => !ids.has(t.id))]);
          return ledgerIsConsistent(next) ? { trades: next, positions: positionsFromTrades(next) } : s;
        }),
      rememberFx: (rates, asOf = new Date().toISOString()) =>
        set((s) => {
          const fxRates = { ...s.fxRates };
          for (const [currency, rate] of Object.entries(rates)) if (Number.isFinite(rate) && rate > 0) fxRates[currency] = { rate, asOf };
          return { fxRates };
        }),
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
      name: PORTFOLIO_KEY,
      partialize: ({ positions, trades, alerts, fxRates }) => ({ positions, trades, alerts, fxRates }),
      merge: (persisted, current) => {
        const p = (persisted && typeof persisted === "object" ? persisted : {}) as Record<string, unknown>;
        const trades = ledgerFrom(p.trades, p.positions);
        return { ...current, trades, positions: positionsFromTrades(trades), alerts: cleanAlerts(p.alerts), fxRates: cleanFxRates(p.fxRates) };
      },
    },
  ),
);

/** Alerts that fired and are still waiting to be re-armed or removed. */
export const useTriggeredCount = (): number => usePortfolio((s) => s.alerts.reduce((n, a) => n + (a.triggeredAt === null ? 0 : 1), 0));

/** The stored ledger, or, from a version that only kept positions, those positions as opening buys dated today. */
export function ledgerFrom(trades: unknown, positions: unknown): PortfolioTrade[] {
  if (Array.isArray(trades)) {
    const clean = cleanTrades(trades);
    return ledgerIsConsistent(clean) ? clean : [];
  }
  const custom = useFinance.getState().custom;
  const currencyOf = (symbol: string) => [...DEFAULT_INSTRUMENTS, ...custom].find((x) => x.id === symbol)?.currency;
  return tradesFromPositions(cleanPositions(positions), dayKey(), currencyOf);
}

function cleanFxRates(value: unknown): Record<string, FxRate> {
  const out: Record<string, FxRate> = {};
  if (!value || typeof value !== "object") return out;
  for (const [currency, raw] of Object.entries(value as Record<string, unknown>)) {
    const r = raw as Partial<FxRate> | null;
    if (/^[A-Z]{3}$/.test(currency) && r && typeof r.rate === "number" && Number.isFinite(r.rate) && r.rate > 0 && typeof r.asOf === "string") out[currency] = { rate: r.rate, asOf: r.asOf };
  }
  return out;
}

export function readFinanceBackup(): FinanceBackup {
  const { positions, trades, alerts } = usePortfolio.getState();
  const { custom: customTickers, todayPins } = useFinance.getState();
  // Positions are derived from the ledger; a free buy has no average cost an older reader would accept.
  return { positions: positions.filter((p) => p.avgCost > 0), trades, alerts, customTickers, todayPins };
}
