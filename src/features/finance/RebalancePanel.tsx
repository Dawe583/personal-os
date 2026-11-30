"use client";

import { useMemo, useState } from "react";
import { motion } from "motion/react";
import { ArrowsDownUp, CurrencyCircleDollar, Target, TrendDown, TrendUp } from "@/components/icons";
import { Button, Card, CardHeader, EmptyState, Input } from "@/components/ui/primitives";
import { dayKey } from "@/lib/dates";
import { useLocale, useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { formatMoney, formatPercent, localeTag } from "./format";
import { useFxRates } from "./fx";
import { BASE_CURRENCY, summarizeLedger } from "./ledger";
import { dividendSummary } from "./dividends";
import { allocateInflow, driftRows, rebalanceDeltas, totalDrift, untargetedWeight, type BucketValue } from "./rebalance";
import { useRebalance } from "./rebalanceState";
import { usePortfolio } from "./portfolioState";
import { instrumentName } from "./parts";
import { useInstruments } from "./state";
import { useQuotes } from "./useMarket";
import { lookupInstrument } from "./PortfolioCard";

/** Allocation targets, cash-inflow helper, buy/sell deltas and dividend income in one local-first panel. */
export function RebalancePanel() {
  const t = useT();
  const locale = useLocale();
  const instruments = useInstruments();
  const trades = usePortfolio((s) => s.trades);
  const fx = useFxRates();
  const targets = useRebalance((s) => s.targets);
  const threshold = useRebalance((s) => s.driftThresholdPct);
  const setTarget = useRebalance((s) => s.setTarget);
  const removeTarget = useRebalance((s) => s.removeTarget);
  const normalize = useRebalance((s) => s.normalize);
  const setThreshold = useRebalance((s) => s.setThreshold);
  const [cash, setCash] = useState(10_000);
  const [targetKey, setTargetKey] = useState("");
  const [targetWeight, setTargetWeight] = useState(25);
  const symbols = useMemo(() => [...new Set(trades.map((x) => x.symbol))], [trades]);
  const { quotes } = useQuotes(symbols, { spark: false });
  const prices = useMemo(() => Object.fromEntries(symbols.map((s) => [s, quotes[s]?.price])), [symbols, quotes]);
  const quotedIn = useMemo(() => (s: string) => quotes[s]?.currency ?? instruments.find((x) => x.id === s)?.currency, [quotes, instruments]);
  const today = dayKey();
  const summary = useMemo(() => summarizeLedger(trades, prices, fx.rates, today, quotedIn), [trades, prices, fx.rates, today, quotedIn]);
  const name = (symbol: string) => instrumentName(t, lookupInstrument(instruments, symbol, quotes[symbol]));

  const rows = useMemo(() => {
    const byClass = new Map<string, number>();
    const bySymbol = new Map<string, number>();
    for (const r of summary.rows) {
      if (!r.valueCzk || r.quantity <= 0) continue;
      bySymbol.set(r.symbol, (bySymbol.get(r.symbol) ?? 0) + r.valueCzk);
      const cls = instruments.find((x) => x.id === r.symbol)?.assetClass;
      if (cls) byClass.set(cls, (byClass.get(cls) ?? 0) + r.valueCzk);
    }
    const symbolTargets = new Set(targets.filter((x) => x.kind === "symbol").map((x) => x.key));
    const classTargets = new Set(targets.filter((x) => x.kind === "class").map((x) => x.key));
    const values: BucketValue[] = targets.map((x) => ({
      key: x.key,
      valueCzk: (x.kind === "symbol" ? bySymbol : byClass).get(x.key) ?? 0,
    }));
    // Value of holdings no target claims, as the "other" bucket.
    let other = 0;
    for (const [symbol, v] of bySymbol) {
      const cls = instruments.find((x) => x.id === symbol)?.assetClass;
      if (!symbolTargets.has(symbol) && !(cls && classTargets.has(cls))) other += v;
    }
    values.push({ key: "__other__", valueCzk: other });
    return { values, rows: driftRows(values, targets, threshold), deltas: rebalanceDeltas(values, targets, threshold) };
  }, [summary.rows, targets, threshold, instruments]);
  const inflow = useMemo(() => allocateInflow(rows.values, targets, cash), [rows.values, targets, cash]);
  const divSummary = useMemo(() => dividendSummary(
    trades,
    fx.rates,
    (s) => summary.rows.find((r) => r.symbol === s && r.quantity > 0)?.costCzk ?? null,
    (s) => summary.rows.find((r) => r.symbol === s)?.valueCzk ?? null,
    today,
  ), [trades, fx.rates, summary.rows, today]);

  const money = (n: number) => formatMoney(locale, n, BASE_CURRENCY);
  const freePct = untargetedWeight(targets) * 100;
  const maxDividend = Math.max(1, ...divSummary.byMonth.map((m) => m.grossCzk));
  const fmtMonth = (m: string) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString(localeTag(locale), { month: "short" });

  return (
    <div className="flex flex-col gap-4" data-testid="finance-rebalance">
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader icon={<Target />} title={t("finance.rebalance.targets")} action={<Button variant="ghost" size="sm" onClick={normalize}>{t("finance.rebalance.normalize")}</Button>} />
          <div className="space-y-3">
            {targets.map((target) => {
              const row = rows.rows.find((r) => r.key === target.key);
              return (
                <motion.div layout key={target.id} className="rounded-2xl bg-fill/50 p-3">
                  <div className="mb-1 flex items-center justify-between gap-2 text-sm">
                    <span className="truncate font-medium">{target.key}</span>
                    <span className="tabular shrink-0 text-fg-muted">{formatPercent(locale, target.weight * 100, false)}</span>
                  </div>
                  <div className="relative h-2 overflow-hidden rounded-full bg-fill">
                    <div className={cn("h-full rounded-full transition-[width]", row?.offTarget ? "bg-warning" : "bg-accent")} style={{ width: `${Math.min(100, (row?.current ?? 0) * 100)}%` }} />
                    <div className="absolute inset-y-0 w-0.5 bg-fg" style={{ left: `${Math.min(100, target.weight * 100)}%` }} aria-hidden />
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <input aria-label={t("finance.rebalance.targetFor", { key: target.key })} type="range" min="0" max="100" step="1" value={Math.round(target.weight * 100)} onChange={(e) => setTarget(target.kind, target.key, Number(e.target.value) / 100)} className="min-w-0 flex-1" />
                    <button type="button" aria-label={t("common.delete")} className="shrink-0 text-fg-subtle hover:text-danger" onClick={() => removeTarget(target.kind, target.key)}>×</button>
                  </div>
                  <div className="mt-1 text-xs text-fg-subtle">{row ? `${t("finance.rebalance.drift")}: ${formatPercent(locale, row.drift, true)} pp` : ""}</div>
                </motion.div>
              );
            })}
            <div className="grid grid-cols-[minmax(0,1fr)_5rem_auto] gap-2">
              <Input aria-label={t("finance.rebalance.targetKey")} placeholder="AAPL / etf" value={targetKey} onChange={(e) => setTargetKey(e.target.value)} list="rebalance-keys" />
              <datalist id="rebalance-keys">
                {symbols.map((s) => <option key={s} value={s}>{name(s)}</option>)}
                {[...new Set(instruments.map((x) => x.assetClass))].map((c) => <option key={c} value={c} />)}
              </datalist>
              <Input aria-label={t("finance.rebalance.targetWeight")} type="number" min="0" max="100" value={targetWeight} onChange={(e) => setTargetWeight(Number(e.target.value))} />
              <Button variant="primary" size="sm" onClick={() => {
                const isClass = instruments.some((x) => x.assetClass === targetKey.trim());
                if (setTarget(isClass ? "class" : "symbol", targetKey, targetWeight / 100)) setTargetKey("");
              }}>{t("common.add")}</Button>
            </div>
            <label className="flex items-center justify-between gap-3 text-xs text-fg-muted">
              <span className="truncate">{t("finance.rebalance.threshold")}</span>
              <input aria-label={t("finance.rebalance.threshold")} type="range" min="1" max="20" value={threshold} onChange={(e) => setThreshold(Number(e.target.value))} className="w-28" />
              <span className="tabular">{threshold} pp</span>
            </label>
            <p className="text-xs text-fg-subtle">{t("finance.rebalance.untargeted", { pct: formatPercent(locale, freePct, false) })}</p>
          </div>
        </Card>

        <Card>
          <CardHeader icon={<ArrowsDownUp />} title={t("finance.rebalance.driftTitle")} />
          <div className="mb-4 flex items-end justify-between gap-3">
            <div><p className="text-xs text-fg-muted">{t("finance.rebalance.totalDrift")}</p><p className="tabular text-2xl font-semibold">{formatPercent(locale, totalDrift(rows.rows), false)} pp</p></div>
            <span className="shrink-0 text-xs text-fg-subtle">{money(summary.valueCzk)}</span>
          </div>
          <div className="space-y-3">
            {rows.rows.map((row) => (
              <div key={row.key} className="min-w-0">
                <div className="mb-1 flex justify-between gap-2 text-xs">
                  <span className="truncate">{row.key === "__other__" ? t("finance.rebalance.other") : row.key}</span>
                  <span className={cn("tabular shrink-0", row.offTarget ? "text-warning" : "text-fg-muted")}>{formatPercent(locale, row.current * 100, false)} / {formatPercent(locale, row.target * 100, false)}</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-fill">
                  <div className={cn("h-full rounded-full transition-[width]", row.offTarget ? "bg-warning" : "bg-accent")} style={{ width: `${Math.min(100, row.current * 100)}%` }} />
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader icon={<CurrencyCircleDollar />} title={t("finance.rebalance.cashTitle")} />
          <label className="mb-3 block text-xs text-fg-muted">
            {t("finance.rebalance.cashLabel")}
            <Input className="mt-1" type="number" min="0" inputMode="numeric" value={cash} onChange={(e) => setCash(Math.max(0, Number(e.target.value)))} aria-label={t("finance.rebalance.cashLabel")} />
          </label>
          {inflow.length ? (
            <ul className="space-y-2">{inflow.map((slice) => (
              <li key={slice.key} className="flex items-center justify-between gap-2 rounded-xl bg-fill/50 px-3 py-2 text-sm">
                <span className="truncate">{slice.key}</span>
                <span className="tabular shrink-0 font-semibold">{money(slice.amountCzk)} <span className="text-xs font-normal text-fg-muted">({formatPercent(locale, slice.share * 100, false)})</span></span>
              </li>
            ))}</ul>
          ) : <p className="text-sm text-fg-subtle">{t("finance.rebalance.addTargets")}</p>}
        </Card>
        <Card>
          <CardHeader icon={<TrendUp />} title={t("finance.rebalance.deltaTitle")} />
          {rows.deltas.filter((d) => Math.abs(d.deltaCzk) > 1).length ? (
            <ul className="space-y-2">{rows.deltas.filter((d) => Math.abs(d.deltaCzk) > 1).map((d) => (
              <li key={d.key} className="flex items-center justify-between gap-2 rounded-xl bg-fill/50 px-3 py-2 text-sm">
                <span className="truncate">{d.key === "__other__" ? t("finance.rebalance.other") : d.key}</span>
                <span className={cn("tabular shrink-0 font-semibold", d.deltaCzk > 0 ? "text-success" : "text-danger")}>
                  {d.deltaCzk > 0 ? <TrendUp className="mr-1 inline size-4" /> : <TrendDown className="mr-1 inline size-4" />}
                  {money(Math.abs(d.deltaCzk))}
                </span>
              </li>
            ))}</ul>
          ) : <p className="text-sm text-fg-subtle">{t("finance.rebalance.balanced")}</p>}
        </Card>
      </div>

      <Card>
        <CardHeader icon={<CurrencyCircleDollar />} title={t("finance.rebalance.dividendsTitle")} />
        {divSummary.events.length ? (
          <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
            <div className="grid grid-cols-2 gap-4">
              <div><p className="text-xs text-fg-muted">{t("finance.rebalance.trailing")}</p><p className="tabular text-lg font-semibold text-success">{money(divSummary.trailingNetCzk)}</p><p className="text-[11px] text-fg-subtle">{t("finance.rebalance.gross", { amount: money(divSummary.trailingGrossCzk) })}</p></div>
              <div><p className="text-xs text-fg-muted">{t("finance.rebalance.taxEstimate")}</p><p className="tabular text-lg font-semibold">−{money(divSummary.estimatedTaxCzk)}</p><p className="text-[11px] text-fg-subtle">{t("finance.rebalance.taxRate")}</p></div>
              <div><p className="text-xs text-fg-muted">{t("finance.rebalance.yieldOnCost")}</p><p className="tabular text-lg font-semibold">{divSummary.yieldOnCost === null ? "—" : formatPercent(locale, divSummary.yieldOnCost * 100, false)}</p></div>
              <div><p className="text-xs text-fg-muted">{t("finance.rebalance.yield")}</p><p className="tabular text-lg font-semibold">{divSummary.yieldOnValue === null ? "—" : formatPercent(locale, divSummary.yieldOnValue * 100, false)}</p></div>
            </div>
            <div>
              <p className="mb-2 text-xs text-fg-muted">{t("finance.rebalance.calendar")}</p>
              <div className="grid grid-cols-12 items-end gap-1" role="img" aria-label={t("finance.rebalance.calendar")}>
                {divSummary.byMonth.map((m) => (
                  <div key={m.month} className="flex flex-col items-center gap-1">
                    <div className="w-full rounded-sm bg-success/70 transition-[height]" style={{ height: `${Math.max(2, (m.grossCzk / maxDividend) * 96)}px` }} title={`${m.month}: ${money(m.grossCzk)}`} />
                    <span className="text-[9px] text-fg-subtle">{fmtMonth(m.month)}</span>
                  </div>
                ))}
              </div>
              {divSummary.bySymbol.length ? (
                <ul className="mt-3 space-y-1.5">{divSummary.bySymbol.slice(0, 6).map((r) => (
                  <li key={r.symbol} className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-medium">{name(r.symbol)}</span>
                    <span className="tabular shrink-0 text-fg-muted">{r.yieldOnCost === null ? "" : `${formatPercent(locale, r.yieldOnCost * 100, false)} YoC · `}{money(r.trailingCzk)}</span>
                  </li>
                ))}</ul>
              ) : null}
            </div>
          </div>
        ) : (
          <EmptyState icon={<CurrencyCircleDollar />} title={t("finance.rebalance.noDividends")} hint={t("finance.rebalance.noDividendsHint")} />
        )}
      </Card>
    </div>
  );
}
