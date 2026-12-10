"use client";

import { ShellLink } from "@/components/shell/ShellLink";
import { formatNumber } from "@/lib/format";
import { plural, useLocale, useT } from "@/lib/i18n";
import { packageRateComparison } from "@/lib/package-rate-comparison";
import type { ExpertClientRate } from "@/lib/expert";
import type { Offer } from "@/lib/types";

export function PackageRateComparison({ sourceOfferIds, offers, allClientRates, currency, priceMinor, priceFloorMinor }: {
  sourceOfferIds: readonly string[];
  offers: readonly Offer[];
  allClientRates: readonly ExpertClientRate[];
  currency: string;
  priceMinor: number;
  priceFloorMinor?: number;
}) {
  const locale = useLocale();
  const t = useT();
  const comparison = packageRateComparison({ sourceOfferIds, offers, allClientRates, currency, priceMinor, priceFloorMinor });
  const amount = (minor: number) => {
    try {
      return formatNumber(locale, minor / 100, { style: "currency", currency, maximumFractionDigits: 2 });
    } catch {
      return `${formatNumber(locale, minor / 100, { maximumFractionDigits: 2 })} ${currency}`;
    }
  };
  const hours = (minutes: number) => formatNumber(locale, minutes / 60, { maximumFractionDigits: 1 });
  const duration = comparison.medianMinutes === undefined ? undefined : hours(comparison.medianMinutes);
  const evidenceLabel = plural(locale, comparison.evidence.length, [
    t("pkg.rate.jobs.one", { count: comparison.evidence.length }),
    t("pkg.rate.jobs.few", { count: comparison.evidence.length }),
    t("pkg.rate.jobs.many", { count: comparison.evidence.length }),
  ]);
  return <section className="mt-3 rounded-xl border border-hairline bg-bg-elevated p-3" data-testid="package-rate-comparison">
    <h3 className="text-sm font-semibold">{t("pkg.rate.title")}</h3>
    <p className="mt-1 text-xs leading-relaxed text-fg-muted">{t("pkg.rate.intro")}</p>
    <div className="mt-3 grid gap-2 sm:grid-cols-3">
      <div className="min-w-0 rounded-lg border border-hairline p-2.5"><p className="text-xs text-fg-muted">{t("pkg.rate.proposed")}</p><p className="mt-1 break-words text-sm font-semibold tabular">{amount(priceMinor)}</p><p className="mt-1 text-xs text-fg-subtle">{comparison.proposedHourlyMinor !== undefined && duration !== undefined ? `${amount(comparison.proposedHourlyMinor)} / h · ${t("pkg.rate.medianDuration", { hours: duration })}` : t("pkg.rate.noEstimate")}</p></div>
      <div className="min-w-0 rounded-lg border border-hairline p-2.5"><p className="text-xs text-fg-muted">{t("pkg.rate.floor")}</p><p className="mt-1 break-words text-sm font-semibold tabular">{priceFloorMinor === undefined ? t("pkg.rate.noFloor") : amount(priceFloorMinor)}</p><p className="mt-1 text-xs text-fg-subtle">{comparison.floorHourlyMinor !== undefined && duration !== undefined ? `${amount(comparison.floorHourlyMinor)} / h · ${t("pkg.rate.medianDuration", { hours: duration })}` : priceFloorMinor === undefined ? t("pkg.rate.floorHint") : t("pkg.rate.noEstimate")}</p></div>
      <div className="min-w-0 rounded-lg border border-hairline p-2.5"><p className="text-xs text-fg-muted">{t("pkg.rate.realized")}</p><p className="mt-1 break-words text-sm font-semibold tabular">{comparison.realizedNetHourlyMinor === undefined ? "—" : `${amount(comparison.realizedNetHourlyMinor)} / h`}</p><p className="mt-1 text-xs text-fg-subtle">{comparison.evidence.length ? plural(locale, comparison.evidence.length, [t("pkg.rate.summary.one", { count: comparison.evidence.length, hours: hours(comparison.totalMinutes) }), t("pkg.rate.summary.few", { count: comparison.evidence.length, hours: hours(comparison.totalMinutes) }), t("pkg.rate.summary.many", { count: comparison.evidence.length, hours: hours(comparison.totalMinutes) })]) : t("pkg.rate.noSamples")}</p></div>
    </div>
    {comparison.evidence.length === 0 && <p role="status" className="mt-3 text-xs text-fg-muted">{comparison.sourceOfferCount === 0 ? t("pkg.rate.noSources") : comparison.linkedJobCount === 0 ? t("pkg.rate.noLinkedJobs") : comparison.excludedCurrencyCount === comparison.linkedJobCount ? t("pkg.rate.noComparable") : t("pkg.rate.noCompleted")}</p>}
    {comparison.sparse && comparison.evidence.length > 0 && <p role="status" className="mt-3 text-xs text-fg-muted">{plural(locale, comparison.evidence.length, [t("pkg.rate.sparse.one", { count: comparison.evidence.length }), t("pkg.rate.sparse.few", { count: comparison.evidence.length }), t("pkg.rate.sparse.many", { count: comparison.evidence.length })])}</p>}
    {comparison.missingWorkCount > 0 && <p className="mt-2 text-xs text-fg-muted">{plural(locale, comparison.missingWorkCount, [t("pkg.rate.missing.one", { count: comparison.missingWorkCount }), t("pkg.rate.missing.few", { count: comparison.missingWorkCount }), t("pkg.rate.missing.many", { count: comparison.missingWorkCount })])}</p>}
    {comparison.excludedCurrencyCount > 0 && <p className="mt-2 text-xs text-fg-muted">{plural(locale, comparison.excludedCurrencyCount, [t("pkg.rate.currency.one", { count: comparison.excludedCurrencyCount }), t("pkg.rate.currency.few", { count: comparison.excludedCurrencyCount }), t("pkg.rate.currency.many", { count: comparison.excludedCurrencyCount })])}</p>}
    {comparison.evidence.length > 0 && <details className="mt-3 border-t border-hairline pt-2">
      <summary className="w-fit cursor-pointer text-xs font-medium text-accent-text">{t("pkg.rate.showEvidence", { count: evidenceLabel })}</summary>
      <p className="mt-2 text-xs text-fg-subtle">{t("pkg.rate.evidenceMethod")}</p>
      <ul className="mt-2 divide-y divide-hairline">{comparison.evidence.map((item) => <li key={item.id}><ShellLink href={`/jobs?job=${encodeURIComponent(item.id)}`} className="flex min-w-0 items-center justify-between gap-3 py-2 text-xs hover:text-accent-text"><span className="min-w-0 truncate font-medium">{item.title}</span><span className="shrink-0 text-right tabular text-fg-muted">{amount(item.netMinor)} · {hours(item.minutes)} h</span></ShellLink></li>)}</ul>
    </details>}
    <p className="mt-3 text-xs text-fg-subtle">{t("pkg.rate.internal")}</p>
  </section>;
}
