"use client";

import {
  AreaSeries,
  CandlestickSeries,
  ColorType,
  createChart,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  TickMarkType,
  type IChartApi,
  type ISeriesApi,
  type LineWidth,
  type MouseEventParams,
  type SeriesType,
  type Time,
  type UTCTimestamp,
} from "lightweight-charts";
import { useEffect, useRef, useSyncExternalStore } from "react";
import type { Locale } from "@/lib/types";
import { cn } from "@/lib/utils";
import { INTERVAL_SECONDS, type Analysis } from "../analysis";
import { formatBarTime, formatPrice, localeTag, tickLabel } from "../format";
import type { Series } from "../indicators";
import type { Candle, Interval } from "../market/types";
import type { ChartType, IndicatorId } from "../state";
import { BandFill, type BandPoint } from "./bandFill";
import { LINE, readPalette } from "./palette";

/** Sub-pane indicators, in the order their panes stack under the price pane. */
const PANE_INDICATORS: IndicatorId[] = ["rsi", "macd", "stoch", "atr", "adx", "roc", "williams", "mfi"];

/** Changes whenever the theme or the accent colour does, so the chart can re-read its palette. */
function subscribeTheme(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "style"] });
  return () => observer.disconnect();
}
const themeSnapshot = () => `${document.documentElement.dataset.theme}|${document.documentElement.style.cssText}`;

const t = (seconds: number) => seconds as UTCTimestamp;

function lineData(times: number[], series: Series) {
  const out: { time: UTCTimestamp; value: number }[] = [];
  for (let i = 0; i < series.length && i < times.length; i++) {
    const value = series[i];
    if (value !== null) out.push({ time: t(times[i]), value });
  }
  return out;
}

export function MarketChart({
  candles,
  analysis,
  datasetKey,
  visibleFrom,
  interval,
  chartType,
  indicators,
  hasVolume,
  decimals,
  locale,
  label,
  onHover,
  className,
}: {
  candles: Candle[];
  analysis: Analysis;
  /** Identifies instrument + range; the zoom is kept while it stays the same and reset when it changes. */
  datasetKey: string;
  visibleFrom: number;
  interval: Interval;
  chartType: ChartType;
  indicators: IndicatorId[];
  hasVolume: boolean;
  decimals: number;
  locale: Locale;
  label: string;
  onHover: (index: number | null) => void;
  className?: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<SeriesType>[]>([]);
  const shown = useRef<{ key: string; length: number }>({ key: "", length: 0 });
  const indexByTime = useRef(new Map<number, number>());
  const hover = useRef(onHover);
  const theme = useSyncExternalStore(subscribeTheme, themeSnapshot, () => "");
  const daily = interval === "1d" || interval === "1w";
  const enabled = indicators.join(",");

  useEffect(() => {
    hover.current = onHover;
  }, [onHover]);

  useEffect(() => {
    if (!host.current) return;
    const chart = createChart(host.current, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: "transparent" }, fontFamily: "inherit", fontSize: 11, attributionLogo: true },
      rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.14, bottom: 0.08 } },
      timeScale: { borderVisible: false, rightOffset: 2, minBarSpacing: 0.4 },
      crosshair: { mode: CrosshairMode.Normal },
      // A vertical swipe scrolls the page; horizontal drags and pinches move the chart.
      handleScroll: { vertTouchDrag: false },
    });
    chartRef.current = chart;
    const onMove = (param: MouseEventParams<Time>) => {
      const index = typeof param.time === "number" ? indexByTime.current.get(param.time) : undefined;
      hover.current(index ?? null);
    };
    chart.subscribeCrosshairMove(onMove);
    return () => {
      chart.unsubscribeCrosshairMove(onMove);
      chart.remove();
      chartRef.current = null;
      seriesRef.current = [];
      shown.current = { key: "", length: 0 };
    };
  }, []);

  // Theme, locale and time formatting are applied in place, so the zoom survives a theme switch.
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const p = readPalette();
    chart.applyOptions({
      layout: { textColor: p.text, panes: { separatorColor: p.border, separatorHoverColor: p.grid, enableResize: true } },
      grid: { vertLines: { color: p.grid }, horzLines: { color: p.grid } },
      crosshair: { vertLine: { color: p.crosshair, labelBackgroundColor: p.accent }, horzLine: { color: p.crosshair, labelBackgroundColor: p.accent } },
      localization: {
        locale: localeTag(locale),
        timeFormatter: (time: Time) => (typeof time === "number" ? formatBarTime(locale, time, daily) : String(time)),
        // Five-figure prices drop their decimals on the axis; the legend above the chart keeps them.
        priceFormatter: (price: number) => formatPrice(locale, price, Math.abs(price) >= 10_000 ? 0 : undefined),
      },
      timeScale: {
        timeVisible: !daily,
        secondsVisible: false,
        tickMarkFormatter: (time: Time, type: TickMarkType) =>
          typeof time === "number" ? tickLabel(locale, time, type === TickMarkType.Year ? "year" : type === TickMarkType.Month ? "month" : type === TickMarkType.DayOfMonth ? "day" : "time", daily) : null,
      },
    });
  }, [theme, locale, daily]);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || candles.length === 0) return;
    const p = readPalette();
    const scale = chart.timeScale();
    const previous = shown.current;
    const keep = previous.key === datasetKey ? scale.getVisibleLogicalRange() : null;

    for (const s of seriesRef.current) chart.removeSeries(s);
    const added: ISeriesApi<SeriesType>[] = [];
    const on = (id: IndicatorId) => indicators.includes(id);
    const times = candles.map((c) => c.time);
    indexByTime.current = new Map(times.map((time, i) => [time, i]));
    const priceFormat = { type: "price" as const, precision: decimals, minMove: 1 / 10 ** decimals };

    const main =
      chartType === "candles"
        ? chart.addSeries(CandlestickSeries, { upColor: p.up, downColor: p.down, borderUpColor: p.up, borderDownColor: p.down, wickUpColor: p.up, wickDownColor: p.down, priceFormat, priceLineColor: p.neutral })
        : chart.addSeries(AreaSeries, { lineColor: p.accent, topColor: p.accentTop, bottomColor: p.accentBottom, lineWidth: 2, priceFormat, priceLineColor: p.neutral });
    if (chartType === "candles") (main as ISeriesApi<"Candlestick">).setData(candles.map((c) => ({ time: t(c.time), open: c.open, high: c.high, low: c.low, close: c.close })));
    else (main as ISeriesApi<"Area">).setData(candles.map((c) => ({ time: t(c.time), value: c.close })));
    added.push(main);

    /** A line on the price pane that does not stretch the price scale when it sits far from the candles. */
    const overlay = (data: { time: UTCTimestamp; value: number }[], color: string, lineWidth: LineWidth = 2, lineStyle = LineStyle.Solid, autoscale = false) => {
      const s = chart.addSeries(LineSeries, { color, lineWidth, lineStyle, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, priceFormat, ...(autoscale ? {} : { autoscaleInfoProvider: () => null }) });
      s.setData(data);
      added.push(s);
      return s;
    };

    if (on("volume") && hasVolume) {
      const volume = chart.addSeries(HistogramSeries, { priceScaleId: "volume", priceFormat: { type: "volume" }, priceLineVisible: false, lastValueVisible: false });
      volume.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 }, visible: false });
      volume.setData(candles.flatMap((c) => (c.volume === undefined ? [] : [{ time: t(c.time), value: c.volume, color: c.close >= c.open ? p.upSoft : p.downSoft }])));
      added.push(volume);
    }
    if (on("bb")) {
      const band: BandPoint[] = [];
      candles.forEach((c, i) => {
        const upper = analysis.bb.upper[i];
        const lower = analysis.bb.lower[i];
        if (upper !== null && lower !== null) band.push({ time: t(c.time), a: upper, b: lower });
      });
      main.attachPrimitive(new BandFill(band, LINE.bbFill, LINE.bbFill));
      overlay(lineData(times, analysis.bb.upper), LINE.bb, 1, LineStyle.Solid, true);
      overlay(lineData(times, analysis.bb.middle), LINE.bb, 1, LineStyle.Dashed);
      overlay(lineData(times, analysis.bb.lower), LINE.bb, 1, LineStyle.Solid, true);
    }
    if (on("ichimoku")) {
      const step = INTERVAL_SECONDS[interval];
      const last = times[times.length - 1];
      const projected = [...times, ...Array.from({ length: analysis.ichimoku.displacement }, (_, k) => last + (k + 1) * step)];
      const cloud: BandPoint[] = [];
      projected.forEach((time, i) => {
        const a = analysis.ichimoku.spanA[i];
        const b = analysis.ichimoku.spanB[i];
        if (a !== null && b !== null) cloud.push({ time: t(time), a, b });
      });
      main.attachPrimitive(new BandFill(cloud, LINE.cloudUp, LINE.cloudDown));
      overlay(lineData(projected, analysis.ichimoku.spanA), LINE.spanA, 1);
      overlay(lineData(projected, analysis.ichimoku.spanB), LINE.spanB, 1);
      overlay(lineData(times, analysis.ichimoku.tenkan), LINE.tenkan, 1);
      overlay(lineData(times, analysis.ichimoku.kijun), LINE.kijun, 1);
      overlay(lineData(times, analysis.ichimoku.chikou), LINE.chikou, 1, LineStyle.Dotted);
    }
    if (on("ema")) {
      overlay(lineData(times, analysis.ema20), LINE.ema20);
      overlay(lineData(times, analysis.ema50), LINE.ema50);
      overlay(lineData(times, analysis.ema200), LINE.ema200);
    }
    if (on("sma")) overlay(lineData(times, analysis.sma50), LINE.sma50);
    if (on("donchian")) {
      overlay(lineData(times, analysis.donchian.upper), LINE.donchian, 1, LineStyle.Solid, true);
      overlay(lineData(times, analysis.donchian.middle), LINE.donchian, 1, LineStyle.Dashed);
      overlay(lineData(times, analysis.donchian.lower), LINE.donchian, 1, LineStyle.Solid, true);
    }
    if (on("vwap") && hasVolume) overlay(lineData(times, analysis.vwap), LINE.vwap, 2, LineStyle.Dashed);

    let pane = 0;
    const paneLine = (index: number, data: { time: UTCTimestamp; value?: number }[], color: string, title: string, precision: number, last = true) => {
      const s = chart.addSeries(LineSeries, { color, lineWidth: 2, title, priceLineVisible: false, lastValueVisible: last, crosshairMarkerVisible: false, priceFormat: { type: "price", precision, minMove: 1 / 10 ** precision } }, index);
      s.setData(data);
      added.push(s);
      return s;
    };
    const level = (s: ISeriesApi<"Line">, price: number) => s.createPriceLine({ price, color: p.neutral, lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: false });

    if (on("rsi")) {
      const s = paneLine(++pane, lineData(times, analysis.rsi), LINE.rsi, "RSI", 1);
      level(s, 70);
      level(s, 30);
    }
    if (on("macd")) {
      const index = ++pane;
      const histogram = chart.addSeries(HistogramSeries, { priceLineVisible: false, lastValueVisible: false, priceFormat }, index);
      histogram.setData(lineData(times, analysis.macd.histogram).map((d) => ({ ...d, color: d.value >= 0 ? p.upSoft : p.downSoft })));
      added.push(histogram);
      paneLine(index, lineData(times, analysis.macd.macd), LINE.macd, "MACD", decimals);
      paneLine(index, lineData(times, analysis.macd.signal), LINE.signal, "", decimals, false);
    }
    if (on("stoch")) {
      const index = ++pane;
      const k = paneLine(index, lineData(times, analysis.stoch.k), LINE.stochK, "%K", 1);
      paneLine(index, lineData(times, analysis.stoch.d), LINE.stochD, "%D", 1, false);
      level(k, 80);
      level(k, 20);
    }
    if (on("atr")) paneLine(++pane, lineData(times, analysis.atr), LINE.atr, "ATR", decimals);
    if (on("adx")) {
      const index = ++pane;
      const s = paneLine(index, lineData(times, analysis.dmi.adx), LINE.adx, "ADX", 1);
      paneLine(index, lineData(times, analysis.dmi.plus), p.up, "+DI", 1, false);
      paneLine(index, lineData(times, analysis.dmi.minus), p.down, "−DI", 1, false);
      level(s, 25);
    }
    if (on("roc")) level(paneLine(++pane, lineData(times, analysis.roc), LINE.roc, "ROC %", 2), 0);
    if (on("williams")) {
      const s = paneLine(++pane, lineData(times, analysis.williams), LINE.williams, "Williams %R", 1);
      level(s, -20);
      level(s, -80);
    }
    if (on("mfi") && hasVolume) {
      const data = times.map((time, i) => {
        const value = analysis.mfi[i];
        return value === null ? { time: t(time) } : { time: t(time), value };
      });
      const s = paneLine(++pane, data, LINE.mfi, "MFI", 1);
      level(s, 20);
      level(s, 80);
    }

    seriesRef.current = added;
    const panes = chart.panes();
    panes.forEach((x, i) => x.setStretchFactor(i === 0 ? 3.2 : 1));

    const future = on("ichimoku") ? analysis.ichimoku.displacement : 0;
    if (keep) {
      // Same instrument and range: keep the user's zoom, following new bars as they arrive.
      const grown = candles.length - previous.length;
      scale.setVisibleLogicalRange({ from: keep.from + grown, to: keep.to + grown });
    } else {
      const first = Math.max(
        0,
        times.findIndex((time) => time >= visibleFrom),
      );
      scale.setVisibleLogicalRange({ from: first - 0.5, to: candles.length - 1 + Math.max(2, Math.min(future, 14)) });
    }
    shown.current = { key: datasetKey, length: candles.length };
    // `theme` is a dependency so colours are re-read; `enabled` stands in for the indicator list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candles, analysis, datasetKey, visibleFrom, interval, chartType, enabled, hasVolume, decimals, theme]);

  const subPanes = PANE_INDICATORS.filter((id) => indicators.includes(id) && (id !== "mfi" || hasVolume)).length;
  return (
    <div
      ref={host}
      role="figure"
      aria-label={label}
      className={cn("h-(--chart-h) w-full touch-pan-y [--chart-h:calc(320px+var(--panes)*96px)] sm:[--chart-h:calc(420px+var(--panes)*120px)]", className)}
      style={{ "--panes": subPanes } as React.CSSProperties}
    />
  );
}
