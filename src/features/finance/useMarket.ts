"use client";

import { useCallback, useEffect, useState } from "react";
import type { MacroResponse } from "./market/macroSeries";
import type { HistoryResponse, MarketError, MarketQuote, QuotesResponse, RangeId } from "./market/types";

const QUOTE_POLL_MS = 20_000;
const HISTORY_POLL_MS: Record<RangeId, number> = { "1D": 60_000, "1W": 5 * 60_000, "1M": 10 * 60_000, "3M": 30 * 60_000, "1Y": 30 * 60_000, ALL: 60 * 60_000 };

async function getJson<T>(url: string, signal: AbortSignal): Promise<T> {
  const res = await fetch(url, { signal, headers: { accept: "application/json" } });
  const body = (await res.json().catch(() => null)) as (T & { error?: MarketError }) | null;
  if (!res.ok || !body) throw Object.assign(new Error(body?.error?.message ?? `HTTP ${res.status}`), { code: body?.error?.code ?? "upstream" });
  return body;
}

/** Runs `load` now, then on an interval while the tab is visible, and again when the tab comes back. */
function usePolling(load: (signal: AbortSignal) => Promise<void>, intervalMs: number, refreshKey = 0) {
  useEffect(() => {
    const controller = new AbortController();
    const run = () => {
      if (document.visibilityState === "visible") void load(controller.signal);
    };
    void load(controller.signal);
    const id = setInterval(run, intervalMs);
    document.addEventListener("visibilitychange", run);
    window.addEventListener("online", run);
    return () => {
      controller.abort();
      clearInterval(id);
      document.removeEventListener("visibilitychange", run);
      window.removeEventListener("online", run);
    };
  }, [load, intervalMs, refreshKey]);
}

export function useMacro() {
  const [state, setState] = useState<{ data: MacroResponse | null; failed: boolean }>({ data: null, failed: false });
  const [nonce, setNonce] = useState(0);
  const load = useCallback(async (signal: AbortSignal) => {
    try {
      const data = await getJson<MacroResponse>("/api/market/macro", signal);
      if (signal.aborted) return;
      setState((prev) => {
        const readings: MacroResponse["readings"] = {};
        for (const [id, reading] of Object.entries(prev.data?.readings ?? {})) {
          if (reading) readings[id as keyof typeof readings] = { ...reading, stale: true };
        }
        return { data: { readings: { ...readings, ...data.readings } }, failed: false };
      });
    } catch {
      if (!signal.aborted) setState((prev) => ({ ...prev, failed: true }));
    }
  }, []);
  usePolling(load, 15 * 60_000, nonce);
  return { ...state, retry: () => setNonce((n) => n + 1) };
}

export interface QuotesState {
  quotes: Record<string, MarketQuote>;
  errors: Record<string, MarketError>;
  /** True when the last request did not reach the API at all (offline, server error). */
  unreachable: boolean;
  /** Epoch ms of the last successful response. */
  updatedAt: number | null;
  loading: boolean;
  refresh: () => void;
}

/** Live quotes for the watchlist. A quote that fails later keeps its last value; the error is reported next to it. */
export function useQuotes(ids: readonly string[], { spark = true }: { spark?: boolean } = {}): QuotesState {
  const key = ids.join(",");
  const [nonce, setNonce] = useState(0);
  const [state, setState] = useState<Pick<QuotesState, "quotes" | "errors" | "unreachable" | "updatedAt">>({ quotes: {}, errors: {}, unreachable: false, updatedAt: null });

  const load = useCallback(
    async (signal: AbortSignal) => {
      if (!key) return;
      try {
        const body = await getJson<QuotesResponse>(`/api/market/quotes?symbols=${encodeURIComponent(key)}&n=${nonce}${spark ? "" : "&spark=0"}`, signal);
        if (signal.aborted) return;
        const quotes = Object.fromEntries(body.quotes.map((q) => [q.id, q]));
        const errors = Object.fromEntries(body.errors.map(({ id, ...error }) => [id, error]));
        setState((prev) => ({
          quotes: { ...prev.quotes, ...quotes },
          errors,
          unreachable: false,
          updatedAt: Date.now(),
        }));
      } catch {
        if (!signal.aborted) setState((prev) => ({ ...prev, unreachable: true }));
      }
    },
    [key, nonce, spark],
  );
  usePolling(load, QUOTE_POLL_MS);

  return { ...state, loading: state.updatedAt === null && !state.unreachable, refresh: useCallback(() => setNonce((n) => n + 1), []) };
}

export interface HistoryState {
  data: HistoryResponse | null;
  error: MarketError | null;
  loading: boolean;
  retry: () => void;
}

/** OHLCV history for the chart. While a new instrument or range loads, the previous chart stays on screen. */
export function useHistory(id: string, range: RangeId): HistoryState {
  const [nonce, setNonce] = useState(0);
  const key = `${id}|${range}|${nonce}`;
  const [state, setState] = useState<{ key: string; data: HistoryResponse | null; error: MarketError | null }>({ key: "", data: null, error: null });

  const load = useCallback(
    async (signal: AbortSignal) => {
      try {
        const data = await getJson<HistoryResponse>(`/api/market/history?symbol=${encodeURIComponent(id)}&range=${range}`, signal);
        if (!signal.aborted) setState({ key, data, error: null });
      } catch (error) {
        if (signal.aborted) return;
        const failure: MarketError = { code: (error as { code?: MarketError["code"] }).code ?? "upstream", message: error instanceof Error ? error.message : "" };
        // A failed refresh keeps the bars already shown for this instrument and range.
        setState((prev) => ({ key, data: prev.data && prev.data.id === id && prev.data.range === range ? prev.data : null, error: failure }));
      }
    },
    [id, range, key],
  );
  usePolling(load, HISTORY_POLL_MS[range]);

  const current = state.data && state.data.id === id && state.data.range === range;
  return { data: state.data, error: state.key === key ? state.error : null, loading: state.key !== key && !current, retry: useCallback(() => setNonce((n) => n + 1), []) };
}
