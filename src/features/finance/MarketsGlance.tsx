"use client";

import { BellRinging, ChartLineUp } from "@/components/icons";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Dialog } from "@/components/ui/overlays";
import { Button, Card, CardHeader } from "@/components/ui/primitives";
import { formatRelativeTime } from "@/lib/format";
import { useOnline } from "@/lib/hooks";
import { useLocale, useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { usePriceAlertWatcher } from "./Alerts";
import { formatAsOf, formatPrice } from "./format";
import { GLANCE_IDS, MAX_TODAY_PINS } from "./market/instruments";
import { ChangePill, displaySymbol, instrumentName, Pill, Shimmer, Sparkline, toneOf } from "./parts";
import { usePortfolio, useTriggeredCount } from "./portfolioState";
import { isFreshQuote, newerQuote, readGlanceQuotes, rememberGlanceQuotes } from "./quote-cache";
import { useFinance, useInstruments } from "./state";
import { useQuotes } from "./useMarket";

export function MarketsGlance({ className }: { className?: string }) {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const alerts = usePortfolio((s) => s.alerts);
  const triggered = useTriggeredCount();
  const online = useOnline();
  const available = useInstruments();
  const pins = useFinance((s) => s.todayPins);
  const shown = pins.length > 0 ? pins : GLANCE_IDS;
  const shownKey = shown.join(",");
  const [customizing, setCustomizing] = useState(false);
  const [cached] = useState(readGlanceQuotes);
  const ids = useMemo(() => [...new Set([...shownKey.split(","), ...alerts.filter((a) => a.triggeredAt === null).map((a) => a.symbol)])], [shownKey, alerts]);
  const live = useQuotes(ids);
  const openAlerts = useCallback(() => router.push("/finance#finance-alerts"), [router]);
  usePriceAlertWatcher(live.latest, openAlerts);
  const { quotes: liveQuotes } = live;
  useEffect(() => {
    rememberGlanceQuotes(shownKey.split(",").flatMap((id) => liveQuotes[id] ?? []));
  }, [shownKey, liveQuotes]);
  const instruments = shown.flatMap((id) => available.find((x) => x.id === id) ?? []);
  const empty = !live.loading && instruments.every((x) => !liveQuotes[x.id] && !cached[x.id]);
  const now = new Date();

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
            <Button size="sm" variant="ghost" onClick={() => setCustomizing(true)}>{t("today.marketPins")}</Button>
          </span>
        }
      />
      <ul className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        {instruments.map((x) => {
          const received = liveQuotes[x.id];
          const quote = received ? newerQuote(cached[x.id], received) : cached[x.id];
          const latest = live.latest[x.id];
          const fresh = online && quote === latest && latest && isFreshQuote(latest, now.getTime());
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
                    <span className={cn("tabular text-[15px] leading-none font-semibold tracking-[-0.01em]", !fresh && "text-fg-muted")}>{formatPrice(locale, quote.price)}</span>
                    <ChangePill percent={quote.changePct} basis={quote.changeBasis} />
                  </span>
                ) : live.loading && online ? (
                  <span className="flex items-center justify-between gap-2">
                    <Shimmer className="h-4 w-16" />
                    <Shimmer className="h-[22px] w-14 rounded-full" />
                  </span>
                ) : (
                  <span className="text-xs font-medium text-fg-subtle">{t("finance.noQuote")}</span>
                )}
                {quote && (
                  <time dateTime={quote.asOf} title={formatAsOf(locale, quote.asOf, now.getTime())} className={cn("text-[11px]", fresh ? "text-fg-subtle" : "text-warning")}>
                    {t(fresh ? "today.marketRecent" : "today.marketLastKnown", { time: formatRelativeTime(locale, quote.asOf, now) })}
                  </time>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
      {empty && <p className="mt-2.5 text-xs text-fg-subtle">{t("today.marketsOffline")}</p>}
      <Link href="/finance" className="mt-3 inline-block text-[13px] font-medium text-accent-text hover:underline">{t("today.marketsOpen")}</Link>
      <Dialog open={customizing} onOpenChange={setCustomizing} title={t("today.marketPins")} description={t("today.marketPinsHint")}>
        <p className="mb-2 text-sm text-fg-muted" aria-live="polite">{t("today.marketPinCount", { count: pins.length })}</p>
        <div className="grid max-h-[45dvh] gap-1 overflow-y-auto sm:grid-cols-2">
          {available.map((instrument) => {
            const checked = pins.includes(instrument.id);
            return (
              <label key={instrument.id} className="flex min-h-10 items-center gap-2 rounded-lg px-2 text-sm hover:bg-fill has-disabled:text-fg-subtle">
                <input type="checkbox" checked={checked} disabled={!checked && pins.length >= MAX_TODAY_PINS} onChange={() => useFinance.getState().toggleTodayPin(instrument.id)} className="size-4 shrink-0 accent-(--accent)" />
                <span className="wrap-anywhere">{instrumentName(t, instrument)} · {displaySymbol(instrument)}</span>
              </label>
            );
          })}
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <Link href="/finance" onClick={() => setCustomizing(false)} className="text-sm font-medium text-accent-text hover:underline">{t("today.marketsOpen")}</Link>
          <Button variant="primary" size="sm" onClick={() => setCustomizing(false)}>{t("common.done")}</Button>
        </div>
      </Dialog>
    </Card>
  );
}
