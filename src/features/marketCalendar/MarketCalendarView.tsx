"use client";

import { ArrowsClockwise, Bank, CalendarDots, ChartLineUp } from "@/components/icons";
import { motion } from "motion/react";
import { Page } from "@/components/shell/Page";
import { Button, Card, CardHeader, EmptyState } from "@/components/ui/primitives";
import type { CalendarEvent } from "@/features/finance/market/calendar";
import { Pill, Shimmer } from "@/features/finance/parts";
import { usePortfolio } from "@/features/finance/portfolioState";
import { useInstruments } from "@/features/finance/state";
import { useMarketCalendar } from "@/features/finance/useMarket";
import { dayKey } from "@/lib/dates";
import { formatDue } from "@/lib/format";
import { useToday } from "@/lib/hooks";
import { useLocale, useT } from "@/lib/i18n";
import { rise, stagger } from "@/lib/motion";
import type { DayKey } from "@/lib/types";

/** The user's stocks and funds: watchlist first, then holdings. */
function useTickers(): string[] {
  const instruments = useInstruments();
  const positions = usePortfolio((s) => s.positions);
  const watched = instruments.filter((i) => i.assetClass === "stock" || i.assetClass === "etf").map((i) => i.id);
  return [...new Set([...watched, ...positions.map((p) => p.symbol)])];
}

/** Groups by day; a release with an exact time goes under the viewer's local day, matching the local time shown. */
function byDay(events: CalendarEvent[]): [DayKey, CalendarEvent[]][] {
  const days = new Map<DayKey, CalendarEvent[]>();
  for (const e of events) {
    const day = e.at ? dayKey(new Date(e.at)) : e.date;
    days.set(day, [...(days.get(day) ?? []), e]);
  }
  return [...days].sort(([a], [b]) => a.localeCompare(b));
}

export function MarketCalendarView() {
  const t = useT();
  const locale = useLocale();
  const today = useToday();
  const tickers = useTickers();
  const { data, failed, loading, retry } = useMarketCalendar(tickers);
  const company = data?.events.filter((e) => e.kind !== "economic") ?? [];
  const economy = data?.events.filter((e) => e.kind === "economic") ?? [];
  const time = (at: string) => new Date(at).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });

  const days = (events: CalendarEvent[], row: (e: CalendarEvent) => React.ReactNode, testId: string) => (
    <div className="space-y-4" data-testid={testId}>
      {byDay(events).map(([day, list]) => (
        <section key={day}>
          <h3 className="mb-1.5 text-[11.5px] font-semibold tracking-wide text-fg-subtle uppercase">{formatDue(locale, day, today)}</h3>
          <motion.ul variants={stagger} initial="hidden" animate="show" className="divide-y divide-hairline">{list.map((e) => <motion.li key={e.id} variants={rise} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3 text-sm">{row(e)}</motion.li>)}</motion.ul>
        </section>
      ))}
    </div>
  );

  const loadingRows = <div className="space-y-2">{[0, 1, 2].map((i) => <Shimmer key={i} className="block h-6 w-full" />)}</div>;

  return (
    <Page title={t("nav.marketCalendar")} subtitle={t("mcal.subtitle")} actions={<Button onClick={retry}><ArrowsClockwise /> {t("finance.retry")}</Button>}>
      {failed && !data && <Card className="mb-4 text-sm text-danger" role="alert">{t("mcal.failed")}</Card>}
      {data && data.errors.length > 0 && <p className="mb-3 text-xs text-fg-muted">{t("mcal.partial", { list: data.errors.map((e) => e.id.replace(/^(economic|earnings|dividends):/, "")).join(", ") })}</p>}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title={t("mcal.companies")} icon={<ChartLineUp />} />
          {loading ? loadingRows : company.length === 0 ? (
            <EmptyState icon={<CalendarDots />} title={t("mcal.companiesEmpty", { count: String(tickers.length) })} />
          ) : days(company, (e) => (
            <>
              <span className="w-14 font-semibold text-fg tabular">{e.symbol}</span>
              <Pill tone={e.kind === "earnings" ? "warn" : "up"}>{t(`mcal.${e.kind}` as "mcal.earnings")}</Pill>
              {e.timing && <span className="text-fg-muted">{t(`mcal.${e.timing}` as "mcal.beforeOpen")}</span>}
              {e.amount && <span className="ml-auto text-fg-muted tabular">{e.kind === "earnings" ? t("mcal.eps", { value: e.amount }) : e.amount}</span>}
            </>
          ), "mcal-companies")}
        </Card>
        <Card>
          <CardHeader title={t("mcal.economy")} icon={<Bank />} />
          {loading ? loadingRows : economy.length === 0 ? (
            <EmptyState icon={<CalendarDots />} title={t("mcal.economyEmpty")} />
          ) : days(economy, (e) => (
            <>
              <div className="flex w-full min-w-0 items-start gap-3">
                <span className="mt-0.5 w-12 shrink-0 whitespace-nowrap text-xs text-fg-muted tabular">{e.at ? time(e.at) : "—"}</span>
                <div className="min-w-0 flex-1">
                  <p className="mb-1.5 font-medium leading-snug text-fg">{e.title}</p>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <Pill tone="neutral">{e.country === "Euro Zone" ? t("mcal.region.ez") : t("mcal.region.us")}</Pill>
                    <span className="text-xs leading-relaxed text-fg-muted tabular">
                      {[e.actual && t("mcal.actual", { value: e.actual }), e.consensus && t("mcal.consensus", { value: e.consensus }), e.previous && t("mcal.previous", { value: e.previous })].filter(Boolean).join(" · ")}
                    </span>
                  </div>
                </div>
              </div>
            </>
          ), "mcal-economy")}
        </Card>
      </div>
      <p className="mt-4 text-xs text-fg-subtle">{t("mcal.source")}</p>
    </Page>
  );
}
