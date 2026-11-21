"use client";

import { ArrowsClockwise, Pulse } from "@/components/icons";
import { Button, Card, CardHeader } from "@/components/ui/primitives";
import { useLocale, useT } from "@/lib/i18n";
import { formatAsOf, formatBarTime, formatPrice } from "./format";
import { ChangePill, Pill, Shimmer } from "./parts";
import { useQuotes } from "./useMarket";

const BENCHMARKS = [
  ["SPX", "S&P 500"], ["NDX", "Nasdaq 100"], [".DJI", "Dow Jones"], [".RUT", "Russell 2000"],
  [".STOXX50E", "Euro Stoxx 50"], [".GDAXI", "DAX"], [".FTSE", "FTSE 100"],
  [".N225", "Nikkei 225"], [".HSI", "Hang Seng"], [".VIX", "Cboe VIX"],
] as const;
const IDS = BENCHMARKS.map(([id]) => id);

export function Benchmarks() {
  const t = useT();
  const locale = useLocale();
  const live = useQuotes(IDS, { spark: false });

  return (
    <Card className="min-w-0">
      <CardHeader icon={<Pulse />} title={t("finance.benchmarks.title")} action={
        <Button variant="ghost" size="sm" onClick={live.refresh} aria-label={t("finance.benchmarks.refresh")} disabled={live.loading}>
          <ArrowsClockwise aria-hidden />
        </Button>
      } />
      <p className="mb-3 text-sm text-fg-muted">{t("finance.benchmarks.description")}</p>
      <ul className="grid grid-cols-2 gap-2 md:grid-cols-3">
        {BENCHMARKS.map(([id, name]) => {
          const quote = live.quotes[id];
          const stale = quote && (quote.stale || live.unreachable || !!live.errors[id]);
          const date = quote?.sessionDate ? formatBarTime(locale, Date.parse(quote.sessionDate) / 1000, true) : quote && formatAsOf(locale, quote.asOf);
          return (
            <li key={id} className="min-w-0 rounded-xl border border-hairline bg-fill px-3 py-2">
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                <p className="text-xs font-semibold">{name}</p>
                {stale && <Pill tone="warn">{t("finance.staleBadge")}</Pill>}
              </div>
              {quote ? (
                <>
                  <div className="my-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                    <span className="tabular text-lg font-semibold">{formatPrice(locale, quote.price, 2)}</span>
                    {quote.previousClose !== null && <ChangePill percent={quote.changePct} basis={quote.changeBasis} />}
                  </div>
                  <p className="text-[11px] text-fg-muted">{t("finance.marketSource", { source: quote.source.label, date: date ?? "" })}</p>
                </>
              ) : live.loading ? (
                <Shimmer className="my-2 h-5 w-16" />
              ) : (
                <p className="mt-1 text-xs text-fg-muted">{t("finance.noQuote")}</p>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
