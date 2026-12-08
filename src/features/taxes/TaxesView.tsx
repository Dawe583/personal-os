"use client";

import { motion } from "motion/react";
import { useMemo, useState } from "react";
import "./taxes.css";
import { Bank, CalendarCheck, ListChecks, PiggyBank, ShieldCheck, Warning, X } from "@/components/icons";
import { Page } from "@/components/shell/Page";
import { Button, Card, CardHeader, CheckCircleMark, Field, ProgressBar, Stat } from "@/components/ui/primitives";
import { Input } from "@heroui/react/input";
import { AppleSegments, AppleSelect, JobFrame } from "@/features/jobs/ui";
import { TaxExplain } from "./TaxExplain";
import { compareRegimes, obligations, reserveShare, vatWatch, yearExpenses, yearIncome } from "@/lib/taxes/calc";
import { deductibleTotal } from "@/lib/expenses";
import { newTaxYear, validTaxYear } from "@/lib/taxes";
import { ruleFor, ruleYears } from "@/lib/taxes/rules";
import { deductionAmount, vehicleExpenseMinor, vehiclePrivateMinor } from "@/lib/trips";
import type { TaxYear } from "@/lib/taxes/types";
import { dayKey } from "@/lib/dates";
import { formatNumber } from "@/lib/format";
import { spring } from "@/lib/motion";
import { useLocale, useT } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import type { MessageKey } from "@/lib/locales/en";

const GUIDE_FILINGS: { filingId: string; titleKey: MessageKey; steps: MessageKey[] }[] = [
  { filingId: "return", titleKey: "tax.guide.return", steps: ["tax.guide.step.return.1", "tax.guide.step.return.2", "tax.guide.step.return.3", "tax.guide.step.return.4"] },
  { filingId: "social_overview", titleKey: "tax.guide.social_overview", steps: ["tax.guide.step.social.1", "tax.guide.step.social.2", "tax.guide.step.social.3", "tax.guide.step.social.4"] },
  { filingId: "health_overview", titleKey: "tax.guide.health_overview", steps: ["tax.guide.step.health.1", "tax.guide.step.health.2", "tax.guide.step.health.3"] },
];

export function TaxesView() {
  const t = useT();
  const locale = useLocale();
  const cs = locale === "cs";
  const today = dayKey();
  const invoices = useStore((s) => s.invoices);
  const budget = useStore((s) => s.budget);
  const years = useStore((s) => s.taxYears);
  const [tab, setTab] = useState("year");
  const [selection, setSelection] = useState<number | undefined>();
  const invoiceYears = useMemo(() => [...new Set(invoices.filter((i) => i.paidOn).map((i) => Number(i.paidOn!.slice(0, 4))))], [invoices]);
  const year = selection ?? Math.max(Number(today.slice(0, 4)), ...invoiceYears, ...years.map((y) => y.year), 0);
  const yearOptions = useMemo(() => [...new Set([year, Number(today.slice(0, 4)), ...ruleYears(), ...invoiceYears, ...years.map((y) => y.year)])].sort((a, b) => b - a).map(String), [year, today, invoiceYears, years]);
  const taxYear = years.find((y) => y.year === year) ?? newTaxYear(year);
  const rules = ruleFor(year);

  const money = (minor: number) => formatNumber(locale, minor / 100, { style: "currency", currency: "CZK", maximumFractionDigits: 0 });
  const date = (s: string) => new Intl.DateTimeFormat(cs ? "cs-CZ" : "en-GB", { day: "numeric", month: "short", year: "numeric" }).format(new Date(`${s}T12:00:00`));

  const patch = (changes: Partial<TaxYear>) => {
    const next = { ...taxYear, ...changes, updatedAt: new Date().toISOString() };
    if (!validTaxYear(next)) return;
    useStore.getState().saveTaxYear(next);
  };

  const income = yearIncome(invoices, taxYear);
  const expenses = yearExpenses(budget, taxYear);
  const expenseRows = useStore((s) => s.expenses);
  const vehicles = useStore((s) => s.vehicles);
  const trips = useStore((s) => s.trips);
  // The Expenses module's deductible total, when the user books actual expenses there instead of Budget.
  const moduleExpenses = deductibleTotal(expenseRows, year).find((r) => r.currency === "CZK");
  // Deductible expenses count once: a booked one only when its Budget transaction
  // already sits in a marked expense category (yearExpenses counted it), else here.
  const wantedCategories = new Set(taxYear.expenseCategoryIds);
  const txById = new Map(budget.transactions.map((t) => [t.id, t]));
  const unbookedRows = expenseRows.filter((e) => { const tx = e.transactionId ? txById.get(e.transactionId) : undefined; return !tx?.categoryId || !wantedCategories.has(tx.categoryId); });
  // Expenses tied to a vehicle's asset count at that vehicle's business-km share, not in full.
  const vehicleByAsset = new Map(vehicles.filter((v) => v.assetId).map((v) => [v.assetId!, v]));
  const expenseExtra = deductibleTotal(unbookedRows.filter((e) => !e.assetId || !vehicleByAsset.has(e.assetId)), year).find((r) => r.currency === "CZK")?.totalMinor ?? 0;
  // One share per asset: every vehicle linked to it pools its km, so renames can't change the deduction.
  const vehicleExtra = [...vehicleByAsset.keys()].reduce((sum, assetId) => sum + vehicleExpenseMinor(unbookedRows, trips, vehicles, assetId, year), 0);
  // A booked vehicle receipt already counted in full inside yearExpenses: subtract its private-use part.
  // Only when the Budget total is CZK — otherwise those transactions were never counted and there's nothing to correct.
  const bookedVehiclePrivate = expenses.currency !== "CZK" ? 0 : expenseRows
    .filter((e) => e.deductible && e.assetId && vehicleByAsset.has(e.assetId) && e.currency === "CZK" && e.date.startsWith(`${year}-`))
    .filter((e) => { const tx = e.transactionId ? txById.get(e.transactionId) : undefined; return tx?.categoryId !== undefined && wantedCategories.has(tx.categoryId); })
    .reduce((sum, e) => sum + vehiclePrivateMinor(e, trips, vehicles, e.assetId!, year), 0);
  const mileageExtra = deductionAmount(trips, vehicles, rules?.mileage, year) ?? 0;
  const extraCzk = expenseExtra + vehicleExtra + mileageExtra - bookedVehiclePrivate;
  const businessExpensesMinor = (expenses.currency === "CZK" ? expenses.totalMinor : 0) + extraCzk;
  const results = rules ? compareRegimes(income.totalMinor, businessExpensesMinor, rules, taxYear) : [];
  const cheapest = results.filter((r) => r.eligible).sort((a, b) => a.totalMinor - b.totalMinor)[0];
  const selected = results.find((r) => r.regime === taxYear.regime);
  const dues = rules ? obligations(rules, taxYear, today) : [];
  const pastMonthly = dues.filter((o) => !o.filed && o.monthly && o.date < today);
  const [showPast, setShowPast] = useState(false);
  const visibleDues = dues.filter((o) => showPast || o.filed || o.date >= today || !o.monthly);
  const markPastFiled = () => patch({ filedOn: [...taxYear.filedOn, ...pastMonthly.filter((o) => !taxYear.filedOn.some((f) => f.filingId === o.filingId)).map((o) => ({ filingId: o.filingId, date: today }))] });
  const upcoming = dues.filter((o) => !o.filed).filter((o) => o.date >= today || o.monthly);
  const vat = rules ? vatWatch(invoices, rules, taxYear, today) : undefined;
  const share = reserveShare(selected ?? cheapest, income.totalMinor);
  const missingRates = income.unconverted.map((i) => i.currency).filter((v, i, a) => a.indexOf(v) === i);

  const toggleStep = (filingId: string, stepId: string) => {
    const existing = taxYear.steps.some((s) => s.filingId === filingId && s.stepId === stepId);
    patch({ steps: existing ? taxYear.steps.filter((s) => !(s.filingId === filingId && s.stepId === stepId)) : [...taxYear.steps, { filingId, stepId, doneAt: new Date().toISOString() }] });
  };
  const toggleFiled = (filingId: string) => {
    const existing = taxYear.filedOn.some((f) => f.filingId === filingId);
    patch({ filedOn: existing ? taxYear.filedOn.filter((f) => f.filingId !== filingId) : [...taxYear.filedOn, { filingId, date: today }] });
  };

  return <JobFrame><Page title={t("tax.title")} subtitle={t("tax.subtitle")}>
    <div className="space-y-6 pb-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="tax-tabs"><AppleSegments label={t("tax.title")} value={tab} onChange={setTab} options={[{ value: "year", label: t("tax.tab.year") }, { value: "calendar", label: t("tax.tab.calendar") }, { value: "guide", label: t("tax.tab.guide") }, { value: "reserve", label: t("tax.tab.reserve") }]} /></div>
        <div className="hidden w-32 shrink-0 sm:block"><AppleSelect label={t("tax.year")} value={String(year)} onChange={(v) => setSelection(Number(v))} options={yearOptions} hideLabel /></div>
      </div>

      <Card><CardHeader title={t("tax.regime")} icon={<ShieldCheck />} />
        <div className="mb-3 w-full sm:hidden"><AppleSelect label={t("tax.year")} value={String(year)} onChange={(v) => setSelection(Number(v))} options={yearOptions} hideLabel /></div>
        <div className="tax-regime flex flex-wrap items-center gap-x-5 gap-y-3">
          <AppleSegments label={t("tax.regime")} value={taxYear.regime} onChange={(v) => patch({ regime: v })} options={[{ value: "flat_expenses" as const, label: t("tax.regime.flat_expenses") }, { value: "flat_tax" as const, label: t("tax.regime.flat_tax") }, { value: "actual_expenses" as const, label: t("tax.regime.actual_expenses") }]} />
          {taxYear.regime === "flat_expenses" && <AppleSegments label={t("tax.activity")} value={taxYear.flatExpenseActivity ?? "liberal"} onChange={(v) => patch({ flatExpenseActivity: v })} options={(["crafts", "trade", "liberal", "rental"] as const).map((a) => ({ value: a, label: t(`tax.activity.${a}`) }))} />}
          {taxYear.regime === "flat_tax" && <AppleSegments label={t("tax.band")} value={String(taxYear.flatTaxBand ?? 1)} onChange={(v) => patch({ flatTaxBand: Number(v) as 1 | 2 | 3 })} options={["1", "2", "3"].map((v) => ({ value: v, label: `${t("tax.band")} ${v}` }))} />}
        </div>
        <p className="mt-4 text-xs text-fg-muted">{t("tax.notAdvice")}</p>
      </Card>

      {tab === "year" && <>
        <div className="tax-metrics compact-overview grid grid-cols-2 gap-3 xl:grid-cols-4" data-testid="tax-metrics">
          <Card className="p-3 sm:p-4"><Stat wrapLabel label={t("tax.income")} value={money(income.totalMinor)} icon={<Bank weight="duotone" />} /></Card>
          <Card className="p-3 sm:p-4"><Stat wrapLabel label={t("tax.expenses")} value={expenses.currency === "CZK" ? money(expenses.totalMinor) : "—"} icon={<PiggyBank weight="duotone" />} />
            <div className="mt-1 space-y-0.5 text-xs leading-snug text-fg-subtle">
              <p>{expenses.currency !== "CZK" ? `${expenses.currency} —` : t("tax.expense.rows", { count: expenses.rows.length })}</p>
              {moduleExpenses && <p>{t("tax.expenses.module", { total: money(moduleExpenses.totalMinor) })}</p>}
              {mileageExtra + vehicleExtra > 0 && <p>{t("tax.expenses.mileage", { total: money(mileageExtra + vehicleExtra) })}</p>}
            </div>
          </Card>
          {selected && <Card className="p-3 sm:p-4"><Stat wrapLabel label={t("tax.annualCost")} value={!selected.eligible ? <span className="text-danger">{money(selected.totalMinor)}</span> : money(selected.totalMinor)} icon={<ShieldCheck weight="duotone" />} />
            <div className="mt-1 space-y-0.5 text-xs leading-snug text-fg-subtle">
              <p>{selected.eligible ? t(`tax.regime.${taxYear.regime}`) : selected.blockedReason?.[cs ? "cs" : "en"]}</p>
              {selected.lines.some((l) => (l.key === "tax.social" || l.key === "tax.health") && l.minimumFloor) && <p>{t("tax.minimumsNote")}</p>}
            </div>
          </Card>}
          {vat && <Card className="p-3 sm:p-4"><Stat wrapLabel label={t("tax.vat.watch")} value={vat.fraction >= 0.8 ? <span className="text-danger">{money(vat.turnoverMinor)}</span> : money(vat.turnoverMinor)} icon={<Warning weight="duotone" />} />
            <p className="mt-1 text-xs leading-snug text-fg-subtle">{t("tax.vat.text", { amount: money(vat.turnoverMinor), threshold: money(vat.thresholdMinor), percent: formatNumber(locale, vat.fraction * 100, { maximumFractionDigits: 1 }) })}</p>
          </Card>}
        </div>
        {income.unconverted.length > 0 && <Card><CardHeader title={t("tax.unconverted", { count: income.unconverted.length, currency: missingRates.join(", ") })} icon={<Warning />} />
          <div className="flex flex-wrap gap-3">{missingRates.map((currency) => <RateField key={currency} taxYear={taxYear} currency={currency} label={t("tax.addRate", { currency })} onSave={(czkPerUnit) => patch({ rates: [...taxYear.rates.filter((r) => r.currency !== currency), { currency, czkPerUnit, source: "manual" }] })} />)}</div>
        </Card>}
        {!rules && <p className="text-sm text-fg-muted" data-testid="tax-no-rules">{t("tax.noRules", { year })}</p>}
        {rules && <Card><CardHeader title={t("tax.lines")} />
          <Field label={t("tax.expenseCategories")}>
            <div className="flex flex-wrap gap-2">
              {budget.categories.filter((c) => !c.income).map((c) => {
                const on = taxYear.expenseCategoryIds.includes(c.id);
                return <Button key={c.id} size="sm" variant={on ? "primary" : "glass"} aria-pressed={on} onPress={() => patch({ expenseCategoryIds: on ? taxYear.expenseCategoryIds.filter((i) => i !== c.id) : [...taxYear.expenseCategoryIds, c.id] })}>{c.name}</Button>;
              })}
            </div>
          </Field>
          {taxYear.expenseCategoryIds.length === 0 && <p className="mt-2 text-xs text-fg-muted">{t("tax.noExpenseCategories")}</p>}
          <div className="mt-4 overflow-x-auto rounded-lg" tabIndex={0} role="region" aria-label={t("tax.lines")}><table className="tax-lines-table w-full min-w-[560px] text-left text-xs tabular max-sm:min-w-0" aria-label={t("tax.lines")}>
            <thead className="text-fg-muted"><tr><th scope="col" className="px-2 py-3 font-medium">{t("tax.regime")}</th><th scope="col" className="px-2 py-3 font-medium">{t("tax.lines")}</th><th scope="col" className="px-2 py-3 font-medium text-right">{t("tax.annualCost")}</th></tr></thead>
            <tbody>{results.map((r) => <tr key={r.regime} className={`border-t border-hairline align-top ${cheapest?.regime === r.regime ? "bg-accent/5" : ""}`} data-testid={`tax-regime-${r.regime}`}>
              <th scope="row" className="px-2 py-3 font-medium">{t(`tax.regime.${r.regime}`)}{cheapest?.regime === r.regime && <span className="ml-2 rounded-full bg-fill px-2 py-0.5 text-[10px] font-semibold text-accent-text">{t("tax.cheapest")}</span>}{!r.eligible && <span className="mt-1 block text-[10px] font-normal text-danger">{r.blockedReason?.[cs ? "cs" : "en"]}</span>}</th>
              <td className="px-2 py-3 text-fg-muted"><ul className="space-y-1">{r.lines.map((l, i) => <li key={`${l.key}-${i}`}>{l.formula[cs ? "cs" : "en"]} <span className="text-fg-subtle">({money(l.amountMinor)})</span></li>)}</ul></td>
              <td className="px-2 py-3 text-right font-semibold">{money(r.totalMinor)}</td>
            </tr>)}</tbody>
          </table></div>
          <p className="mt-4 text-xs text-fg-subtle">{t("tax.sources", { date: rules.verifiedOn })}: {rules.sources.map((s) => s.label).join(" · ")}</p>
        </Card>}
        {rules && <TaxExplain taxYear={taxYear} incomeMinor={income.totalMinor} expensesMinor={businessExpensesMinor} results={results} obligations={dues} />}
      </>}

      {tab === "calendar" && <Card><CardHeader title={t("tax.tab.calendar")} icon={<CalendarCheck />} />
        {!rules && <p className="text-sm text-fg-muted">{t("tax.noRules", { year })}</p>}
        {rules && upcoming.length === 0 && <p className="text-sm text-fg-muted">{t("tax.nothing")}</p>}
        {pastMonthly.length > 0 && <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-fill px-3 py-2 text-xs text-fg-muted">
          <span>{t("tax.pastMonths", { count: pastMonthly.length })}</span>
          <span className="flex gap-2"><Button size="sm" variant="glass" onPress={() => setShowPast((v) => !v)}>{showPast ? t("tax.hidePast") : t("tax.showPast")}</Button><Button size="sm" onPress={markPastFiled}>{t("tax.markAllFiled")}</Button></span>
        </div>}
        <ul className="divide-y divide-hairline" data-testid="tax-obligations">{visibleDues.map((o) => <motion.li key={o.filingId} layout="position" transition={spring.gentle} animate={{ opacity: o.filed ? 0.6 : 1 }} className="flex items-center justify-between gap-3 py-3">
          <div className="min-w-0"><p className="truncate text-sm font-medium">{t(o.labelKey)}{o.monthly ? ` · ${o.date.slice(5, 7)}` : ""}</p>
            <p className={`text-xs ${o.filed ? "text-fg-subtle" : o.date < today ? "text-danger" : "text-fg-muted"}`}>{o.filed ? t("tax.filed", { date: o.filed }) : o.date < today ? t("tax.overdue") : t("tax.dueIn", { date: date(o.date) })}</p></div>
          <Button size="sm" variant={o.filed ? "glass" : "primary"} onPress={() => toggleFiled(o.filingId)}>{o.filed ? t("tax.unfile") : t("tax.markFiled")}</Button>
        </motion.li>)}</ul>
      </Card>}

      {tab === "guide" && <div className="space-y-6">{GUIDE_FILINGS.map((f) => {
        const done = f.steps.filter((s) => taxYear.steps.some((x) => x.filingId === f.filingId && x.stepId === s));
        return <Card key={f.filingId}><CardHeader title={t(f.titleKey)} icon={<ListChecks />} action={<span className="tabular text-xs text-fg-subtle">{t("tax.guide.done", { done: done.length, total: f.steps.length })}</span>} />
          <ProgressBar className="mb-4" value={done.length / f.steps.length} label={t("tax.guide.done", { done: done.length, total: f.steps.length })} color={done.length === f.steps.length ? "var(--success)" : undefined} />
          <ul className="space-y-2">{f.steps.map((s, i) => {
            const checked = taxYear.steps.some((x) => x.filingId === f.filingId && x.stepId === s);
            return <li key={s}><Button className="h-auto min-h-11 w-full justify-start gap-3 whitespace-normal py-2 text-left" aria-pressed={checked} onPress={() => toggleStep(f.filingId, s)}>
              <span aria-hidden className="shrink-0"><CheckCircleMark checked={checked} size={20} /></span>
              <span className={`text-sm transition-colors duration-200 ${checked ? "text-fg-subtle line-through" : ""}`}>{i + 1}. {t(s)}</span>
            </Button></li>;
          })}</ul>
          {done.length > 0 && <Button size="sm" className="mt-3" onPress={() => patch({ steps: taxYear.steps.filter((s) => s.filingId !== f.filingId) })}><X className="size-3.5" />{t("tax.guide.reset")}</Button>}
        </Card>;
      })}</div>}

      {tab === "reserve" && <Card><CardHeader title={t("tax.tab.reserve")} icon={<PiggyBank />} />
        {share.percent > 0 ? <>
          <p className="text-3xl font-semibold tracking-tight" data-testid="tax-reserve-share">{t("tax.reserve.share", { percent: formatNumber(locale, share.percent * 100, { maximumFractionDigits: 1 }) })}</p>
          <ProgressBar className="mt-4 h-2" value={share.percent} label={t("tax.tab.reserve")} />
          <p className="mt-3 text-sm text-fg-muted">{t("tax.reserve.soFar", { amount: money(share.toSetAsideMinor) })}</p>
          <p className="mt-2 text-xs text-fg-subtle">{t("tax.reserve.hint")}</p>
        </> : <p className="text-sm text-fg-muted">{cs ? "Přidej uhrazené faktury pro odhad rezervy." : "Add paid invoices to estimate the reserve."}</p>}
      </Card>}
    </div>
  </Page></JobFrame>;
}

function RateField({ taxYear, currency, label, onSave }: { taxYear: TaxYear; currency: string; label: string; onSave: (rate: number) => void }) {
  const existing = taxYear.rates.find((r) => r.currency === currency);
  const [value, setValue] = useState(existing ? String(existing.czkPerUnit) : "");
  return <div className="flex items-end gap-2"><Field label={label}><Input type="number" inputMode="decimal" min="0.0001" step="0.0001" value={value} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setValue(e.target.value)} className="w-28" /></Field>
    <Button size="sm" variant="primary" onPress={() => { const n = Number(value.replace(",", ".")); if (n > 0 && n < 1e6) onSave(n); }}>OK</Button></div>;
}
