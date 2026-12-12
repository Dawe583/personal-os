"use client";

import { ArrowRight, ChartLineUp, CheckCircle, Lightning, Package, Stack, ShieldCheck, Sparkle, Target, TrendUp, UsersThree } from "@/components/icons";
import { Button } from "@heroui/react/button";
import { toast } from "sonner";
import { Page } from "@/components/shell/Page";
import { Card, CardHeader, EmptyState, Stat } from "@/components/ui/primitives";
import { useMemo, type ReactNode } from "react";
import { plural, useLocale, useT } from "@/lib/i18n";
import { formatNumber } from "@/lib/format";
import { dayKey } from "@/lib/dates";
import { billingEnforced, expertAccess } from "@/lib/billing";
import { expertSnapshot, normalizeService, patternOffers, type ExpertMove, type ExpertPattern } from "@/lib/expert";
import { packageFromOffers } from "@/lib/service-packages";
import { uid } from "@/lib/utils";
import { useStore } from "@/lib/store";
import { BillingPaywall } from "@/features/billing/BillingPaywall";
import { UpgradeMoment } from "@/features/billing/UpgradeMoment";
import { useBilling } from "@/features/billing/useBilling";
import { ShellLink } from "@/components/shell/ShellLink";
import { JobFrame } from "@/features/jobs/ui";
import { PackageRateComparison } from "@/features/packages/PackageRateComparison";
import type { ExpertClientRate } from "@/lib/expert";

function ExpertMetric({ label, value, detail, icon, danger = false }: { label: string; value: ReactNode; detail?: ReactNode; icon?: ReactNode; danger?: boolean }) {
  return <div className="min-w-0 rounded-2xl border border-hairline bg-bg-elevated p-3 sm:p-4"><Stat icon={icon} label={label} value={danger ? <span className="text-danger">{value}</span> : value} sub={detail} wrapLabel wrapSub /></div>;
}

function Move({ move }: { move: ExpertMove }) {
  const t = useT();
  const labels = {
    follow_up: t("expert.move.followUp"),
    bill_time: t("expert.move.billTime"),
    productize: t("expert.move.productize"),
    contract_coverage: t("expert.move.contractCoverage"),
    recurring_gap: t("expert.move.recurringGap"),
    rate_evidence: t("expert.move.rateEvidence"),
    pipeline_gap: t("expert.move.pipelineGap"),
    renewal: t("expert.move.renewal"),
    month_close: t("expert.move.monthClose"),
    rate_raise: t("expert.move.rateRaise"),
  } as const;
  return <ShellLink href={move.href} className="group flex items-center justify-between gap-3 rounded-xl border border-hairline bg-bg-elevated px-3.5 py-3 transition-colors hover:border-hairline-strong hover:bg-fill"><span className="flex min-w-0 items-center gap-2.5"><span className="grid size-7 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent-text"><ArrowRight aria-hidden className="size-4" /></span><span className="min-w-0 text-sm font-medium wrap-anywhere">{labels[move.kind]}</span></span>{move.count !== undefined && <span className="tabular shrink-0 text-xs text-fg-muted">{move.count}</span>}</ShellLink>;
}

function Pattern({ pattern, money, offers, allClientRates }: { pattern: ExpertPattern; money: (minor: number, currency: string) => string; offers: ReturnType<typeof useStore.getState>["offers"]; allClientRates: ExpertClientRate[] }) {
  const t = useT();
  const savePackage = useStore((state) => state.savePackage);
  const packaged = useStore((state) => state.packages.some((pkg) => pkg.currency === pattern.currency && pkg.scope.split(/\r?\n/).some((line) => normalizeService(line.replace(/^\s*-\s*/, "")) === pattern.key)));
  const createPackage = () => {
    const draft = packageFromOffers(patternOffers(offers, pattern), pattern.label, "", Math.max(3, Math.ceil(pattern.averageMinutes / 60 / 4)));
    if (!draft || !draft.sourceOfferIds.length) { toast.error(t("pkg.invalid")); return; }
    const saved = savePackage({ ...draft, id: uid(), priceMinor: pattern.suggestedPackageMinor || draft.priceMinor, currency: pattern.currency });
    if (saved) toast.success(t("pkg.suggestedDone"));
  };
  const sourceOffers = patternOffers(offers, pattern);
  return <li className="rounded-xl border border-hairline bg-bg-elevated p-4"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="text-sm font-semibold wrap-anywhere">{pattern.label}</p><p className="mt-1 text-xs text-fg-muted">{t("expert.pattern.evidence", { offers: pattern.offerCount, clients: pattern.clientCount })}</p></div><Stack aria-hidden className="size-5 shrink-0 text-accent-text" /></div><div className="mt-3 grid grid-cols-2 gap-3 text-xs"><div><p className="text-fg-muted">{t("expert.pattern.averageTime")}</p><p className="tabular mt-1 font-medium">{Math.round(pattern.averageMinutes / 60 * 10) / 10} h</p></div><div><p className="text-fg-muted">{t("expert.pattern.package")}</p><p className="tabular mt-1 font-medium">{money(pattern.suggestedPackageMinor, pattern.currency)}</p></div></div><p className="mt-3 text-xs text-fg-subtle">{pattern.evidence.join(" · ")}</p><PackageRateComparison sourceOfferIds={sourceOffers.map((offer) => offer.id)} offers={offers} allClientRates={allClientRates} currency={pattern.currency} priceMinor={pattern.suggestedPackageMinor} /><div className="mt-3 flex justify-end"><Button size="sm" variant="secondary" isDisabled={packaged} onPress={createPackage}><Package weight="bold" />{packaged ? t("pkg.inCatalog") : t("expert.pattern.create")}</Button></div></li>;
}

export function ExpertView() {
  const t = useT();
  const locale = useLocale();
  const offers = useStore((state) => state.offers);
  const jobs = useStore((state) => state.jobs);
  const contracts = useStore((state) => state.contracts);
  const timeEntries = useStore((state) => state.timeEntries);
  const budget = useStore((state) => state.budget);
  const billing = useBilling();
  const snapshot = useMemo(() => expertSnapshot({ offers, jobs, contracts, timeEntries, budget }, dayKey()), [offers, jobs, contracts, timeEntries, budget]);
  const primary = snapshot.metrics.find((row) => row.currency === snapshot.primaryCurrency) ?? snapshot.metrics[0];
  const money = (minor: number, currency: string) => formatNumber(locale, minor / 100, { style: "currency", currency, maximumFractionDigits: 0 });
  const percent = snapshot.winRate === undefined ? "—" : formatNumber(locale, snapshot.winRate * 100, { maximumFractionDigits: 0 }) + " %";
  if (billingEnforced && billing.phase !== "unconfigured" && !expertAccess(billing.entitlement)) {
    return <JobFrame><Page title={t("nav.expert")} subtitle={t("expert.subtitle")}><BillingPaywall /></Page></JobFrame>;
  }
  return <JobFrame><Page title={t("nav.expert")} subtitle={t("expert.subtitle")} wide>
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(320px,.65fr)]">
      <section className="rounded-[24px] border border-hairline-strong bg-glass-strong p-5 shadow-sm sm:p-7" data-testid="expert-hero"><div className="flex items-start gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-accent text-accent-fg shadow-accent"><Sparkle aria-hidden className="size-5" /></span><div><p className="text-xs font-semibold uppercase tracking-[.12em] text-accent-text">{t("expert.hero.eyebrow")}</p><h2 className="mt-2 text-2xl font-semibold tracking-[-.04em] sm:text-3xl">{t("expert.hero.title")}</h2><p className="mt-2 max-w-2xl text-sm leading-relaxed text-fg-muted">{t("expert.hero.hint")}</p></div></div><div className="mt-6 grid gap-3 sm:grid-cols-3"><ExpertMetric icon={<ChartLineUp />} label={t("expert.metric.mrr")} value={primary ? money(primary.monthlyRecurringMinor, primary.currency) : "—"} detail={primary ? `${money(primary.annualRecurringMinor, primary.currency)} ${t("expert.metric.arr")}` : t("expert.metric.noRevenue")} /><ExpertMetric icon={<TrendUp />} label={t("expert.metric.pipeline")} value={primary ? money(primary.weightedPipelineMinor, primary.currency) : "—"} detail={t("expert.metric.weighted")} /><ExpertMetric icon={<Target />} label={t("expert.metric.winRate")} value={percent} detail={t("expert.metric.decided", { count: snapshot.decidedOffers })} /></div></section>
      <Card data-testid="expert-next"><CardHeader title={t("expert.next.title")} icon={<Lightning />} /><p className="mb-4 text-sm text-fg-muted">{t("expert.next.hint")}</p>{snapshot.moves.length ? <div className="space-y-2">{snapshot.moves.slice(0, 5).map((move, i) => <Move key={`${move.kind}-${i}`} move={move} />)}</div> : <EmptyState icon={<CheckCircle />} title={t("expert.next.clear")} hint={t("expert.next.clearHint")} />}</Card>
    </div>
    <div className="mt-4"><UpgradeMoment moment="expert" /></div>
    <div className="mt-5 grid gap-5 xl:grid-cols-2">
      <Card><CardHeader title={t("expert.evidence.title")} icon={<ShieldCheck />} /><div className="grid gap-3 sm:grid-cols-2">{primary && <><ExpertMetric label={t("expert.metric.effectiveRate")} value={primary.effectiveHourlyMinor === undefined ? "—" : `${money(primary.effectiveHourlyMinor, primary.currency)}/h`} detail={t("expert.metric.completed", { count: primary.completedJobs })} /><ExpertMetric label={t("expert.metric.unbilled")} value={primary.unbilledMinor ? money(primary.unbilledMinor, primary.currency) : "—"} detail={t("expert.metric.hours", { hours: Math.round(primary.unbilledMinutes / 60 * 10) / 10 })} /></> }<ExpertMetric label={t("expert.metric.contractCoverage")} value={snapshot.uncontractedJobs ? String(snapshot.uncontractedJobs) : "✓"} detail={t("expert.metric.contractCoverageHint")} danger={snapshot.uncontractedJobs > 0} /><ExpertMetric label={t("expert.metric.pricingEvidence")} value={snapshot.missingCostOffers + snapshot.missingJobRates || "✓"} detail={t("expert.metric.pricingEvidenceHint")} danger={snapshot.missingCostOffers + snapshot.missingJobRates > 0} /></div></Card>
      <Card data-testid="expert-clients"><CardHeader title={t("expert.clients.title")} icon={<UsersThree />} />{snapshot.clientRates.length ? <ul className="space-y-2">{snapshot.clientRates.map((row) => <li key={`${row.currency}-${row.client}`} className="rounded-xl border border-hairline bg-bg-elevated px-3.5 py-3"><div className="flex items-center justify-between gap-3"><span className="min-w-0"><span className="block truncate text-sm font-medium">{row.client}</span><span className="block text-xs text-fg-subtle">{plural(locale, row.completedJobs, [t("expert.clients.evidence.one", { count: row.completedJobs, hours: Math.round(row.minutes / 60 * 10) / 10 }), t("expert.clients.evidence.few", { count: row.completedJobs, hours: Math.round(row.minutes / 60 * 10) / 10 }), t("expert.clients.evidence.many", { count: row.completedJobs, hours: Math.round(row.minutes / 60 * 10) / 10 })])}</span></span><span className="tabular shrink-0 text-sm font-semibold">{money(row.effectiveHourlyMinor, row.currency)}/h</span></div><details className="mt-2 border-t border-hairline pt-2"><summary className="w-fit cursor-pointer text-xs font-medium text-accent-text">{t("expert.clients.showEvidence")}</summary><p className="mt-2 text-xs leading-relaxed text-fg-muted">{t("expert.clients.calculation")}</p><ul className="mt-2 divide-y divide-hairline">{row.evidence.map((item) => <li key={item.id}><ShellLink href={`/jobs?job=${encodeURIComponent(item.id)}`} className="flex items-center justify-between gap-3 py-2 text-xs hover:text-accent-text"><span className="min-w-0 truncate font-medium">{item.title}</span><span className="shrink-0 text-right tabular text-fg-muted">{money(item.netMinor, row.currency)} · {Math.round(item.minutes / 60 * 10) / 10} h</span></ShellLink></li>)}</ul></details></li>)}</ul> : <EmptyState icon={<UsersThree />} title={t("expert.clients.empty")} hint={t("expert.clients.emptyHint")} />}</Card>
      <Card><CardHeader title={t("expert.patterns.title")} icon={<Stack />} />{snapshot.patterns.length ? <ul className="space-y-3">{snapshot.patterns.map((pattern) => <Pattern key={`${pattern.currency}-${pattern.key}`} pattern={pattern} money={money} offers={offers} allClientRates={snapshot.allClientRates} />)}</ul> : <EmptyState icon={<Stack />} title={t("expert.patterns.empty")} hint={t("expert.patterns.emptyHint")} />}</Card>
    </div>
  </Page></JobFrame>;
}
