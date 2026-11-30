"use client";

import { ArrowsClockwise, ChartBar, ChartLine, Warning } from "@/components/icons";
import { memo, useState } from "react";
import { Button, Card, EmptyState, Segmented } from "@/components/ui/primitives";
import { useLocale, useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { Analysis } from "./analysis";
import { MarketChart } from "./chart/MarketChart";
import { LINE } from "./chart/palette";
import { formatAsOf, formatBarTime, formatChange, formatPercent, formatPrice, formatVolume, priceDecimals } from "./format";
import type { Series } from "./indicators";
import { RANGES, type HistoryResponse, type Instrument, type MarketError, type MarketQuote, type RangeId } from "./market/types";
import { ChangePill, CLASS_ICON, displaySymbol, instrumentName, Pill, ProxyBadge, Shimmer, TagBadge, TONE_TEXT, toneOf } from "./parts";
import { INDICATOR_IDS, useFinance, VOLUME_INDICATORS, type ChartType, type IndicatorId } from "./state";

const Chart = memo(MarketChart);

const CHIP_LABEL: Record<Exclude<IndicatorId, "volume">, string> = { ema: "EMA", sma: "SMA", bb: "BB", donchian: "Donchian", vwap: "VWAP", ichimoku: "Ichimoku", rsi: "RSI", macd: "MACD", stoch: "Stoch", atr: "ATR", adx: "ADX", roc: "ROC", williams: "Williams %R", mfi: "MFI" };

export function ChartPanel({
  instrument,
  quote,
  history,
  analysis,
  error,
  loading,
  onRetry,
  className,
}: {
  instrument: Instrument;
  quote: MarketQuote | undefined;
  /** May still be the previous instrument's bars while the selected one loads. */
  history: HistoryResponse | null;
  analysis: Analysis | null;
  error: MarketError | null;
  loading: boolean;
  onRetry: () => void;
  className?: string;
}) {
  const t = useT();
  const locale = useLocale();
  const range = useFinance((s) => s.range);
  const setRange = useFinance((s) => s.setRange);
  const chartType = useFinance((s) => s.chartType);
  const setChartType = useFinance((s) => s.setChartType);
  const indicators = useFinance((s) => s.indicators);
  const toggle = useFinance((s) => s.toggleIndicator);
  const [hover, setHover] = useState<number | null>(null);

  const name = instrumentName(t, instrument);
  const Icon = CLASS_ICON[instrument.assetClass];
  const current = history !== null && history.id === instrument.id && history.range === range;
  const candles = history?.candles ?? [];
  const index = hover !== null && hover < candles.length ? hover : candles.length - 1;
  const bar = candles[index];
  const daily = history ? history.interval === "1d" || history.interval === "1w" : true;
  const decimals = priceDecimals(bar?.close ?? quote?.price ?? 100);
  const price = (v: number) => formatPrice(locale, v, decimals);
  const on = (id: IndicatorId) => indicators.includes(id);
  const volumeMissing = current && !history.hasVolume;

  // Only what the feed actually reports; a missing figure is left out instead of shown as a dash.
  const stats: { label: string; value: string }[] = quote
    ? [
        ...(quote.previousClose !== null ? [{ label: t(quote.changeBasis === "24h" ? "finance.stat.reference24h" : "finance.stat.previousClose"), value: formatPrice(locale, quote.previousClose) }] : []),
        ...(quote.low !== null && quote.high !== null ? [{ label: t(quote.changeBasis === "24h" ? "finance.stat.range24h" : "finance.stat.dayRange"), value: `${formatPrice(locale, quote.low)} – ${formatPrice(locale, quote.high)}` }] : []),
        ...(quote.open !== null ? [{ label: t("finance.stat.open"), value: formatPrice(locale, quote.open) }] : []),
        ...(quote.extended ? [{ label: t(`finance.state.${quote.extended.session}`), value: `${formatPrice(locale, quote.extended.price)} (${formatPercent(locale, quote.extended.changePct)})` }] : []),
        ...(quote.volume !== null ? [{ label: t("finance.indicator.volume"), value: `${formatVolume(locale, quote.volume)}${instrument.assetClass === "crypto" ? ` ${instrument.id.replace(/USD$/, "")}` : ""}` }] : []),
      ]
    : [];

  const overlays: { label: string; color: string; series: Series }[] =
    analysis && current
      ? [
          ...(on("ema")
            ? [
                { label: "EMA 12", color: LINE.ema12, series: analysis.ema12 },
                { label: "EMA 26", color: LINE.ema26, series: analysis.ema26 },
                { label: "EMA 20", color: LINE.ema20, series: analysis.ema20 },
                { label: "EMA 50", color: LINE.ema50, series: analysis.ema50 },
                { label: "EMA 200", color: LINE.ema200, series: analysis.ema200 },
              ]
            : []),
          ...(on("sma")
            ? [
                { label: "SMA 20", color: LINE.sma20, series: analysis.sma20 },
                { label: "SMA 50", color: LINE.sma50, series: analysis.sma50 },
                { label: "SMA 200", color: LINE.sma200, series: analysis.sma200 },
              ]
            : []),
          ...(on("bb")
            ? [
                { label: "BB ↑", color: LINE.bb, series: analysis.bb.upper },
                { label: "BB ↓", color: LINE.bb, series: analysis.bb.lower },
              ]
            : []),
          ...(on("donchian")
            ? [
                { label: "DC ↑", color: LINE.donchian, series: analysis.donchian.upper },
                { label: "DC ↓", color: LINE.donchian, series: analysis.donchian.lower },
              ]
            : []),
          ...(on("vwap") && history.hasVolume ? [{ label: "VWAP", color: LINE.vwap, series: analysis.vwap }] : []),
          ...(on("ichimoku")
            ? [
                { label: "Tenkan", color: LINE.tenkan, series: analysis.ichimoku.tenkan },
                { label: "Kijun", color: LINE.kijun, series: analysis.ichimoku.kijun },
              ]
            : []),
        ]
      : [];

  return (
    <Card id="finance-chart" className={cn("scroll-mt-4 p-0", className)}>
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 px-5 pt-5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-accent-soft text-accent-text">
            <Icon className="size-5" />
          </span>
          <div className="min-w-0">
            <h2 className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[18px] leading-tight font-semibold tracking-tight">
              <span className="truncate">{name}</span>
              {instrument.proxyFor && <ProxyBadge target={instrument.proxyFor} />}
              {instrument.assetClass === "metal" && <TagBadge>{t("finance.spot")}</TagBadge>}
              {instrument.custom && <TagBadge>{t("finance.custom")}</TagBadge>}
            </h2>
            <p className="mt-0.5 truncate text-[12.5px] text-fg-muted">
              {displaySymbol(instrument)} · {t(`finance.class.${instrument.assetClass}`)} · {t(`finance.unit.${instrument.unit}`, { currency: quote?.currency ?? instrument.currency })}
            </p>
          </div>
        </div>
        <div className="flex min-w-0 flex-col items-start sm:items-end">
          {quote ? (
            <>
              <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                <span className={cn("tabular text-[30px] leading-none font-semibold tracking-[-0.03em]", quote.stale && "text-fg-muted")}>{formatPrice(locale, quote.price)}</span>
                <span className={cn("tabular text-sm font-semibold", TONE_TEXT[toneOf(quote.change)])}>{formatChange(locale, quote.change, quote.price)}</span>
                <ChangePill percent={quote.changePct} basis={quote.changeBasis} />
              </div>
              <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-fg-muted">
                {quote.stale ? <Pill tone="warn">{t("finance.staleBadge")}</Pill> : <span className={cn("size-1.5 rounded-full", quote.marketState === "open" || quote.marketState === "24h" ? "bg-success" : "bg-fg-subtle")} aria-hidden />}
                <span>{t(`finance.state.${quote.marketState}`)}</span>
                <span aria-hidden>·</span>
                <span>{t("finance.asOf", { time: formatAsOf(locale, quote.asOf) })}</span>
              </p>
            </>
          ) : (
            <>
              <Shimmer className="h-[30px] w-40" />
              <Shimmer className="mt-2 h-4 w-28" />
            </>
          )}
        </div>
      </header>

      {instrument.proxyFor && (
        <p className="mx-5 mt-3 flex items-start gap-2 rounded-xl bg-warning/10 px-3 py-2 text-[12.5px] leading-snug text-warning">
          <Warning className="mt-px size-3.5 shrink-0" aria-hidden />
          {t(`finance.proxy.${instrument.proxyFor}`)}
        </p>
      )}

      {stats.length > 0 && (
        <dl className="mt-4 grid grid-cols-2 gap-x-5 gap-y-2.5 border-y border-hairline px-5 py-3 sm:grid-cols-4">
          {stats.map((s) => (
            <div key={s.label} className="flex min-w-0 flex-col">
              <dt className="text-[11px] font-medium text-fg-subtle">{s.label}</dt>
              <dd className="tabular text-[13px] font-semibold">{s.value}</dd>
            </div>
          ))}
        </dl>
      )}

      <div className="flex flex-wrap items-center gap-2 px-5 pt-4">
        <Segmented<RangeId> label={t("finance.rangeLabel")} value={range} onChange={setRange} options={RANGES.map((r) => ({ value: r, label: t(`finance.range.${r}`) }))} className="max-sm:w-full" />
        <Segmented<ChartType>
          label={t("finance.chartType")}
          value={chartType}
          onChange={setChartType}
          options={[
            { value: "candles", label: <span className="max-sm:sr-only">{t("finance.chart.candles")}</span>, icon: <ChartBar />, title: t("finance.chart.candles") },
            { value: "area", label: <span className="max-sm:sr-only">{t("finance.chart.area")}</span>, icon: <ChartLine />, title: t("finance.chart.area") },
          ]}
        />
        {current && <span className="ml-auto text-xs text-fg-subtle">{t(`finance.interval.${history.interval}`)}</span>}
      </div>

      <div role="group" aria-label={t("finance.indicators")} className="scrollbar-none mx-5 mt-3 flex gap-1 overflow-x-auto rounded-xl bg-fill p-1.5 sm:flex-wrap">
        {INDICATOR_IDS.map((id) => {
          const active = on(id);
          const blocked = volumeMissing && VOLUME_INDICATORS.includes(id);
          return (
            <button
              key={id}
              type="button"
              aria-pressed={active && !blocked}
              disabled={blocked}
              title={blocked ? t("finance.needsVolume") : undefined}
              onClick={() => toggle(id)}
              className={cn(
                "h-8 shrink-0 rounded-lg px-2.5 text-xs font-medium whitespace-nowrap transition-colors disabled:opacity-40",
                active && !blocked ? "bg-bg-elevated text-accent-text shadow-pill" : "text-fg-muted hover:bg-fill-strong hover:text-fg",
              )}
            >
              {id === "volume" ? t("finance.indicator.volume") : CHIP_LABEL[id]}
            </button>
          );
        })}
      </div>

      <div className="relative px-2 pt-2 pb-2 sm:px-3">
        {history && analysis && candles.length > 0 ? (
          <>
            {bar && (
              <div className="tabular pointer-events-none absolute top-3 left-5 z-[3] flex max-w-[calc(100%-96px)] flex-col gap-1 text-[11.5px] leading-tight">
                <p className="flex flex-wrap gap-x-2.5 gap-y-0.5 font-medium text-fg-muted">
                  <span className="text-fg">{formatBarTime(locale, bar.time, daily)}</span>
                  <span>O {price(bar.open)}</span>
                  <span>H {price(bar.high)}</span>
                  <span>L {price(bar.low)}</span>
                  <span className={TONE_TEXT[toneOf(bar.close - bar.open)]}>C {price(bar.close)}</span>
                  {bar.volume !== undefined && <span>Vol {formatVolume(locale, bar.volume)}</span>}
                </p>
                {overlays.length > 0 && (
                  <p className="flex flex-wrap gap-x-2.5 gap-y-0.5 font-medium max-sm:hidden">
                    {overlays.map((o) => {
                      const value = o.series[index];
                      return (
                        <span key={o.label} style={{ color: o.color }}>
                          {o.label} {value === null || value === undefined ? "—" : price(value)}
                        </span>
                      );
                    })}
                  </p>
                )}
              </div>
            )}
            <Chart
              candles={candles}
              analysis={analysis}
              datasetKey={`${history.id}|${history.range}`}
              visibleFrom={history.visibleFrom}
              interval={history.interval}
              chartType={chartType}
              indicators={indicators}
              hasVolume={history.hasVolume}
              decimals={decimals}
              locale={locale}
              label={t("finance.chartLabel", { name, range: t(`finance.range.${history.range}`) })}
              onHover={setHover}
              className={cn("transition-opacity", !current && "opacity-40")}
            />
            {!current && !error && (
              <p role="status" className="absolute inset-0 grid place-items-center text-sm font-medium text-fg-muted">
                {t("finance.loading")}
              </p>
            )}
          </>
        ) : error ? null : (
          <div role="status" aria-label={t("finance.loading")} className="grid h-[320px] place-items-center sm:h-[420px]">
            <Shimmer className="h-[86%] w-[96%] rounded-2xl" />
          </div>
        )}
        {error && !current && (
          <EmptyState
            className={cn("h-[320px] sm:h-[420px]", history && "absolute inset-0 h-auto sm:h-auto")}
            icon={<Warning />}
            title={t(`finance.error.${error.code}`)}
            action={
              <Button onClick={onRetry} disabled={loading}>
                <ArrowsClockwise />
                {t("finance.retry")}
              </Button>
            }
          />
        )}
      </div>

      {current && (
        <footer className="flex flex-col gap-1.5 border-t border-hairline px-5 py-3 text-xs leading-snug text-fg-muted">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {history.stale && <Pill tone="warn">{t("finance.staleBadge")}</Pill>}
            <span>{t("finance.source", { source: history.source.label, venue: history.source.venue })}</span>
            <span aria-hidden>·</span>
            <span>{history.stale || error ? t("finance.stale", { time: formatAsOf(locale, history.asOf) }) : t("finance.updated", { time: formatAsOf(locale, history.asOf) })}</span>
          </p>
          {history.volumeNote && <p>{t(history.volumeNote === "intraday_unverified" ? "finance.note.volumeIntraday" : "finance.note.volumeNone")}</p>}
          {history.truncated && <p>{t("finance.note.truncated")}</p>}
        </footer>
      )}
    </Card>
  );
}
