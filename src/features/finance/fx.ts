"use client";

import { useEffect, useMemo } from "react";
import { closeOn, type Bar } from "./ledger";
import { usePortfolio } from "./portfolioState";
import { useQuotes } from "./useMarket";

/** Market ids used to derive crowns per unit of a currency. */
export const FX_SYMBOLS: Record<string, string> = { USD: "CZK=", EUR: "EURCZK=", GBP: "GBPCZK=", PLN: "CZKPLN=", CHF: "CHFCZK=" };
const FX_INVERSE = new Set(["PLN"]);

/** Normalizes a feed price into crowns per unit; CNBC quotes CZK/PLN in the opposite direction. */
export function normalizeFxRate(currency: string, price: number | undefined): number | undefined {
  return price && FX_INVERSE.has(currency) ? 1 / price : price;
}

/** Historical crowns per unit on a day, normalizing pairs the feed quotes in reverse. */
export function fxCloseOn(bars: Record<string, Bar[] | undefined>, currency: string, day: string): number | undefined {
  return normalizeFxRate(currency, closeOn(bars[FX_SYMBOLS[currency]], day));
}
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
    for (const [currency, id] of Object.entries(FX_SYMBOLS)) {
      const rate = normalizeFxRate(currency, latest[id]?.price);
      if (rate) live[currency] = rate;
    }
    if (Object.keys(live).length) usePortfolio.getState().rememberFx(live);
  }, [latest]);
  return useMemo(() => {
    const rates: Record<string, number> = { CZK: 1 };
    let staleSince: string | null = null;
    for (const [currency, id] of Object.entries(FX_SYMBOLS)) {
      const live = latest[id]?.price;
      const rate = normalizeFxRate(currency, live);
      if (rate) rates[currency] = rate;
      else if (remembered[currency]) {
        rates[currency] = remembered[currency].rate;
        if (!staleSince || remembered[currency].asOf < staleSince) staleSince = remembered[currency].asOf;
      }
    }
    return { rates, staleSince };
  }, [latest, remembered]);
}
