"use client";

import { useLocale, useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { formatChange, formatPrice } from "./format";
import type { Instrument, MarketQuote } from "./market/types";
import { ChangePill, CLASS_ICON, displaySymbol, instrumentName, Shimmer, Sparkline, TONE_TEXT, toneOf } from "./parts";
import { useFinance } from "./state";

/** Headline instruments at a glance. Each card selects its instrument in the chart. */
export function OverviewCards({ instruments, quotes, loading, onSelect }: { instruments: Instrument[]; quotes: Record<string, MarketQuote>; loading: boolean; onSelect: (id: string) => void }) {
  const t = useT();
  const locale = useLocale();
  const selected = useFinance((s) => s.selected);
  return (
    <section aria-label={t("finance.overview")} className="scrollbar-none -mx-4 flex snap-x gap-3 overflow-x-auto scroll-px-4 px-4 pb-1 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:scroll-px-0 sm:px-0 sm:pb-0 xl:grid-cols-4">
      {instruments.map((x) => {
        const quote = quotes[x.id];
        const Icon = CLASS_ICON[x.assetClass];
        const tone = quote ? toneOf(quote.changePct) : "neutral";
        const active = x.id === selected;
        return (
          <button
            key={x.id}
            type="button"
            onClick={() => onSelect(x.id)}
            aria-current={active ? "true" : undefined}
            className={cn("glass lift relative min-w-[212px] shrink-0 snap-start overflow-hidden rounded-(--radius-card) p-4 text-left active:scale-[0.985] sm:min-w-0", active && "!border-accent/50 ring-[3px] ring-accent-soft")}
          >
            <span className="flex items-center gap-2.5">
              <span className={cn("grid size-8 shrink-0 place-items-center rounded-[10px] transition-colors", active ? "bg-accent-soft text-accent-text" : "bg-fill text-fg-muted")}>
                <Icon className="size-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13.5px] leading-tight font-semibold">{instrumentName(t, x)}</span>
                <span className="block truncate text-[11.5px] text-fg-subtle">{displaySymbol(x)}</span>
              </span>
              {quote && <ChangePill percent={quote.changePct} basis={quote.changeBasis} />}
            </span>
            {quote ? (
              <span className="mt-3 flex items-end justify-between gap-3">
                <span className="min-w-0">
                  <span className={cn("tabular block truncate text-[22px] leading-none font-semibold tracking-[-0.02em]", quote.stale && "text-fg-muted")}>{formatPrice(locale, quote.price)}</span>
                  <span className={cn("tabular mt-1.5 block text-xs font-medium", TONE_TEXT[tone])}>{formatChange(locale, quote.change, quote.price)}</span>
                </span>
                <Sparkline values={quote.spark} tone={tone} className="h-10 w-24 shrink-0" />
              </span>
            ) : loading ? (
              <span className="mt-3 flex items-end justify-between gap-3">
                <span className="flex flex-col gap-2">
                  <Shimmer className="h-[22px] w-24" />
                  <Shimmer className="h-3.5 w-14" />
                </span>
                <Shimmer className="h-10 w-24" />
              </span>
            ) : (
              <span className="mt-3 block h-[44px] text-sm text-fg-subtle">{t("finance.noQuote")}</span>
            )}
          </button>
        );
      })}
    </section>
  );
}
