"use client";

import { motion } from "motion/react";
import { useMemo, type ReactNode } from "react";
import { ArrowRight, Coffee, Hourglass, Leaf, PiggyBank } from "@/components/icons";
import { ShellLink as Link } from "@/components/shell/ShellLink";
import { Card, CardHeader } from "@/components/ui/primitives";
import { useFocus } from "@/features/focus/state";
import { useJobFormat } from "@/features/jobs/ui";
import { forecastCashflow } from "@/lib/cashflow";
import { clientHref } from "@/lib/clients";
import { formatNumber, formatShortDay } from "@/lib/format";
import { useLocale, useT } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import type { DayKey } from "@/lib/types";
import { cn } from "@/lib/utils";
import { rateReviews, REST_WARNING_DAYS, runway, sinceDayOff, workedDays } from "@/lib/wellbeing";

const EASE = [0.22, 1, 0.36, 1] as const;
const RUNWAY_SCALE = 12;

export function useWellbeing(today: DayKey) {
  const plans = useStore((s) => s.cashflow), invoices = useStore((s) => s.invoices), jobs = useStore((s) => s.jobs), offers = useStore((s) => s.offers), budget = useStore((s) => s.budget), contracts = useStore((s) => s.contracts), timeEntries = useStore((s) => s.timeEntries);
  const focus = useFocus((s) => s.log);
  const run = useMemo(() => {
    const runs = plans.map((p) => runway(p, forecastCashflow({ invoices, jobs, offers, budget, contracts }, p).monthlyBurnMinor)).filter((r) => !!r);
    return runs.find((r) => r.currency === budget.currency) ?? runs[0];
  }, [plans, invoices, jobs, offers, budget, contracts]);
  return useMemo(() => {
    const worked = workedDays(timeEntries, focus);
    return {
      run,
      worked,
      rest: sinceDayOff(worked, today),
      reviews: rateReviews(jobs, timeEntries, today),
      priced: jobs.length > 0 || timeEntries.some((e) => e.rateMinorPerHour !== undefined)
    };
  }, [run, jobs, timeEntries, focus, today]);
}

function Tile({ href, icon, label, value, detail, meter, tone, testId }: { href: string; icon: ReactNode; label: string; value: ReactNode; detail: ReactNode; meter?: ReactNode; tone?: string; testId: string }) {
  return (
    <Link href={href} data-testid={testId} className="lift group flex min-h-36 min-w-0 flex-col gap-2 rounded-xl border border-hairline bg-fill/40 p-4">
      <span className="flex items-center justify-between gap-2 text-xs font-medium text-fg-muted">
        <span className="flex min-w-0 items-center gap-1.5"><span aria-hidden className="text-accent-text [&_svg]:size-3.5">{icon}</span><span className="truncate">{label}</span></span>
        <ArrowRight aria-hidden className="size-3.5 shrink-0 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
      </span>
      <span className={cn("tabular text-3xl font-semibold tracking-tight", tone)}>{value}</span>
      {meter}
      <span className="mt-auto line-clamp-2 text-[13px] leading-snug text-fg-muted">{detail}</span>
    </Link>
  );
}

/** Rezerva a pohoda: runway, rest streak and stale rates; `period` adds the days off of a review period. */
export function WellbeingCard({ today, period, className }: { today: DayKey; period?: DayKey[]; className?: string }) {
  const t = useT();
  const locale = useLocale();
  const { money } = useJobFormat();
  const { run, worked, rest, reviews, priced } = useWellbeing(today);
  if (!run && !rest && !reviews.length && !period) return null;
  const months = (n: number) => t("wellbeing.months", { n: n >= 100 ? "99+" : formatNumber(locale, n, { maximumFractionDigits: n < 10 ? 1 : 0 }) });
  const runTone = !run ? undefined : run.months < 3 ? "text-danger" : run.months < 6 ? "text-warning" : "text-success";
  const tired = !!rest && rest.days > REST_WARNING_DAYS;
  const offDays = period?.filter((d) => d < today && !worked.has(d));
  const [first] = reviews;
  return (
    <Card className={className} data-testid="wellbeing">
      <CardHeader icon={<Leaf />} title={t("wellbeing.title")} />
      <div className={cn("grid gap-2.5", period ? "sm:grid-cols-2 xl:grid-cols-4" : "sm:grid-cols-3")}>
        <Tile
          testId="wellbeing-runway"
          href={run ? `/cashflow?currency=${run.currency}` : "/cashflow"}
          icon={<PiggyBank />}
          label={t("wellbeing.runway")}
          value={run ? months(run.months) : "—"}
          tone={runTone}
          detail={run ? t("wellbeing.runwayDetail", { burn: money(run.burnMinor, run.currency), months: months(run.reserveMonths) }) : t("wellbeing.runwayNone")}
          meter={run && (
            <div className="relative h-1.5 overflow-hidden rounded-full bg-fill" role="meter" aria-label={t("wellbeing.runway")} aria-valuemin={0} aria-valuemax={RUNWAY_SCALE} aria-valuenow={Math.min(RUNWAY_SCALE, Math.round(run.months * 10) / 10)}>
              <motion.div className={cn("h-full rounded-full", run.months < 3 ? "bg-danger" : run.months < 6 ? "bg-warning" : "bg-success")} initial={{ width: 0 }} animate={{ width: `${Math.min(1, run.months / RUNWAY_SCALE) * 100}%` }} transition={{ duration: 0.7, ease: EASE }} />
              {run.reserveMonths > 0 && <span className="absolute inset-y-0 left-0 border-r-2 border-bg-elevated" style={{ width: `${Math.min(1, run.reserveMonths / RUNWAY_SCALE) * 100}%` }} />}
            </div>
          )}
        />
        <Tile
          testId="wellbeing-rest"
          href="/time"
          icon={<Coffee />}
          label={t("wellbeing.rest")}
          value={rest ? t("wellbeing.days", { n: rest.days > 365 ? "365+" : rest.days }) : "—"}
          tone={tired ? "text-warning" : undefined}
          detail={!rest ? t("wellbeing.restNone") : tired || !rest.lastOff ? t("wellbeing.restWarn") : t("wellbeing.restOk", { day: formatShortDay(locale, rest.lastOff) })}
          meter={rest && (
            <div className="flex gap-0.5" role="meter" aria-label={t("wellbeing.rest")} aria-valuemin={0} aria-valuemax={REST_WARNING_DAYS} aria-valuenow={Math.min(REST_WARNING_DAYS, rest.days)}>
              {Array.from({ length: REST_WARNING_DAYS }, (_, i) => (
                <motion.span key={i} className={cn("h-1.5 flex-1 rounded-full", i < rest.days ? (tired ? "bg-warning" : "bg-accent") : "bg-fill")} initial={{ opacity: 0, scaleY: 0.4 }} animate={{ opacity: 1, scaleY: 1 }} transition={{ duration: 0.25, delay: i * 0.015, ease: EASE }} />
              ))}
            </div>
          )}
        />
        {(priced || reviews.length > 0) && (
          <Tile
            testId="wellbeing-rate"
            href={first ? clientHref(first.client) : "/time"}
            icon={<Hourglass />}
            label={t("wellbeing.rate")}
            value={reviews.length ? reviews.length : "✓"}
            tone={reviews.length ? "text-accent-text" : "text-success"}
            detail={first ? <>{t("wellbeing.rateDue", { client: first.client, rate: money(first.rateMinor, first.currency), months: Math.floor(first.days / 30.44) })}{reviews.length > 1 && <span className="text-fg-subtle"> · {t("wellbeing.rateMore", { n: reviews.length - 1 })}</span>}</> : t("wellbeing.rateOk")}
          />
        )}
        {offDays && (
          <Tile
            testId="wellbeing-days-off"
            href="/time"
            icon={<Leaf />}
            label={t("wellbeing.daysOff")}
            value={offDays.length}
            detail={t("wellbeing.daysOffSub", { n: offDays.length, total: period!.filter((d) => d < today).length })}
          />
        )}
      </div>
    </Card>
  );
}
