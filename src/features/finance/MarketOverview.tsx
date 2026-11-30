"use client";

import { Gauge, ShareNetwork } from "@/components/icons";
import { Card, CardHeader, Stat } from "@/components/ui/primitives";
import { useLocale, useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { useMemo } from "react";
import type { Analysis } from "./analysis";
import { formatPercent, formatPlain } from "./format";
import { correlation } from "./indicators";
import { SECTOR_IDS } from "./market/instruments";
import { sectorSnapshot } from "./market/sectors";
import type { AssetClass, Instrument, MarketQuote } from "./market/types";
import { Pill, Shimmer } from "./parts";
import { useQuotes } from "./useMarket";

type Regime = "riskOn" | "neutral" | "riskOff";

const REGIME_TONE: Record<Regime, "up" | "neutral" | "down"> = { riskOn: "up", neutral: "neutral", riskOff: "down" };

/** Position of the breadth needle on a −1 … +1 scale; balanced lists sit in the middle band. */
function regimeOf(score: number): Regime {
  return score > 0.2 ? "riskOn" : score < -0.2 ? "riskOff" : "neutral";
}

/**
 * The market at a glance: sector breadth turned into a regime gauge, the selected instrument's
 * risk/return summary, and how the watchlist's sparklines correlate into a diversification read.
 */
export function MarketOverview({
  instrument,
  analysis,
  quotes,
  watchlist,
  className,
}: {
  instrument: Instrument;
  analysis: Analysis | null;
  quotes: Record<string, MarketQuote>;
  watchlist: Instrument[];
  className?: string;
}) {
  const t = useT();
  const locale = useLocale();
  const sectors = useQuotes(SECTOR_IDS, { spark: false });
  const { up, down, flat } = useMemo(
    () => sectorSnapshot(sectors.quotes, new Set(Object.keys(sectors.errors)), sectors.unreachable),
    [sectors.quotes, sectors.errors, sectors.unreachable],
  );
  const sectorsCounted = up + down + flat;

  // Watchlist breadth: instruments with a usable quote, split by the sign of their move.
  const list = useMemo(() => {
    const usable = watchlist.map((x) => quotes[x.id]).filter((q): q is MarketQuote => q !== undefined && !q.stale && Number.isFinite(q.changePct));
    const rising = usable.filter((q) => q.changePct > 0).length;
    const falling = usable.filter((q) => q.changePct < 0).length;
    return { usable: usable.length, rising, falling };
  }, [watchlist, quotes]);

  const breadthTotal = sectorsCounted || list.usable;
  const score = sectorsCounted ? (up - down) / sectorsCounted : list.usable ? (list.rising - list.falling) / list.usable : null;
  const regime = score === null ? null : regimeOf(score);

  // Correlation and diversification come from the sparklines already fetched for the watchlist rows.
  const corr = useMemo(() => {
    const series = watchlist.flatMap((x) => {
      const spark = quotes[x.id]?.spark;
      return spark && spark.length >= 9 ? [{ id: x.id, assetClass: x.assetClass, spark }] : [];
    });
    let best: { a: string; b: string; r: number } | null = null;
    let worst: { a: string; b: string; r: number } | null = null;
    let sum = 0;
    let pairs = 0;
    for (let i = 0; i < series.length; i++)
      for (let j = i + 1; j < series.length; j++) {
        const r = correlation(series[i].spark, series[j].spark, 8);
        if (r === null) continue;
        pairs++;
        sum += r;
        if (!best || r > best.r) best = { a: series[i].id, b: series[j].id, r };
        if (!worst || r < worst.r) worst = { a: series[i].id, b: series[j].id, r };
      }
    const classes = new Map<AssetClass, number>();
    watchlist.forEach((x) => classes.set(x.assetClass, (classes.get(x.assetClass) ?? 0) + 1));
    const shares = [...classes.entries()].map(([cls, n]) => ({ cls, share: n / Math.max(1, watchlist.length) })).sort((a, b) => b.share - a.share);
    // Average pairwise correlation is a compact diversification score: low links spread the risk, high links stack it.
    const average = pairs ? sum / pairs : null;
    return { pairs, average, best, worst, shares, seriesCount: series.length };
  }, [watchlist, quotes]);

  const diversification = corr.average === null ? null : corr.average < 0.35 ? "spread" : corr.average < 0.7 ? "balanced" : "stacked";
  const risk = analysis?.risk ?? null;
  const pct = (v: number) => formatPercent(locale, v * 100);

  return (
    <Card className={cn("min-w-0", className)}>
      <CardHeader icon={<Gauge />} title={t("finance.overview.title")} />
      <p className="-mt-2 mb-4 text-[12.5px] text-fg-muted">{t("finance.overview.description")}</p>
      <div className="grid gap-4 md:grid-cols-3">
        {/* Breadth: sector ETFs when they reported, the watchlist otherwise, as a regime needle. */}
        <section aria-label={t("finance.overview.breadth")} className="flex flex-col gap-2 rounded-2xl border border-hairline bg-fill p-3">
          <span className="text-xs font-semibold tracking-wide text-fg-muted uppercase">{t("finance.overview.breadth")}</span>
          {score === null || regime === null ? (
            sectors.loading ? <Shimmer className="h-8 w-32" /> : <p className="text-xs text-fg-muted">{t("finance.sectors.unavailable")}</p>
          ) : (
            <>
              <div className="relative mt-1 h-2.5 rounded-full bg-gradient-to-r from-danger/60 via-fill-strong to-success/60" role="img" aria-label={regime ? t(`finance.overview.regime.${regime}`) : undefined}>
                <span
                  className="absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-bg bg-fg shadow transition-[left] duration-500 ease-out"
                  style={{ left: `${(score + 1) * 50}%` }}
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <Pill tone={REGIME_TONE[regime]}>{t(`finance.overview.regime.${regime}`)}</Pill>
                <span className="text-[11px] text-fg-subtle">
                  {sectorsCounted ? t("finance.overview.sectorBreadth", { up, down, flat }) : t("finance.overview.listBreadth", { up: list.rising, down: list.falling, total: list.usable })}
                </span>
              </div>
            </>
          )}
        </section>

        {/* Risk/return of the instrument on the chart, annualized from its own bars. */}
        <section aria-label={t("finance.overview.risk")} className="flex flex-col gap-2 rounded-2xl border border-hairline bg-fill p-3">
          <span className="text-xs font-semibold tracking-wide text-fg-muted uppercase">{t("finance.overview.risk")}</span>
          {!risk ? (
            <Shimmer className="h-14 w-full" />
          ) : (
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[12.5px]">
              <div className="contents">
                <dt className="text-fg-muted">{t("finance.overview.return")}</dt>
                <dd className="tabular text-right font-semibold">{risk.periodReturn === null ? "—" : pct(risk.periodReturn)}</dd>
              </div>
              <div className="contents">
                <dt className="text-fg-muted">{t("finance.overview.volatility")}</dt>
                <dd className="tabular text-right font-semibold">{risk.annualizedVolatility === null ? "—" : pct(risk.annualizedVolatility)}</dd>
              </div>
              <div className="contents">
                <dt className="text-fg-muted">{t("finance.overview.maxDrawdown")}</dt>
                <dd className="tabular text-right font-semibold">{pct(risk.drawdown.depth)}</dd>
              </div>
              <div className="contents">
                <dt className="text-fg-muted">{t("finance.overview.sharpe")}</dt>
                <dd className="tabular text-right font-semibold">{risk.sharpe === null ? "—" : formatPlain(locale, risk.sharpe)}</dd>
              </div>
            </dl>
          )}
          <span className="mt-auto text-[11px] text-fg-subtle">{t("finance.overview.riskHint", { symbol: instrument.id })}</span>
        </section>

        {/* Diversification: how the watchlist's sparklines move together and how it splits by class. */}
        <section aria-label={t("finance.overview.diversification")} className="flex flex-col gap-2 rounded-2xl border border-hairline bg-fill p-3">
          <span className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-fg-muted uppercase">
            <ShareNetwork className="size-3.5" aria-hidden />
            {t("finance.overview.diversification")}
          </span>
          {corr.average === null ? (
            sectors.loading ? <Shimmer className="h-8 w-32" /> : <p className="text-xs text-fg-muted">{t("finance.overview.corrUnavailable")}</p>
          ) : (
            <>
              <div className="flex items-center gap-2">
                <Pill tone={diversification === "stacked" ? "warn" : diversification === "spread" ? "up" : "neutral"}>{diversification ? t(`finance.overview.corr.${diversification}`) : null}</Pill>
                <span className="tabular text-[11px] text-fg-subtle">{t("finance.overview.avgCorr", { value: corr.average.toFixed(2) })}</span>
              </div>
              {corr.worst && (
                <span className="text-[11px] text-fg-subtle">
                  {t("finance.overview.mostLinked", { a: corr.best!.a, b: corr.best!.b, value: corr.best!.r.toFixed(2) })}
                  {" · "}
                  {t("finance.overview.leastLinked", { a: corr.worst.a, b: corr.worst.b, value: corr.worst.r.toFixed(2) })}
                </span>
              )}
            </>
          )}
          <div className="mt-auto flex h-2 overflow-hidden rounded-full" role="img" aria-label={t("finance.overview.classMix")}>
            {corr.shares.map(({ cls, share }) => (
              <span key={cls} className="h-full" style={{ width: `${share * 100}%`, background: CLASS_FILL[cls] ?? "var(--fg-muted)" }} title={t(`finance.class.${cls}`)} />
            ))}
          </div>
          <span className="flex flex-wrap gap-x-2 gap-y-0.5 text-[10.5px] text-fg-subtle">
            {corr.shares.map(({ cls, share }) => (
              <span key={cls}>
                 {t(`finance.class.${cls}`)} {Math.round(share * 100)}&nbsp;%
              </span>
            ))}
          </span>
        </section>
      </div>
    </Card>
  );
}

const CLASS_FILL: Record<string, string> = {
  index: "var(--accent)",
  stock: "var(--success)",
  etf: "var(--warning)",
  metal: "var(--fg-muted)",
  fx: "#5b8def",
  crypto: "#8b5cf6",
};
