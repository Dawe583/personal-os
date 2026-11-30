"use client";

import { CalendarCheck, Hourglass, Lock, PiggyBank, ScaleIcon, TrendDown, TrendUp } from "@/components/icons";
import { useMemo, useState } from "react";
import { motion } from "motion/react";
import { Card, CardHeader, Select } from "@/components/ui/primitives";
import { dayKey } from "@/lib/dates";
import { useLocale, useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { formatMoney, formatPrice, formatQuantity, localeTag } from "./format";
import { BASE_CURRENCY, type PortfolioTrade } from "./ledger";
import { Pill, TONE_TEXT, toneOf } from "./parts";
import { buildTaxReport, EXEMPT_PROCEEDS_CZK, harvestCandidates, taxYear, taxYears, unlockingLots, type TaxReport } from "./taxlots";

const fmtDay = (locale: Parameters<typeof localeTag>[0], d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(localeTag(locale), { day: "numeric", month: "short", year: "numeric" });

/** Crown price of one unit today, for harvest candidates. */
function crownPrices(report: TaxReport, prices: Record<string, number | undefined>, rates: Record<string, number>, currencyOf: (symbol: string) => string | undefined): Record<string, number | undefined> {
  const out: Record<string, number | undefined> = {};
  for (const lot of report.open) {
    const currency = currencyOf(lot.symbol);
    const price = prices[lot.symbol];
    const rate = currency === BASE_CURRENCY ? 1 : currency === undefined ? undefined : rates[currency];
    out[lot.symbol] = price === undefined || rate === undefined ? undefined : price * rate;
  }
  return out;
}

/**
 * Czech capital-gains tracker: open FIFO tax lots with their 3-year time-test
 * countdown, the 100 000 Kč proceeds limit per tax year and the realized-gain tax
 * estimate. Fully local: everything derives from the trade ledger.
 */
export function TaxPanel({ trades, prices, rates, currencyOf, name }: { trades: PortfolioTrade[]; prices: Record<string, number | undefined>; rates: Record<string, number>; currencyOf: (symbol: string) => string | undefined; name: (symbol: string) => string }) {
  const t = useT();
  const locale = useLocale();
  const today = dayKey();
  const report = useMemo(() => buildTaxReport(trades, rates), [trades, rates]);
  const years = useMemo(() => taxYears(report), [report]);
  const [year, setYear] = useState(() => years[0] ?? Number(today.slice(0, 4)));
  const selectedYear = years.includes(year) ? year : (years[0] ?? year);
  const summary = useMemo(() => taxYear(report, selectedYear), [report, selectedYear]);
  const money = (v: number, signed = false) => formatMoney(locale, v, BASE_CURRENCY, signed);
  const soon = useMemo(() => unlockingLots(report.open, today, 90), [report.open, today]);
  const unlock90 = soon.filter((l) => l.daysLeft > 0);
  const crown = useMemo(() => crownPrices(report, prices, rates, currencyOf), [report, prices, rates, currencyOf]);
  const harvest = useMemo(() => harvestCandidates(report.open, crown, today), [report.open, crown, today]);
  const progress = Math.min(1, summary.proceedsCzk / EXEMPT_PROCEEDS_CZK);
  const closes = summary.closes;

  return (
    <Card data-testid="tax-panel">
      <CardHeader
        icon={<ScaleIcon />}
        title={t("finance.tax.title")}
        action={
          years.length > 0 && (
            <Select aria-label={t("finance.tax.year")} value={String(selectedYear)} onChange={(e) => setYear(Number(e.target.value))} className="h-8 w-auto text-xs">
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </Select>
          )
        }
      />
      {closes.length === 0 && report.open.length === 0 ? (
        <p className="text-sm text-fg-subtle">{t("finance.tax.empty")}</p>
      ) : (
        <div className="flex flex-col gap-5">
          <div>
            <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs font-medium text-fg-muted">
              <span>{t("finance.tax.proceeds", { year: selectedYear })}</span>
              <span className="tabular">
                {money(summary.proceedsCzk)} / {money(EXEMPT_PROCEEDS_CZK)}
              </span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-fill" role="progressbar" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={t("finance.tax.proceeds", { year: selectedYear })}>
              <motion.div className={cn("h-full rounded-full", summary.overLimit ? "bg-danger" : "bg-accent")} initial={{ width: 0 }} animate={{ width: `${progress * 100}%` }} transition={{ duration: 0.7, ease: "easeOut" }} />
            </div>
            <p className="mt-1.5 text-xs text-fg-subtle">{summary.overLimit ? t("finance.tax.overLimit") : summary.proceedsCzk > 0 ? t("finance.tax.underLimit") : t("finance.tax.noProceeds")}</p>
          </div>

          <dl className="grid grid-cols-2 gap-x-4 gap-y-4 border-t border-hairline pt-4 sm:grid-cols-4">
            <Figure label={t("finance.tax.taxableGain")} value={money(summary.taxableGainCzk, true)} tone={summary.overLimit ? toneOf(summary.taxableGainCzk) : "neutral"} />
            <Figure label={t("finance.tax.exemptGain")} value={money(summary.exemptGainCzk, true)} tone={toneOf(summary.exemptGainCzk)} />
            <Figure label={t("finance.tax.estimate")} value={summary.overLimit ? money(summary.estimatedTaxCzk) : "—"} tone={summary.estimatedTaxCzk > 0 ? "down" : "neutral"} sub={t("finance.tax.estimateHint")} />
            <Figure label={t("finance.tax.lots")} value={String(report.open.length)} sub={t("finance.tax.lotsHint")} />
          </dl>

          {unlock90.length > 0 && (
            <section aria-label={t("finance.tax.unlocking")}>
              <h3 className="flex items-center gap-1.5 text-xs font-semibold text-fg-muted">
                <CalendarCheck className="size-4 text-success" />
                {t("finance.tax.unlocking")}
              </h3>
              <ul className="mt-2 flex flex-col gap-1">
                {unlock90.map((lot) => (
                  <motion.li key={lot.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="flex items-center gap-2 rounded-xl bg-success/8 px-3 py-2 text-sm">
                    <span className="min-w-0 flex-1 truncate font-medium">{name(lot.symbol)}</span>
                    <span className="tabular shrink-0 text-xs text-fg-subtle">
                      {formatQuantity(locale, lot.quantity)} · {t("finance.tax.freeFrom", { date: fmtDay(locale, lot.unlockDate) })}
                    </span>
                    <Pill tone="up">{t("finance.tax.daysLeft", { count: lot.daysLeft })}</Pill>
                  </motion.li>
                ))}
              </ul>
            </section>
          )}

          {harvest.length > 0 && (
            <section aria-label={t("finance.tax.harvest")}>
              <h3 className="flex items-center gap-1.5 text-xs font-semibold text-fg-muted">
                <TrendDown className="size-4 text-warning" />
                {t("finance.tax.harvest")}
              </h3>
              <ul className="mt-2 flex flex-col gap-1">
                {harvest.slice(0, 3).map((lot) => (
                  <li key={lot.id} className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm hover:bg-fill">
                    <span className="min-w-0 flex-1 truncate font-medium">{name(lot.symbol)}</span>
                    <span className="tabular shrink-0 text-xs text-fg-subtle">{formatQuantity(locale, lot.quantity)}</span>
                    <span className="tabular shrink-0 text-sm font-semibold text-warning">{money(lot.lossCzk, true)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {report.open.length > 0 && (
            <section aria-label={t("finance.tax.openLots")}>
              <h3 className="flex items-center gap-1.5 text-xs font-semibold text-fg-muted">
                <Hourglass className="size-4" />
                {t("finance.tax.openLots")}
              </h3>
              <ul className="mt-1 flex flex-col" data-testid="tax-open-lots">
                {report.open.map((lot) => {
                  const left = Math.ceil((Date.parse(lot.unlockDate) - Date.parse(today)) / 86_400_000);
                  const exempt = left <= 0;
                  return (
                    <li key={lot.id} className="flex items-center gap-3 rounded-xl px-2 py-2 text-sm hover:bg-fill">
                      <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg", exempt ? "bg-success/12 text-success" : "bg-fill text-fg-muted")}>
                        {exempt ? <TrendUp className="size-4" /> : <Lock className="size-4" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{name(lot.symbol)}</span>
                        <span className="tabular block truncate text-xs text-fg-subtle">
                          {formatQuantity(locale, lot.quantity)} × {formatPrice(locale, lot.costPerUnitCzk)} Kč · {t("finance.tax.bought", { date: fmtDay(locale, lot.buyDate) })}
                        </span>
                      </span>
                      <span className="flex shrink-0 flex-col items-end gap-0.5">
                        {exempt ? <Pill tone="up">{t("finance.tax.exempt")}</Pill> : <Pill tone={left <= 90 ? "up" : "neutral"}>{t("finance.tax.daysLeft", { count: left })}</Pill>}
                        <span className="tabular text-[11px] text-fg-subtle">{fmtDay(locale, lot.unlockDate)}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {closes.length > 0 && (
            <section aria-label={t("finance.tax.closedLots")}>
              <h3 className="flex items-center gap-1.5 text-xs font-semibold text-fg-muted">
                <PiggyBank className="size-4" />
                {t("finance.tax.closedLots", { year: selectedYear })}
              </h3>
              <ul className="mt-1 flex flex-col" data-testid="tax-closed-lots">
                {closes.map((c, i) => (
                  <li key={`${c.sellId}-${c.lotId}-${i}`} className="flex items-center gap-3 rounded-xl px-2 py-2 text-sm hover:bg-fill">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{name(c.symbol)}</span>
                      <span className="tabular block truncate text-xs text-fg-subtle">
                        {formatQuantity(locale, c.quantity)} · {fmtDay(locale, c.buyDate)} → {fmtDay(locale, c.sellDate)}
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-0.5">
                      <span className={cn("tabular text-sm font-semibold", TONE_TEXT[toneOf(c.gainCzk)])}>{money(c.gainCzk, true)}</span>
                      {c.exempt ? <Pill tone="up">{t("finance.tax.exempt")}</Pill> : <Pill tone="neutral">{t("finance.tax.taxable")}</Pill>}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <p className="text-[11px] leading-relaxed text-fg-subtle">{t("finance.tax.disclaimer")}</p>
        </div>
      )}
    </Card>
  );
}

function Figure({ label, value, sub, tone = "neutral" }: { label: string; value: string; sub?: string; tone?: keyof typeof TONE_TEXT }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium text-fg-muted">{label}</dt>
      <dd className={cn("tabular mt-1 text-[15px] font-semibold", tone !== "neutral" && TONE_TEXT[tone])}>{value}</dd>
      {sub && <dd className="mt-0.5 text-[11px] leading-snug text-fg-subtle">{sub}</dd>}
    </div>
  );
}
