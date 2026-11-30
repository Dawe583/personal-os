"use client";

import { useMemo, useState } from "react";
import { motion } from "motion/react";
import { ChartLineUp, Gauge, ShieldCheck, TrendUp, Warning } from "@/components/icons";
import { Card, CardHeader } from "@/components/ui/primitives";
import { Metric } from "@/features/jobs/ui";
import { useT, useLocale } from "@/lib/i18n";
import { dayKey } from "@/lib/dates";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { useNetWorth } from "./useNetWorth";
import { SimulatorFanChart } from "./SimulatorFanChart";
import { MAX_HORIZON, MIN_HORIZON, monthlyAverage, monthlySums, simulate, STRESS_IDS, subscriptionMonthly, type StressId } from "./simulator";

function Slider({ label, value, min, max, step, format, onChange, tone = "var(--accent)" }: {
  label: string; value: number; min: number; max: number; step: number; format: (n: number) => string; onChange: (n: number) => void; tone?: string;
}) {
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <span className="text-xs font-medium text-fg-muted">{label}</span>
        <span className="tabular text-sm font-semibold">{format(value)}</span>
      </div>
      <input type="range" aria-label={label} min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full" style={{ accentColor: tone }} />
    </div>
  );
}

/** Net worth & runway scenario simulator — fully local, deterministic. */
export function SimulatorPanel() {
  const t = useT();
  const locale = useLocale();
  const cs = locale === "cs";
  const budget = useStore((s) => s.budget);
  const plans = useStore((s) => s.cashflow);
  const { result: netWorth } = useNetWorth();

  const currency = budget.currency;
  const money = useMemo(() => {
    const fmt = new Intl.NumberFormat(cs ? "cs-CZ" : "en-GB", { style: "currency", currency, maximumFractionDigits: 0 });
    return (minor: number) => fmt.format(minor / 100);
  }, [cs, currency]);
  const compact = useMemo(() => {
    const fmt = new Intl.NumberFormat(cs ? "cs-CZ" : "en-GB", { notation: "compact", maximumFractionDigits: 1 });
    return (minor: number) => fmt.format(minor / 100);
  }, [cs]);

  const defaults = useMemo(() => {
    const plan = plans.find((p) => p.currency === currency);
    const txBalance = Math.round(budget.transactions.reduce((s, x) => s + x.amount, 0) * 100);
    const income = monthlyAverage(monthlySums(budget.transactions, (a) => a > 0).map((m) => Math.round(m * 100)));
    const spent = monthlyAverage(monthlySums(budget.transactions, (a) => a < 0).map((m) => Math.round(m * 100)));
    const subs = budget.subscriptions.filter((s) => !s.cancelled && s.currency === currency).reduce((sum, s) => sum + subscriptionMonthly(Math.round(s.amount * 100), s.cycle), 0);
    const last = netWorth?.points.at(-1);
    return {
      cashMinor: plan?.balanceMinor ?? txBalance,
      portfolioMinor: Math.round((last?.portfolio ?? 0) * 100),
      incomeMinor: income,
      expensesMinor: spent + subs,
    };
  }, [plans, currency, budget, netWorth]);

  const [months, setMonths] = useState(24);
  const [savingsRate, setSavingsRate] = useState(30);
  const [returnPct, setReturnPct] = useState(7);
  const [volPct, setVolPct] = useState(15);
  const [inflationPct, setInflationPct] = useState(2.5);
  const [fxShock, setFxShock] = useState(0);
  const [expenseFactor, setExpenseFactor] = useState(100);
  const [stress, setStress] = useState<StressId>("none");

  const expensesMinor = Math.round(defaults.expensesMinor * (expenseFactor / 100));
  const incomeMinor = useMemo(() => {
    if (savingsRate >= 95) return Math.round(defaults.incomeMinor);
    const derived = expensesMinor / (1 - savingsRate / 100);
    return Math.round(Math.max(derived, expensesMinor * (savingsRate <= 0 ? 0.8 : 1)));
  }, [savingsRate, expensesMinor, defaults.incomeMinor]);

  const sim = useMemo(() => simulate({
    months,
    cashMinor: defaults.cashMinor,
    portfolioMinor: defaults.portfolioMinor,
    monthlyIncomeMinor: incomeMinor,
    monthlyExpensesMinor: expensesMinor,
    expectedReturnPct: returnPct,
    volatilityPct: volPct,
    inflationPct,
    fxShockPct: fxShock,
    stress,
  }), [months, defaults, incomeMinor, expensesMinor, returnPct, volPct, inflationPct, fxShock, stress]);

  const monthLabel = (i: number) => {
    const d = new Date(`${dayKey()}T12:00:00`);
    d.setMonth(d.getMonth() + sim.points[i].month);
    return new Intl.DateTimeFormat(cs ? "cs-CZ" : "en-GB", { month: "short", year: "2-digit" }).format(d);
  };
  const monthsText = (n: number) => cs ? `${n} ${n === 1 ? "měsíc" : n <= 4 ? "měsíce" : "měsíců"}` : `${n} mo`;

  const netCash = incomeMinor - expensesMinor;

  return (
    <div className="flex flex-col gap-6 pb-6">
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4" data-testid="simulator-metrics">
        <Metric label={t("finance.sim.endMedian")} value={money(sim.endP50)} detail={monthLabel(sim.points.length - 1)} icon={<TrendUp />} />
        <Metric label={t("finance.sim.runway")} value={sim.runwayMonths === null ? `${months}+ ${cs ? "měs." : "mo"}` : monthsText(sim.runwayMonths)} detail={t("finance.sim.runwayHint")} icon={<Gauge />} danger={sim.runwayMonths !== null} />
        <Metric label={t("finance.sim.bearRunway")} value={sim.bearRunwayMonths === null ? `${months}+ ${cs ? "měs." : "mo"}` : monthsText(sim.bearRunwayMonths)} detail={t("finance.sim.bearHint")} icon={<ShieldCheck />} danger={sim.bearRunwayMonths !== null} />
        <Metric label={t("finance.sim.breakEven")} value={sim.breakEvenMonth === null ? "—" : monthsText(sim.breakEvenMonth)} detail={t("finance.sim.breakEvenHint")} icon={<ChartLineUp />} />
      </div>

      <Card>
        <CardHeader title={t("finance.sim.chartTitle")} icon={<ChartLineUp />} />
        <SimulatorFanChart
          points={sim.points}
          format={compact}
          monthLabel={monthLabel}
          labels={{ bear: t("finance.sim.bear"), base: t("finance.sim.base"), bull: t("finance.sim.bull"), real: t("finance.sim.real"), month: t("finance.sim.month") }}
        />
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-xs text-fg-muted">
          <span><span className="text-accent-text">—</span> {t("finance.sim.base")} (p50)</span>
          <span><span className="text-accent-text">┄</span> {t("finance.sim.bear")} p10 · {t("finance.sim.bull")} p90</span>
          <span className="text-warning">┄ {t("finance.sim.real")}</span>
          <span className="text-danger">┄ {t("finance.sim.zeroLine")}</span>
        </div>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title={t("finance.sim.controls")} icon={<Gauge />} />
          <div className="grid gap-5 sm:grid-cols-2">
            <Slider label={t("finance.sim.horizon")} value={months} min={MIN_HORIZON} max={MAX_HORIZON} step={1} format={(n) => monthsText(n)} onChange={setMonths} />
            <Slider label={t("finance.sim.savingsRate")} value={savingsRate} min={0} max={80} step={1} format={(n) => `${n} %`} onChange={setSavingsRate} />
            <Slider label={t("finance.sim.return")} value={returnPct} min={-10} max={20} step={0.5} format={(n) => `${n} %`} onChange={setReturnPct} />
            <Slider label={t("finance.sim.volatility")} value={volPct} min={0} max={40} step={1} format={(n) => `${n} %`} onChange={setVolPct} />
            <Slider label={t("finance.sim.inflation")} value={inflationPct} min={0} max={12} step={0.5} format={(n) => `${n} %`} onChange={setInflationPct} />
            <Slider label={t("finance.sim.fxShock")} value={fxShock} min={-20} max={20} step={1} format={(n) => `${n > 0 ? "+" : ""}${n} %`} onChange={setFxShock} />
            <Slider label={t("finance.sim.expenses")} value={expenseFactor} min={50} max={200} step={5} format={(n) => `${n} %`} onChange={setExpenseFactor} />
          </div>
          <div className="mt-5 grid grid-cols-2 gap-3 border-t border-hairline pt-4 text-xs sm:grid-cols-3" data-testid="simulator-flows">
            <div><p className="text-fg-muted">{t("finance.sim.startNetWorth")}</p><p className="tabular mt-0.5 font-semibold">{money(defaults.cashMinor + defaults.portfolioMinor)}</p></div>
            <div><p className="text-fg-muted">{t("finance.sim.income")}</p><p className="tabular mt-0.5 font-semibold">{money(incomeMinor)}</p></div>
            <div><p className="text-fg-muted">{t("finance.sim.expensesLabel")}</p><p className="tabular mt-0.5 font-semibold">{money(expensesMinor)}</p></div>
            <div><p className="text-fg-muted">{t("finance.sim.netFlow")}</p><p className={cn("tabular mt-0.5 font-semibold", netCash < 0 && "text-danger")}>{money(netCash)}</p></div>
            <div><p className="text-fg-muted">{t("finance.sim.cash")}</p><p className="tabular mt-0.5 font-semibold">{money(defaults.cashMinor)}</p></div>
            <div><p className="text-fg-muted">{t("finance.sim.portfolio")}</p><p className="tabular mt-0.5 font-semibold">{money(defaults.portfolioMinor)}</p></div>
          </div>
        </Card>

        <Card>
          <CardHeader title={t("finance.sim.stressTitle")} icon={<Warning />} />
          <div className="flex flex-wrap gap-2" role="group" aria-label={t("finance.sim.stressTitle")}>
            {STRESS_IDS.map((id) => (
              <button
                key={id}
                type="button"
                aria-pressed={stress === id}
                onClick={() => setStress(id)}
                className={cn("min-h-11 rounded-full border px-4 py-2 text-sm transition-all", stress === id ? "border-[var(--accent)] bg-[var(--accent)]/12 font-semibold text-fg" : "border-separator text-fg-muted hover:text-fg")}
                data-testid={`stress-${id}`}
              >
                {t(`finance.sim.stress.${id}`)}
              </button>
            ))}
          </div>
          <p className="mt-4 text-sm text-fg-muted">{t(`finance.sim.stress.${stress}.desc`)}</p>
          <p className="mt-3 text-xs text-fg-subtle">{t("finance.sim.disclaimer")}</p>
        </Card>
      </div>

      <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-xs text-fg-subtle">
        {t("finance.sim.localNote")}
      </motion.p>
    </div>
  );
}
