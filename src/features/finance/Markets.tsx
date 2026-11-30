"use client";

import { ArrowsClockwise, WifiSlash } from "@/components/icons";
import { useCallback, useMemo, useState } from "react";
import { Button } from "@/components/ui/primitives";
import { useLocale, useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { AddTickerDialog } from "./AddTickerDialog";
import { AlertsCard, usePriceAlertWatcher } from "./Alerts";
import { analyze, readouts } from "./analysis";
import { ChartPanel } from "./ChartPanel";
import { formatAsOf } from "./format";
import { IndicatorReadouts } from "./IndicatorReadouts";
import { MarketOverview } from "./MarketOverview";
import { OVERVIEW_IDS } from "./market/instruments";
import { OverviewCards } from "./OverviewCards";
import { PortfolioCard } from "./PortfolioCard";
import { usePortfolio } from "./portfolioState";
import { useFinance, useInstruments } from "./state";
import { useHistory, useQuotes } from "./useMarket";
import { Watchlist } from "./Watchlist";

/** The native market tracker: overview, watchlist, chart and indicator readouts on live data from `/api/market/*`. */
export function Markets() {
  const t = useT();
  const locale = useLocale();
  const instruments = useInstruments();
  const selectedId = useFinance((s) => s.selected);
  const select = useFinance((s) => s.select);
  const range = useFinance((s) => s.range);
  const [adding, setAdding] = useState(false);

  const instrument = instruments.find((x) => x.id === selectedId) ?? instruments[0];
  const positions = usePortfolio((s) => s.positions);
  const alerts = usePortfolio((s) => s.alerts);
  const listed = useMemo(() => new Set(instruments.map((x) => x.id)), [instruments]);
  // Holdings and alerts keep their quotes even after their ticker leaves the watchlist.
  const ids = useMemo(() => [...new Set([...listed, ...positions.map((p) => p.symbol), ...alerts.map((a) => a.symbol)])], [listed, positions, alerts]);
  const live = useQuotes(ids);
  const history = useHistory(instrument.id, range);
  const analysis = useMemo(() => (history.data ? analyze(history.data.candles, history.data.interval) : null), [history.data]);
  const current = history.data !== null && history.data.id === instrument.id && history.data.range === range;
  const latest = useMemo(() => (history.data && analysis && current ? readouts(history.data.candles, analysis) : null), [history.data, analysis, current]);
  // The portfolio sits below the chart on every screen, so picking a position always brings the chart back.
  const onSelectPosition = useCallback(
    (id: string) => {
      select(id);
      document.getElementById("finance-chart")?.scrollIntoView({ behavior: "smooth", block: "start" });
    },
    [select],
  );
  const showAlerts = useCallback(() => document.getElementById("finance-alerts")?.scrollIntoView({ behavior: "smooth", block: "start" }), []);
  usePriceAlertWatcher(live.latest, showAlerts);
  const overview = OVERVIEW_IDS.flatMap((id) => instruments.find((x) => x.id === id) ?? []);

  const onSelect = useCallback(
    (id: string) => {
      select(id);
      // On a phone the chart sits above the list; bring it back into view.
      if (window.matchMedia("(max-width: 1023px)").matches) document.getElementById("finance-chart")?.scrollIntoView({ behavior: "smooth", block: "start" });
    },
    [select],
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-2 text-xs text-fg-muted">
        <p className="flex items-center gap-2" role="status">
          {live.unreachable ? (
            <>
              <WifiSlash className="size-3.5 text-warning" aria-hidden />
              <span className="text-warning">{t("finance.unreachable")}</span>
            </>
          ) : live.updatedAt ? (
            <>
              <span className="relative flex size-2" aria-hidden>
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-60 motion-reduce:hidden" />
                <span className="relative inline-flex size-2 rounded-full bg-success" />
              </span>
              <span className="font-medium text-fg">{t("finance.live")}</span>
              <span>{t("finance.updated", { time: formatAsOf(locale, new Date(live.updatedAt).toISOString()) })}</span>
            </>
          ) : (
            <span>{t("finance.loading")}</span>
          )}
        </p>
        <Button variant="ghost" size="sm" onClick={live.refresh}>
          <ArrowsClockwise className={cn(live.loading && "animate-spin")} />
          {t(live.unreachable ? "finance.retry" : "finance.refresh")}
        </Button>
      </div>

      <OverviewCards instruments={overview} quotes={live.quotes} loading={live.loading} onSelect={onSelect} />

      <div className="grid gap-4 lg:grid-cols-[364px_minmax(0,1fr)] lg:items-start">
        <ChartPanel instrument={instrument} quote={live.quotes[instrument.id]} history={history.data} analysis={analysis} error={history.error} loading={history.loading} onRetry={history.retry} className="lg:col-start-2 lg:row-start-1" />
        <Watchlist
          instruments={instruments}
          quotes={live.quotes}
          errors={live.errors}
          loading={live.loading}
          onSelect={onSelect}
          onAdd={() => setAdding(true)}
          className="lg:sticky lg:top-6 lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:max-h-[calc(100dvh-48px)]"
        />
        <IndicatorReadouts history={current ? history.data : null} readouts={latest} className="lg:col-start-2 lg:row-start-2" />
        <MarketOverview instrument={instrument} analysis={current ? analysis : null} quotes={live.quotes} watchlist={instruments} className="lg:col-start-2 lg:row-start-3" />
      </div>

      <div className="grid gap-4 lg:grid-cols-5 lg:items-start">
        <PortfolioCard instruments={instruments} quotes={live.quotes} loading={live.loading} onSelect={onSelectPosition} className="lg:col-span-3" />
        <AlertsCard instruments={instruments} quotes={live.quotes} className="lg:col-span-2" />
      </div>

      <p className="px-1 pb-2 text-[11.5px] leading-relaxed text-fg-subtle">{t("finance.attribution")}</p>
      <AddTickerDialog open={adding} onOpenChange={setAdding} listed={listed} />
    </div>
  );
}
