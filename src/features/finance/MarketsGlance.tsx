"use client";

import { ArrowRight, BellRinging, ChartLineUp } from "@phosphor-icons/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useMemo } from "react";
import { Card, CardHeader } from "@/components/ui/primitives";
import { useLocale, useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { usePriceAlertWatcher } from "./Alerts";
import { formatPrice } from "./format";
import { DEFAULT_INSTRUMENTS } from "./market/instruments";
import { ChangePill, displaySymbol, instrumentName, Pill, Shimmer, Sparkline, toneOf } from "./parts";
import { usePortfolio, useTriggeredCount } from "./portfolioState";
import { useQuotes } from "./useMarket";

export const GLANCE_IDS = ["SPX", "XAUUSD", "DXY", "BTCUSD"] as const;

/** Four headline markets for the Today page. Each one opens its chart in Finance. */
export function MarketsGlance({ className }: { className?: string }) {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const alerts = usePortfolio((s) => s.alerts);
  const triggered = useTriggeredCount();
  // Armed alerts ride along, so they also fire while Today is the open page.
  const ids = useMemo(() => [...new Set([...GLANCE_IDS, ...alerts.filter((a) => a.triggeredAt === null).map((a) => a.symbol)])], [alerts]);
  const live = useQuotes(ids);
  const openAlerts = useCallback(() => router.push("/finance#finance-alerts"), [router]);
  usePriceAlertWatcher(live.quotes, openAlerts);
  const instruments = GLANCE_IDS.flatMap((id) => DEFAULT_INSTRUMENTS.find((x) => x.id === id) ?? []);
  const empty = !live.loading && instruments.every((x) => !live.quotes[x.id]);

  return (
    <Card className={className}>
      <CardHeader
        icon={<ChartLineUp />}
        title={t("today.markets")}
        action={
          <span className="flex items-center gap-3">
            {triggered > 0 && (
              <Link href="/finance#finance-alerts" aria-label={t("today.marketsAlerts", { count: triggered })} title={t("today.marketsAlerts", { count: triggered })}>
                <Pill tone="warn">
                  <BellRinging weight="fill" className="size-3" aria-hidden />
                  {triggered}
                </Pill>
              </Link>
            )}
            <Link href="/finance" className="inline-flex items-center gap-1 text-[13px] font-medium text-accent-text hover:underline">
              {t("today.marketsOpen")}
              <ArrowRight className="size-3.5" />
            </Link>
          </span>
        }
      />
      <ul className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        {instruments.map((x) => {
          const quote = live.quotes[x.id];
          return (
            <li key={x.id} className="min-w-0">
              <Link href={`/finance?symbol=${x.id}`} className="glass-soft flex h-full min-h-[84px] flex-col justify-between gap-2 rounded-2xl p-3 transition-colors hover:bg-fill active:scale-[0.985]">
                <span className="flex items-start justify-between gap-2">
                  <span className="min-w-0">
                    <span className="block truncate text-[13.5px] leading-tight font-semibold">{instrumentName(t, x)}</span>
                    <span className="mt-0.5 block truncate text-[11.5px] text-fg-subtle">{displaySymbol(x)}</span>
                  </span>
                  {quote && <Sparkline values={quote.spark} tone={toneOf(quote.changePct)} className="h-7 w-14 shrink-0 max-[420px]:hidden" />}
                </span>
                {quote ? (
                  <span className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                    <span className={cn("tabular text-[15px] leading-none font-semibold tracking-[-0.01em]", quote.stale && "text-fg-muted")}>{formatPrice(locale, quote.price)}</span>
                    <ChangePill percent={quote.changePct} basis={quote.changeBasis} />
                  </span>
                ) : live.loading ? (
                  <span className="flex items-center justify-between gap-2">
                    <Shimmer className="h-4 w-16" />
                    <Shimmer className="h-[22px] w-14 rounded-full" />
                  </span>
                ) : (
                  <span className="text-xs font-medium text-fg-subtle">{t("finance.noQuote")}</span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
      {empty && <p className="mt-2.5 text-xs text-fg-subtle">{t("today.marketsOffline")}</p>}
    </Card>
  );
}
