"use client";

import { useEffect, useMemo } from "react";
import { usePortfolio } from "./portfolioState";
import { useQuotes } from "./useMarket";

/** Market ids quoting crowns per unit of a currency. */
export const FX_SYMBOLS: Record<string, string> = { USD: "CZK=", EUR: "EURCZK=" };
export const TRADE_CURRENCIES = ["USD", "EUR", "CZK"] as const;
const FX_IDS = Object.values(FX_SYMBOLS);

export interface FxState {
  /** Crowns per unit, live when the market answers, else the last rate this device saw. */
  rates: Record<string, number>;
  /** When the oldest of the rates was seen, or null when they are live. */
  staleSince: string | null;
}

/** CZK exchange rates that keep working offline: every live rate is remembered on the device. */
export function useFxRates(): FxState {
  const { latest } = useQuotes(FX_IDS, { spark: false });
  const remembered = usePortfolio((s) => s.fxRates);
  useEffect(() => {
    const live: Record<string, number> = {};
    for (const [currency, id] of Object.entries(FX_SYMBOLS)) if (latest[id]?.price) live[currency] = latest[id].price;
    if (Object.keys(live).length) usePortfolio.getState().rememberFx(live);
  }, [latest]);
  return useMemo(() => {
    const rates: Record<string, number> = { CZK: 1 };
    let staleSince: string | null = null;
    for (const [currency, id] of Object.entries(FX_SYMBOLS)) {
      const live = latest[id]?.price;
      if (live) rates[currency] = live;
      else if (remembered[currency]) {
        rates[currency] = remembered[currency].rate;
        if (!staleSince || remembered[currency].asOf < staleSince) staleSince = remembered[currency].asOf;
      }
    }
    return { rates, staleSince };
  }, [latest, remembered]);
}
