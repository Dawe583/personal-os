"use client";

import { useMemo } from "react";
import { dayKey } from "@/lib/dates";
import { useStore } from "@/lib/store";
import { ruleFor } from "@/lib/taxes/rules";
import { FX_SYMBOLS, useFxRates } from "./fx";
import { BASE_CURRENCY, closeOn, portfolioSeries, seriesDays } from "./ledger";
import { netWorthSeries, netWorthStart } from "./netWorth";
import { usePortfolio } from "./portfolioState";
import { useInstruments } from "./state";
import { useBars } from "./useBars";
import { useQuotes } from "./useMarket";

/** Net worth in crowns for every day since the first record, priced from cached closes when offline. */
export function useNetWorth() {
  const budget = useStore((s) => s.budget);
  const invoices = useStore((s) => s.invoices);
  const assets = useStore((s) => s.assets);
  const today = dayKey();
  const trades = usePortfolio((s) => s.trades);
  const fx = useFxRates();

  const symbols = useMemo(() => [...new Set(trades.map((x) => x.symbol))], [trades]);
  const { latest } = useQuotes(symbols, { spark: false });
  const instruments = useInstruments();
  const currencies = useMemo(
    () => new Set([...trades.map((x) => x.currency), budget.currency, ...invoices.map((i) => i.currency), ...assets.map((a) => a.currency), ...(budget.accounts ?? []).map((a) => a.currency)].filter((c) => c !== BASE_CURRENCY)),
    [trades, budget.currency, budget.accounts, invoices, assets],
  );
  const first = useMemo(
    () => netWorthStart([trades[0]?.date, ...budget.transactions.map((x) => x.date), ...(budget.accounts ?? []).map((a) => a.balanceOn), ...invoices.map((i) => i.issued), ...assets.map((a) => a.purchasedOn)]),
    [trades, budget.transactions, budget.accounts, invoices, assets],
  );
  // Every known rate loads with holdings, since a holding may be quoted in another currency than it was bought in.
  const barIds = useMemo(() => [...symbols, ...new Set([...(symbols.length ? Object.keys(FX_SYMBOLS) : []), ...currencies].map((c) => FX_SYMBOLS[c]).filter(Boolean))], [symbols, currencies]);
  const history = useBars(barIds, barIds.length ? first : null);
  const quotedIn = useMemo(() => {
    const known = Object.fromEntries(symbols.map((s) => [s, latest[s]?.currency ?? history.currencies[s] ?? instruments.find((x) => x.id === s)?.currency]));
    return (symbol: string) => known[symbol];
  }, [symbols, latest, history.currencies, instruments]);
  // Today takes the live rate like Portfolio does; a past day only its own close, never today's rate.
  const fxOn = useMemo(
    () => (currency: string, day: string) => (day >= today ? fx.rates[currency] ?? closeOn(history.bars[FX_SYMBOLS[currency]], day) : closeOn(history.bars[FX_SYMBOLS[currency]], day)),
    [history.bars, fx.rates, today],
  );

  const result = useMemo(() => {
    if (!first) return null;
    const days = seriesDays(first, today);
    const bars = { ...history.bars };
    for (const s of symbols) if (latest[s]?.price) bars[s] = [...(bars[s] ?? []), { time: Date.parse(`${today}T00:00:00Z`) / 1000, close: latest[s].price }];
    const pf = trades.length ? portfolioSeries({ trades, days, bars, fxOn, quotedIn }) : [];
    const byDay = new Map(pf.map((p) => [p.date, p.holdings]));
    const firstTrade = trades.reduce<string | null>((min, x) => (!min || x.date < min ? x.date : min), null);
    return netWorthSeries({ days, holdings: (d) => (firstTrade && firstTrade <= d ? byDay.get(d) ?? null : 0), budget, invoices, assets, fxOn, rulesFor: ruleFor });
  }, [first, today, history.bars, symbols, latest, trades, fxOn, quotedIn, budget, invoices, assets]);

  return { result, first, history, fx, trades };
}
