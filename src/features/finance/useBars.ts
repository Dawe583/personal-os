"use client";

import { useEffect, useState } from "react";
import type { Bar } from "./ledger";

export const BARS_KEY = "personal-os:finance:bars:v1";
const MAX_AGE_MS = 6 * 60 * 60 * 1000;

interface CachedBars {
  fetchedAt: number;
  bars: [time: number, close: number][];
  /** The currency the closes are quoted in. */
  currency?: string;
}

function readCache(): Record<string, CachedBars> {
  try {
    const raw = JSON.parse(localStorage.getItem(BARS_KEY) ?? "{}") as unknown;
    return raw && typeof raw === "object" ? (raw as Record<string, CachedBars>) : {};
  } catch {
    return {};
  }
}

function writeCache(cache: Record<string, CachedBars>) {
  try {
    localStorage.setItem(BARS_KEY, JSON.stringify(cache));
  } catch {
    // A full disk only costs the offline copy.
  }
}

export interface BarsState {
  bars: Record<string, Bar[]>;
  /** Quote currency per id, as the market last reported it. */
  currencies: Record<string, string>;
  loading: boolean;
  /** Ids the market did not answer for and no copy exists. */
  missing: string[];
  /** True when some bars come from this device's last copy. */
  cached: boolean;
}

/** Daily closes (weekly beyond a year) for several instruments, kept on the device so the chart draws offline. */
export function useBars(ids: readonly string[], from: string | null): BarsState {
  const key = [...ids].sort().join(",");
  const [state, setState] = useState<BarsState & { key: string }>({ key: "", bars: {}, currencies: {}, loading: true, missing: [], cached: false });

  useEffect(() => {
    if (!key || !from) return;
    const range = Date.now() - Date.parse(from) > 360 * 86_400_000 ? "ALL" : "1Y";
    const controller = new AbortController();
    const cutoff = Date.parse(from) / 1000 - 14 * 86_400;
    const cache = readCache();
    // The whole range is cached so an earlier trade later still finds its history.
    const fromCache = (id: string) => cache[`${id}|${range}`]?.bars.filter(([time]) => time >= cutoff).map(([time, close]) => ({ time, close }));
    (async () => {
      const results = await Promise.all(
        key.split(",").map(async (id) => {
          const entry = cache[`${id}|${range}`];
          if (entry && Date.now() - entry.fetchedAt < MAX_AGE_MS && navigator.onLine) return [id, fromCache(id)!, false] as const;
          try {
            const res = await fetch(`/api/market/history?symbol=${encodeURIComponent(id)}&range=${range}`, { signal: controller.signal });
            if (!res.ok) throw new Error(String(res.status));
            const data = (await res.json()) as { candles: { time: number; close: number }[]; interval?: string; currency?: string };
            const all = data.candles.filter((c) => Number.isFinite(c.close));
            // A weekly candle is stamped with its first day; its close is only known once the week is over.
            const closedAt = (time: number) => (data.interval === "1w" ? Math.min(time + 7 * 86_400 - 1, Math.floor(Date.now() / 1000)) : time);
            cache[`${id}|${range}`] = { fetchedAt: Date.now(), bars: all.map((c) => [closedAt(c.time), c.close]), currency: data.currency };
            return [id, fromCache(id)!, false] as const;
          } catch {
            const hit = fromCache(id);
            return [id, hit ?? null, true] as const;
          }
        }),
      );
      if (controller.signal.aborted) return;
      writeCache(cache);
      const bars: Record<string, Bar[]> = {};
      const currencies: Record<string, string> = {};
      const missing: string[] = [];
      let cached = false;
      for (const [id, list, fallback] of results) {
        if (list) bars[id] = [...list];
        else missing.push(id);
        const currency = cache[`${id}|${range}`]?.currency;
        if (currency) currencies[id] = currency;
        if (fallback && list) cached = true;
      }
      setState({ key, bars, currencies, loading: false, missing, cached });
    })();
    return () => controller.abort();
  }, [key, from]);

  return state.key === key ? state : { bars: {}, currencies: {}, loading: Boolean(key && from), missing: [], cached: false };
}
