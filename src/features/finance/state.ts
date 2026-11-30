"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { cleanTodayPins, DEFAULT_INSTRUMENTS, MAX_TODAY_PINS, normalizeId, proxyTarget, unitFor } from "./market/instruments";
import { RANGES, type AssetClass, type Instrument, type RangeId } from "./market/types";

export const INDICATOR_IDS = ["ema", "sma", "bb", "donchian", "vwap", "ichimoku", "volume", "rsi", "macd", "stoch", "atr", "adx", "roc", "williams", "mfi"] as const;
export type IndicatorId = (typeof INDICATOR_IDS)[number];
export const VOLUME_INDICATORS: readonly IndicatorId[] = ["volume", "vwap", "mfi"];
export type ChartType = "candles" | "area";
export type FinanceMode = "markets" | "portfolio" | "rebalance" | "networth" | "overview" | "simulator" | "embed";
export type WatchFilter = "all" | AssetClass | "custom";

const CLASSES: AssetClass[] = ["index", "stock", "etf", "metal", "fx", "crypto"];
const MAX_CUSTOM = 28;
export const FINANCE_KEY = "personal-os:finance:v1";

interface FinanceState {
  mode: FinanceMode;
  selected: string;
  range: RangeId;
  chartType: ChartType;
  indicators: IndicatorId[];
  filter: WatchFilter;
  /** Tickers the user added, shown after the built-in instruments. */
  custom: Instrument[];
  todayPins: string[];
  toggleTodayPin: (id: string) => void;
  setMode: (mode: FinanceMode) => void;
  select: (id: string) => void;
  setRange: (range: RangeId) => void;
  setChartType: (type: ChartType) => void;
  toggleIndicator: (id: IndicatorId) => void;
  setFilter: (filter: WatchFilter) => void;
  /** Returns false when the ticker is already listed or the list is full. */
  addCustom: (input: Pick<Instrument, "id" | "name" | "assetClass"> & { exchange?: string }) => boolean;
  removeCustom: (id: string) => void;
}

const BUILT_IN = new Set(DEFAULT_INSTRUMENTS.map((x) => x.id));

function cleanCustom(value: unknown): Instrument[] {
  if (!Array.isArray(value)) return [];
  const out: Instrument[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== "object") continue;
    const x = raw as Record<string, unknown>;
    const id = typeof x.id === "string" ? normalizeId(x.id) : null;
    const assetClass = CLASSES.find((c) => c === x.assetClass);
    if (!id || !assetClass || BUILT_IN.has(id) || out.some((o) => o.id === id)) continue;
    const proxyFor = assetClass === "etf" ? proxyTarget(id) : undefined;
    out.push({
      id,
      name: typeof x.name === "string" && x.name.trim() ? x.name.trim().slice(0, 80) : id,
      assetClass,
      currency: "USD",
      unit: unitFor(assetClass),
      custom: true,
      ...(typeof x.exchange === "string" && x.exchange ? { exchange: x.exchange.slice(0, 40) } : {}),
      ...(proxyFor ? { proxyFor } : {}),
    });
    if (out.length >= MAX_CUSTOM) break;
  }
  return out;
}

/** Finance preferences and the user's own tickers. Kept apart from the main store so the module stays self-contained. */
export const useFinance = create<FinanceState>()(
  persist(
    (set, get) => ({
      mode: "markets",
      selected: "SPX",
      range: "3M",
      chartType: "candles",
      indicators: ["ema", "volume"],
      filter: "all",
      custom: [],
      todayPins: [],
      toggleTodayPin: (id) => set((s) => ({
        todayPins: s.todayPins.includes(id) ? s.todayPins.filter((pin) => pin !== id)
          : s.todayPins.length < MAX_TODAY_PINS ? cleanTodayPins([...s.todayPins, id], [...DEFAULT_INSTRUMENTS, ...s.custom]) : s.todayPins,
      })),
      setMode: (mode) => set({ mode }),
      select: (selected) => set({ selected }),
      setRange: (range) => set({ range }),
      setChartType: (chartType) => set({ chartType }),
      toggleIndicator: (id) => set((s) => ({ indicators: s.indicators.includes(id) ? s.indicators.filter((x) => x !== id) : [...s.indicators, id] })),
      setFilter: (filter) => set({ filter }),
      addCustom: (input) => {
        const [item] = cleanCustom([input]);
        if (!item || get().custom.some((x) => x.id === item.id) || get().custom.length >= MAX_CUSTOM) return false;
        set((s) => ({ custom: [...s.custom, item] }));
        return true;
      },
      removeCustom: (id) => set((s) => ({
        custom: s.custom.filter((x) => x.id !== id),
        selected: s.selected === id ? "SPX" : s.selected,
        todayPins: s.todayPins.filter((pin) => pin !== id),
      })),
    }),
    {
      name: FINANCE_KEY,
      partialize: financePreferences,
      // Stored preferences are untrusted input: keep only values this version understands.
      merge: (persisted, current) => {
        const p = (persisted && typeof persisted === "object" ? persisted : {}) as Record<string, unknown>;
        const custom = cleanCustom(p.custom);
        const ids = new Set([...BUILT_IN, ...custom.map((x) => x.id)]);
        return {
          ...current,
          mode: p.mode === "embed" || p.mode === "overview" || p.mode === "portfolio" || p.mode === "networth" || p.mode === "simulator" ? p.mode : "markets",
          selected: typeof p.selected === "string" && ids.has(p.selected) ? p.selected : current.selected,
          range: RANGES.find((r) => r === p.range) ?? current.range,
          chartType: p.chartType === "area" ? "area" : "candles",
          indicators: Array.isArray(p.indicators) ? INDICATOR_IDS.filter((id) => (p.indicators as unknown[]).includes(id)) : current.indicators,
          filter: p.filter === "custom" || CLASSES.some((c) => c === p.filter) ? (p.filter as WatchFilter) : "all",
          custom,
          todayPins: cleanTodayPins(p.todayPins, [...DEFAULT_INSTRUMENTS, ...custom]),
        };
      },
    },
  ),
);

export function financePreferences({ mode, selected, range, chartType, indicators, filter, custom, todayPins }: FinanceState) {
  return { mode, selected, range, chartType, indicators, filter, custom, todayPins };
}

/** Built-in instruments followed by the user's own. */
export function useInstruments(): Instrument[] {
  const custom = useFinance((s) => s.custom);
  return custom.length === 0 ? DEFAULT_INSTRUMENTS : [...DEFAULT_INSTRUMENTS, ...custom];
}
