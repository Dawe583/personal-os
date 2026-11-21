"use client";

import { ArrowsClockwise } from "@/components/icons";
import { Button, Card, CardHeader } from "@/components/ui/primitives";
import { useLocale, useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { formatBarTime, formatPercent, formatPrice, localeTag } from "./format";
import { macroChange, MACRO_GROUP_IDS, MACRO_GROUPS, MACRO_IDS, MACRO_METRICS, MACRO_SOURCES, type MacroId, type MacroResponse, type Observation } from "./market/macroSeries";
import { Pill, Shimmer } from "./parts";
import { useMacro } from "./useMarket";

function Trend({ points }: { points: Observation[] }) {
  if (points.length < 2) return null;
  const values = points.map((p) => p.value);
  const low = Math.min(...values);
  const span = Math.max(...values) - low;
  const path = values.map((value, i) => `${2 + (i / (values.length - 1)) * 96},${span > 0 ? 23 - ((value - low) / span) * 20 : 13}`).join(" ");
  return (
    <svg aria-hidden="true" viewBox="0 0 100 26" className="h-7 w-16 shrink-0 text-accent-text sm:w-20">
      <polyline points={path} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function MacroTile({ id, reading, loading, failed }: { id: MacroId; reading: MacroResponse["readings"][MacroId]; loading: boolean; failed: boolean }) {
  const t = useT();
  const locale = useLocale();
  const unit = MACRO_METRICS[id].unit;
  const bp = (value: number, signed = false) => t("finance.macro.basisPoints", {
    value: new Intl.NumberFormat(localeTag(locale), { signDisplay: signed ? "exceptZero" : "auto" }).format(value),
  });
  const valueLabel = (value: number) => unit === "basisPoints" ? bp(value) : unit === "percent" ? formatPercent(locale, value, false) : formatPrice(locale, value, value < 10 ? 4 : 2);
  const printDate = (date: string) => date.length === 7
    ? new Intl.DateTimeFormat(localeTag(locale), { timeZone: "UTC", month: "short", year: "numeric" }).format(new Date(`${date}-01T00:00:00Z`))
    : formatBarTime(locale, Date.parse(date) / 1000, true);
  const change = reading?.previous ? macroChange(id, reading.latest.value, reading.previous.value) : null;

  return (
    <li className="min-w-0 rounded-2xl border border-hairline bg-fill px-3.5 py-3">
      <p className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs font-semibold text-fg-muted">
        <span>{t(`finance.macro.metric.${id}`)}</span>
        {reading && (failed || reading.stale) && <Pill tone="warn">{t("finance.staleBadge")}</Pill>}
      </p>
      {reading ? (
        <>
          <div className="my-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
            <span className="tabular text-xl font-semibold tracking-tight text-fg">{valueLabel(reading.latest.value)}</span>
            <Trend points={reading.history} />
          </div>
          <div className="tabular flex flex-wrap gap-x-2 gap-y-0.5 text-xs text-fg-muted">
            <time dateTime={reading.latest.date}>{printDate(reading.latest.date)}</time>
            {change !== null && reading.previous && (
              <span className="font-semibold" title={t("finance.macro.changeSince", { date: printDate(reading.previous.date) })}>
                <span className="sr-only">{t("finance.macro.changeSince", { date: printDate(reading.previous.date) })}: </span>
                {unit === "rate" ? formatPercent(locale, change) : bp(change, true)}
              </span>
            )}
          </div>
        </>
      ) : loading ? (
        <Shimmer className="my-2 block h-6 w-20" />
      ) : (
        <p className="my-2 text-sm text-fg-muted">{t("finance.macro.unavailable")}</p>
      )}
    </li>
  );
}

export function MacroDashboard() {
  const t = useT();
  const { data, failed, retry } = useMacro();
  const loading = !data && !failed;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <p className="max-w-2xl text-sm leading-relaxed text-fg-muted">{t("finance.macro.description")}</p>
        <Button variant="ghost" size="sm" onClick={retry} disabled={loading}>
          <ArrowsClockwise aria-hidden />
          {t(failed ? "finance.retry" : "finance.refresh")}
        </Button>
      </div>
      <p role="status" className={cn(failed ? "px-1 text-sm text-warning" : "sr-only")}>
        {failed ? t(data ? "finance.macro.lastKnown" : "finance.macro.failed") : loading ? t("finance.loading") : ""}
      </p>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {MACRO_GROUP_IDS.map((group) => {
          const source = MACRO_SOURCES[MACRO_GROUPS[group]];
          return (
            <Card key={group} className={cn("min-w-0", group === "yields" || group === "currencies" ? "lg:col-span-2" : "")}>
              <CardHeader title={t(`finance.macro.group.${group}`)} action={<a className="rounded-md text-right text-xs font-medium text-accent-text underline underline-offset-2" href={source.url} target="_blank" rel="noreferrer">{source.name}</a>} />
              <ul className={cn("grid grid-cols-2 gap-2 sm:gap-3", (group === "yields" || group === "currencies") && "sm:grid-cols-3")}>
                {MACRO_IDS.filter((id) => MACRO_METRICS[id].group === group).map((id) => <MacroTile key={id} id={id} reading={data?.readings[id]} loading={loading} failed={failed} />)}
              </ul>
              <p className="mt-3 text-xs leading-relaxed text-fg-muted">{t(`finance.macro.note.${group}`)}</p>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
