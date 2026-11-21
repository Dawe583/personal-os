"use client";

import { ArrowsClockwise, ChartBar } from "@/components/icons";
import { Button, Card, CardHeader } from "@/components/ui/primitives";
import { useLocale, useT } from "@/lib/i18n";
import { formatAsOf, formatBarTime, formatPercent } from "./format";
import { SECTOR_IDS } from "./market/instruments";
import { sectorSnapshot } from "./market/sectors";
import { Pill, Shimmer, toneOf } from "./parts";
import { useQuotes } from "./useMarket";

export function SectorDashboard() {
  const t = useT();
  const locale = useLocale();
  const live = useQuotes(SECTOR_IDS, { spark: false });
  const { changes, up, down, flat, session } = sectorSnapshot(live.quotes, new Set(Object.keys(live.errors)), live.unreachable);
  return (
    <Card className="min-w-0">
      <CardHeader icon={<ChartBar />} title={t("finance.sectors.title")} action={
        <Button variant="ghost" size="sm" onClick={live.refresh} aria-label={t("finance.sectors.refresh")} disabled={live.loading}>
          <ArrowsClockwise aria-hidden />
        </Button>
      } />
      <p className="mb-3 text-sm text-fg-muted">{t("finance.sectors.description")}</p>
      {session !== null ? (
        <div className="mb-3 flex flex-wrap items-center gap-1.5">
          <Pill tone="up">{t("finance.sectors.up", { count: up })}</Pill>
          <Pill tone="down">{t("finance.sectors.down", { count: down })}</Pill>
          <Pill tone="neutral">{t("finance.sectors.flat", { count: flat })}</Pill>
          <span className="ml-1 text-xs text-fg-muted">{t("finance.sectors.coverage", { count: up + down + flat, total: SECTOR_IDS.length, date: formatBarTime(locale, session, true) })}</span>
        </div>
      ) : (
        <p className="mb-3 text-xs text-fg-muted" role="status">{t(live.loading ? "finance.loading" : "finance.sectors.unavailable")}</p>
      )}
      <ul className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-4">
        {changes.map(({ id, quote, change }) => (
          <li key={id} className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 rounded-xl border border-hairline bg-fill px-3 py-2"
            title={quote ? t("finance.marketSource", { source: quote.source.label, date: quote.sessionDate ? formatBarTime(locale, Date.parse(quote.sessionDate) / 1000, true) : formatAsOf(locale, quote.asOf) }) : undefined}>
            <span className="min-w-0">
              <span className="block text-xs font-semibold">{t(`finance.sectors.name.${id}`)}</span>
              <span className="block text-[11px] text-fg-muted">{id}</span>
            </span>
            {change !== null ? <Pill tone={toneOf(change)}>{formatPercent(locale, change)}</Pill> : live.loading ? <Shimmer className="h-4 w-12" /> : (
              <span className="text-xs text-fg-muted">{t(quote ? "finance.sectors.notRanked" : "finance.noQuote")}</span>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}
