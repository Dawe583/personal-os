"use client";

import { useMemo } from "react";
import { ShellLink as Link } from "@/components/shell/ShellLink";
import { ArrowRight } from "@/components/icons";
import { forecastCashflow, upcomingReserveBreach } from "@/lib/cashflow";
import { assetEvents } from "@/lib/assets";
import { diffDays } from "@/lib/dates";
import { useLocale } from "@/lib/i18n";
import { useStore } from "@/lib/store";

export function ReserveWarning({ today }: { today: string }) {
  const cs = useLocale() === "cs";
  const plans = useStore((s) => s.cashflow), invoices = useStore((s) => s.invoices), jobs = useStore((s) => s.jobs), offers = useStore((s) => s.offers), budget = useStore((s) => s.budget), assets = useStore((s) => s.assets), contracts = useStore((s) => s.contracts);
  const warning = useMemo(() => plans.map((plan) => ({ plan, date: upcomingReserveBreach(forecastCashflow({ invoices, jobs, offers, budget, contracts }, plan, false, assetEvents(assets.filter((a) => a.currency === plan.currency), today)), plan, today) })).filter((r) => r.date).sort((a, b) => a.date!.localeCompare(b.date!))[0], [plans, invoices, jobs, offers, budget, assets, contracts, today]);
  if (!warning?.date) return null;
  const weeks = Math.ceil(diffDays(warning.date, today) / 7);
  return <Link href={`/cashflow?currency=${warning.plan.currency}`} className="mb-5 flex items-center justify-between gap-3 rounded-2xl border border-danger/20 bg-danger/5 p-4 text-sm text-fg"><span>{cs ? `Cashflow (${warning.plan.currency}): ${weeks ? `za ${weeks} týd. pod rezervou` : "dnes pod rezervou"}.` : `Cashflow (${warning.plan.currency}): ${weeks ? `below reserve in ${weeks} wk` : "below reserve today"}.`}</span><ArrowRight aria-hidden className="size-4 shrink-0 text-danger" /></Link>;
}
