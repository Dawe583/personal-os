"use client";

import { useCallback, useEffect, useState } from "react";
import type { CalendarResponse } from "./market/calendar";
import type { MacroResponse } from "./market/macroSeries";
import { MAX_QUOTE_SYMBOLS, type HistoryResponse, type MarketError, type MarketQuote, type QuotesResponse, type RangeId } from "./market/types";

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
  /** Quotes from the latest request only, not last-known display values. */
  latest: Record<string, MarketQuote>;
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
  const [state, setState] = useState<Pick<QuotesState, "quotes" | "latest" | "errors" | "unreachable" | "updatedAt"> & { key: string; requestedAt: number }>({
    key: "", requestedAt: 0, quotes: {}, latest: {}, errors: {}, unreachable: false, updatedAt: null,
  });

  const load = useCallback(
    async (signal: AbortSignal) => {
      if (!key) return;
      const requestedAt = performance.now();
      const symbols = key.split(",");
      const batches = Array.from({ length: Math.ceil(symbols.length / MAX_QUOTE_SYMBOLS) }, (_, i) => symbols.slice(i * MAX_QUOTE_SYMBOLS, (i + 1) * MAX_QUOTE_SYMBOLS));
      const results = await Promise.allSettled(batches.map((batch) =>
        getJson<QuotesResponse>(`/api/market/quotes?symbols=${encodeURIComponent(batch.join(","))}&n=${nonce}${spark ? "" : "&spark=0"}`, signal),
      ));
      if (signal.aborted) return;
      const errors: Record<string, MarketError> = {};
      const latest: Record<string, MarketQuote> = {};
      let anyResponse = false;
      results.forEach((result, i) => {
        if (result.status === "fulfilled") {
          anyResponse = true;
          for (const { id, ...error } of result.value.errors) errors[id] = error;
          for (const quote of result.value.quotes) if (!errors[quote.id]) latest[quote.id] = quote;
        } else {
          for (const id of batches[i]) errors[id] = { code: "upstream", message: "" };
        }
      });
      setState((prev) => prev.requestedAt > requestedAt ? prev : ({
        key, requestedAt, quotes: { ...prev.quotes, ...latest }, latest, errors,
        unreachable: !anyResponse, updatedAt: anyResponse ? Date.now() : prev.updatedAt,
      }));
    },
    [key, nonce, spark],
  );
  usePolling(load, QUOTE_POLL_MS);
  useEffect(() => {
    const clearLatest = () => setState((prev) => ({ ...prev, latest: {}, unreachable: true, requestedAt: performance.now() }));
    window.addEventListener("offline", clearLatest);
    return () => window.removeEventListener("offline", clearLatest);
  }, []);

  return {
    ...state,
    latest: state.key === key ? state.latest : {},
    loading: state.updatedAt === null && !state.unreachable,
    refresh: useCallback(() => setNonce((n) => n + 1), []),
  };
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

/** Upcoming earnings and dividends for these tickers, and this week's economic releases; refreshed every 30 minutes. */
export function useMarketCalendar(ids: readonly string[]) {
  const key = ids.join(",");
  const [nonce, setNonce] = useState(0);
  const [state, setState] = useState<{ data: CalendarResponse | null; failed: boolean }>({ data: null, failed: false });
  const load = useCallback(async (signal: AbortSignal) => {
    try {
      const data = await getJson<CalendarResponse>(`/api/market/calendar?symbols=${encodeURIComponent(key)}`, signal);
      if (!signal.aborted) setState({ data, failed: false });
    } catch {
      if (!signal.aborted) setState((prev) => ({ ...prev, failed: true }));
    }
  }, [key]);
  usePolling(load, 30 * 60_000, nonce);
  return { ...state, loading: !state.data && !state.failed, retry: () => setNonce((n) => n + 1) };
}
