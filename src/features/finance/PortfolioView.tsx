"use client";

import { ChartLineUp, PencilSimple, CurrencyCircleDollar, PiggyBank, Plus, Trash, TrendDown, TrendUp, Wallet } from "@/components/icons";
import { useMemo, useState } from "react";
import { Area, Bar as BarShape, BarChart, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import { ACTIVE_DOT, AXIS_TICK, ChartTooltip } from "@/components/ui/charts";
import { AnimatedNumber, Button, Card, CardHeader, EmptyState, Segmented, Select } from "@/components/ui/primitives";
import { dayKey, addDays } from "@/lib/dates";
import { useLocale, useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { formatMoney, formatPercent, formatPrice, formatQuantity, localeTag } from "./format";
import { FX_SYMBOLS, useFxRates } from "./fx";
import { BASE_CURRENCY, closeOn, dividendsByMonth, portfolioSeries, seriesDays, summarizeLedger, tradeCash, tradeRate, type PortfolioTrade, type TradeKind } from "./ledger";
import { CLASS_ICON, instrumentName, Pill, TONE_TEXT, toneOf } from "./parts";
import { lookupInstrument, RowButton, usePortfolioDefault } from "./PortfolioCard";
import { usePortfolio } from "./portfolioState";
import { useInstruments } from "./state";
import { TaxPanel } from "./TaxPanel";
import { TradeDialog, type TradeDraft } from "./TradeDialog";
import { useBars } from "./useBars";
import { useQuotes } from "./useMarket";

export const PORTFOLIO_BENCHMARKS = [
  { id: "SPX", name: "S&P 500", currency: "USD" },
  { id: "NDX", name: "Nasdaq 100", currency: "USD" },
  { id: ".DJI", name: "Dow Jones", currency: "USD" },
  { id: ".STOXX50E", name: "Euro Stoxx 50", currency: "EUR" },
  { id: ".GDAXI", name: "DAX", currency: "EUR" },
] as const;

type ChartRange = "3M" | "1Y" | "ALL";
type ChartUnit = "czk" | "pct";
type LedgerFilter = "all" | TradeKind;
const RANGE_DAYS: Record<ChartRange, number | null> = { "3M": 92, "1Y": 366, ALL: null };
const KIND_TONE: Record<TradeKind, string> = { buy: "bg-accent/12 text-accent", sell: "bg-warning/12 text-warning", dividend: "bg-success/12 text-success" };

/** The full portfolio: every buy, sale and dividend, its return in crowns and how it compares with an index. */
export function PortfolioView() {
  const t = useT();
  const locale = useLocale();
  const instruments = useInstruments();
  const trades = usePortfolio((s) => s.trades);
  const fx = useFxRates();
  const symbols = useMemo(() => [...new Set(trades.map((x) => x.symbol))], [trades]);
  const { quotes, unreachable } = useQuotes(symbols, { spark: false });
  const [benchmarkId, setBenchmarkId] = useState<string>("SPX");
  const benchmark = PORTFOLIO_BENCHMARKS.find((b) => b.id === benchmarkId) ?? PORTFOLIO_BENCHMARKS[0];
  const [draft, setDraft] = useState<TradeDraft | PortfolioTrade | null>(null);
  const selected = usePortfolioDefault(instruments);
  const today = dayKey();

  const first = trades[0]?.date ?? null;
  const barIds = useMemo(() => {
    const currencies = new Set([...trades.map((x) => x.currency), benchmark.currency, ...Object.keys(FX_SYMBOLS)]);
    return [...symbols, benchmark.id, ...[...currencies].flatMap((c) => (c && FX_SYMBOLS[c] ? [FX_SYMBOLS[c]] : []))];
  }, [symbols, benchmark, trades]);
  // Rates for a year back load before the first trade, so a backdated one finds its day's rate.
  const history = useBars(barIds, first ?? addDays(today, -365));
  // Offline, the currency the history was quoted in stands in for the live quote's.
  const quotedIn = useMemo(() => {
    const known = Object.fromEntries(symbols.map((s) => [s, quotes[s]?.currency ?? history.currencies[s] ?? instruments.find((x) => x.id === s)?.currency]));
    return (symbol: string) => known[symbol];
  }, [symbols, quotes, history.currencies, instruments]);
  const fxOn = useMemo(() => (currency: string, day: string) => closeOn(history.bars[FX_SYMBOLS[currency]], day) ?? fx.rates[currency], [history.bars, fx.rates]);
  const fxOnDay = useMemo(() => (currency: string, day: string) => closeOn(history.bars[FX_SYMBOLS[currency]], day), [history.bars]);
  // Offline the last saved close stands in for the live price.
  const prices = useMemo(() => Object.fromEntries(symbols.map((s) => [s, quotes[s]?.price ?? history.bars[s]?.at(-1)?.close])), [symbols, quotes, history.bars]);
  const summary = useMemo(() => summarizeLedger(trades, prices, fx.rates, today, quotedIn), [trades, prices, fx.rates, today, quotedIn]);
  const series = useMemo(() => {
    if (!first || history.loading) return [];
    const bars = { ...history.bars };
    // Today's point uses the live price, so the chart ends where the headline does.
    for (const s of symbols) if (quotes[s]?.price !== undefined && bars[s]) bars[s] = [...bars[s], { time: Date.parse(`${today}T12:00:00Z`) / 1000, close: quotes[s]!.price }];
    return portfolioSeries({ trades, days: seriesDays(addDays(first, -1), today), bars, fxOn, benchmark: { symbol: benchmark.id, currency: benchmark.currency }, quotedIn });
  }, [first, history, symbols, quotes, today, trades, fxOn, benchmark, quotedIn]);

  const benchmarkEnd = [...series].reverse().find((p) => p.benchmark !== null);
  const benchmarkReturn = benchmarkEnd && benchmarkEnd.invested > 0 && benchmarkEnd.benchmark !== null ? benchmarkEnd.benchmark - benchmarkEnd.invested : null;
  const name = (symbol: string) => instrumentName(t, lookupInstrument(instruments, symbol, quotes[symbol]));
  const money = (v: number, signed = false) => formatMoney(locale, v, BASE_CURRENCY, signed);

  if (trades.length === 0) {
    return (
      <Card>
        <EmptyState
          icon={<Wallet />}
          title={t("finance.ledger.emptyTitle")}
          hint={t("finance.ledger.emptyHint")}
          action={
            <Button variant="primary" onClick={() => setDraft({ kind: "buy", symbol: selected })}>
              <Plus /> {t("finance.ledger.add")}
            </Button>
          }
        />
        {draft && <TradeDialog draft={draft} instruments={instruments} quotes={quotes} fxRates={fx.rates} fxOn={fxOnDay} onClose={() => setDraft(null)} />}
      </Card>
    );
  }

  const tone = toneOf(summary.totalReturnCzk);
  const beat = benchmarkReturn === null ? null : summary.totalReturnCzk - benchmarkReturn;
  return (
    <div className="flex flex-col gap-4" data-testid="portfolio-view">
      <Card strong className="overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-medium text-fg-muted">{t("finance.ledger.value")}</p>
            <p className="tabular mt-1 text-[34px] leading-none font-semibold tracking-tight max-sm:text-[28px]" data-testid="portfolio-value">
              <AnimatedNumber value={summary.valueCzk} format={(n) => money(n)} />
            </p>
            <p className={cn("tabular mt-2 flex flex-wrap items-center gap-2 text-sm font-medium", TONE_TEXT[tone])}>
              {tone === "down" ? <TrendDown className="size-4" /> : <TrendUp className="size-4" />}
              {money(summary.totalReturnCzk, true)}
              {summary.totalReturnPct !== null && <Pill tone={tone}>{formatPercent(locale, summary.totalReturnPct)}</Pill>}
              <span className="text-fg-subtle">{t("finance.ledger.totalReturn")}</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" size="sm" onClick={() => setDraft({ kind: "buy", symbol: selected })}>
              <Plus /> {t("finance.ledger.add")}
            </Button>
          </div>
        </div>
        <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-4 border-t border-hairline pt-4 sm:grid-cols-3 xl:grid-cols-6">
          <Figure label={t("finance.ledger.invested")} value={money(summary.investedCzk)} />
          <Figure label={t("finance.ledger.unrealized")} value={money(summary.unrealizedCzk, true)} tone={toneOf(summary.unrealizedCzk)} sub={`${t("finance.ledger.priceEffect")} ${money(summary.priceEffectCzk, true)} · ${t("finance.ledger.currencyEffect")} ${money(summary.currencyEffectCzk, true)}`} />
          <Figure label={t("finance.ledger.realized")} value={money(summary.realizedCzk, true)} tone={toneOf(summary.realizedCzk)} />
          <Figure label={t("finance.ledger.dividends")} value={money(summary.dividendsCzk)} tone={summary.dividendsCzk > 0 ? "up" : "neutral"} />
          <Figure label={t("finance.ledger.xirr")} value={summary.xirr === null ? "—" : formatPercent(locale, summary.xirr * 100)} tone={summary.xirr === null ? "neutral" : toneOf(summary.xirr)} sub={t("finance.ledger.xirrHint")} />
          <Figure label={t("finance.ledger.vs", { name: benchmark.name })} value={beat === null ? "—" : money(beat, true)} tone={beat === null ? "neutral" : toneOf(beat)} sub={benchmarkReturn === null ? undefined : t("finance.ledger.vsHint", { value: money(benchmarkReturn, true) })} />
        </dl>
        {(summary.fxMissing > 0 || summary.unpriced > 0 || unreachable || fx.staleSince) && (
          <p className="mt-3 text-xs text-fg-subtle">
            {[
              summary.fxMissing > 0 && t("finance.ledger.fxMissing", { count: summary.fxMissing }),
              summary.unpriced > 0 && t("finance.ledger.unpriced", { count: summary.unpriced }),
              (unreachable || fx.staleSince) && t("finance.ledger.offline"),
            ].filter(Boolean).join(" ")}
          </p>
        )}
      </Card>

      <PerformanceCard series={series} loading={history.loading} cached={history.cached} benchmark={benchmark} onBenchmark={setBenchmarkId} />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader icon={<PiggyBank />} title={t("finance.ledger.holdings")} />
          <ul className="-mx-2 flex flex-col" aria-label={t("finance.ledger.holdings")}>
            {summary.rows.map((row) => {
              const x = lookupInstrument(instruments, row.symbol, quotes[row.symbol]);
              const Icon = CLASS_ICON[x.assetClass];
              const open = row.quantity > 0;
              const rowTone = toneOf(open ? row.unrealizedCzk ?? 0 : row.realizedCzk);
              return (
                <li key={row.symbol} className={cn("group rounded-2xl px-2 py-2.5 transition-colors hover:bg-fill", !open && "opacity-70")}>
                  <button type="button" className="flex w-full min-w-0 items-center gap-3 text-left" onClick={() => setDraft({ kind: "buy", symbol: row.symbol })} aria-label={t("finance.portfolio.tradeOf", { name: name(row.symbol) })}>
                    <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-fill text-fg-muted">
                      <Icon className="size-[18px]" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14.5px] font-medium">{name(row.symbol)}</span>
                      <span className="tabular mt-0.5 block truncate text-xs text-fg-subtle">
                        {open ? `${formatQuantity(locale, row.quantity)} × ${formatPrice(locale, row.cost / row.quantity)} ${row.currency}` : t("finance.ledger.closed")}
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-0.5">
                      <span className="tabular text-[14.5px] font-semibold">{open ? (row.valueCzk === null ? "—" : money(row.valueCzk)) : money(row.realizedCzk, true)}</span>
                      <span className={cn("tabular text-xs font-medium", TONE_TEXT[rowTone])}>
                        {open && row.unrealizedCzk !== null ? `${money(row.unrealizedCzk, true)}${row.costCzk > 0 ? ` · ${formatPercent(locale, (row.unrealizedCzk / row.costCzk) * 100)}` : ""}` : row.dividendsCzk > 0 ? `${t("finance.ledger.dividends")} ${money(row.dividendsCzk)}` : ""}
                      </span>
                    </span>
                  </button>
                  {open && row.weight > 0 && (
                    <div className="mt-2 ml-12 h-1 overflow-hidden rounded-full bg-fill" aria-hidden>
                      <div className="h-full rounded-full bg-accent transition-[width] duration-700" style={{ width: `${row.weight * 100}%` }} />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
        <DividendsCard trades={trades} rates={fx.rates} />
      </div>

      <LedgerCard trades={trades} rates={fx.rates} name={name} onEdit={setDraft} />

      <TaxPanel trades={trades} prices={prices} rates={fx.rates} currencyOf={quotedIn} name={name} />
      {draft && <TradeDialog key={"id" in draft ? draft.id : "new"} draft={draft} instruments={instruments} quotes={quotes} fxRates={fx.rates} fxOn={fxOnDay} onClose={() => setDraft(null)} />}
    </div>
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

function PerformanceCard({ series, loading, cached, benchmark, onBenchmark }: { series: ReturnType<typeof portfolioSeries>; loading: boolean; cached: boolean; benchmark: (typeof PORTFOLIO_BENCHMARKS)[number]; onBenchmark: (id: string) => void }) {
  const t = useT();
  const locale = useLocale();
  const [range, setRange] = useState<ChartRange>("ALL");
  const [unit, setUnit] = useState<ChartUnit>("czk");
  const data = useMemo(() => {
    const days = RANGE_DAYS[range];
    const from = days === null ? "" : addDays(dayKey(), -days);
    return series
      .filter((p) => p.date >= from && (p.portfolio !== null || p.benchmark !== null))
      .map((p) => {
        const pct = (v: number | null) => (v === null || p.invested <= 0 ? null : (v / p.invested - 1) * 100);
        return unit === "czk" ? { date: p.date, portfolio: p.portfolio, benchmark: p.benchmark, invested: p.invested } : { date: p.date, portfolio: pct(p.portfolio), benchmark: pct(p.benchmark), invested: 0 };
      });
  }, [series, range, unit]);
  const fmtDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(localeTag(locale), { day: "numeric", month: "short", year: "2-digit" });
  const fmt = (v: number) => (unit === "czk" ? formatMoney(locale, v, BASE_CURRENCY) : formatPercent(locale, v));
  const names: Record<string, string> = { portfolio: t("finance.ledger.portfolio"), benchmark: benchmark.name, invested: t("finance.ledger.invested") };

  return (
    <Card>
      <CardHeader
        icon={<ChartLineUp />}
        title={t("finance.ledger.performance")}
        action={
          <Select aria-label={t("finance.ledger.benchmark")} value={benchmark.id} onChange={(e) => onBenchmark(e.target.value)} className="h-8 w-auto text-xs">
            {PORTFOLIO_BENCHMARKS.map((b) => (
              <option key={b.id} value={b.id}>
                {t("finance.ledger.vs", { name: b.name })}
              </option>
            ))}
          </Select>
        }
      />
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <Segmented<ChartRange> label={t("finance.ledger.range")} value={range} onChange={setRange} options={(["3M", "1Y", "ALL"] as const).map((r) => ({ value: r, label: t(`finance.ledger.range.${r}`) }))} />
        <Segmented<ChartUnit> label={t("finance.ledger.unit")} value={unit} onChange={setUnit} options={[{ value: "czk", label: "CZK" }, { value: "pct", label: "%" }]} />
      </div>
      <div className="h-72 max-sm:h-60" data-testid="portfolio-chart">
        {data.length > 1 ? (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 0 }}>
              <defs>
                <linearGradient id="pf-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--accent)" stopOpacity={0.28} />
                  <stop offset="100%" stopColor="var(--accent)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="var(--hairline)" />
              <XAxis dataKey="date" tick={AXIS_TICK} tickLine={false} axisLine={false} minTickGap={40} tickFormatter={fmtDay} />
              <YAxis tick={AXIS_TICK} tickLine={false} axisLine={false} width={unit === "czk" ? 74 : 48} tickFormatter={(v: number) => (unit === "czk" ? new Intl.NumberFormat(localeTag(locale), { notation: "compact", maximumFractionDigits: 1 }).format(v) : `${Math.round(v)} %`)} domain={["auto", "auto"]} />
              <Tooltip content={<ChartTooltip formatLabel={fmtDay} formatValue={(v) => fmt(v)} />} cursor={{ stroke: "var(--fg-subtle)", strokeDasharray: "3 3" }} />
              {unit === "czk" && <Line type="stepAfter" dataKey="invested" name={names.invested} stroke="var(--fg-subtle)" strokeDasharray="4 4" strokeWidth={1.5} dot={false} isAnimationActive={false} />}
              <Line type="monotone" dataKey="benchmark" name={names.benchmark} stroke="#e0a03c" strokeWidth={2} dot={false} connectNulls activeDot={{ ...ACTIVE_DOT, fill: "#e0a03c" }} />
              <Area type="monotone" dataKey="portfolio" name={names.portfolio} stroke="var(--accent)" strokeWidth={2.25} fill="url(#pf-fill)" connectNulls activeDot={ACTIVE_DOT} />
            </ComposedChart>
          </ResponsiveContainer>
        ) : (
          <div className="grid h-full place-items-center text-sm text-fg-subtle">{loading ? t("finance.ledger.loading") : t("finance.ledger.noHistory")}</div>
        )}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-fg-muted" aria-hidden>
        <li className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-accent" />{names.portfolio}</li>
        <li className="flex items-center gap-1.5"><span className="size-2 rounded-full" style={{ background: "#e0a03c" }} />{t("finance.ledger.sameMoney", { name: benchmark.name })}</li>
        {unit === "czk" && <li className="flex items-center gap-1.5"><span className="h-0.5 w-3 bg-fg-subtle" />{names.invested}</li>}
        {cached && <li className="text-fg-subtle">{t("finance.ledger.cachedHistory")}</li>}
      </ul>
    </Card>
  );
}

function DividendsCard({ trades, rates }: { trades: PortfolioTrade[]; rates: Record<string, number> }) {
  const t = useT();
  const locale = useLocale();
  const months = useMemo(() => dividendsByMonth(trades, rates), [trades, rates]);
  const last12 = useMemo(() => {
    const out: { month: string; amountCzk: number }[] = [];
    const now = new Date();
    for (let i = 11; i >= 0; i--) {
      const d = new Date(Date.UTC(now.getFullYear(), now.getMonth() - i, 1));
      const month = d.toISOString().slice(0, 7);
      out.push({ month, amountCzk: months.find((m) => m.month === month)?.amountCzk ?? 0 });
    }
    return out;
  }, [months]);
  const trailing = last12.reduce((n, m) => n + m.amountCzk, 0);
  const total = months.reduce((n, m) => n + m.amountCzk, 0);
  const fmtMonth = (m: string) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString(localeTag(locale), { month: "short" });
  return (
    <Card>
      <CardHeader icon={<CurrencyCircleDollar />} title={t("finance.ledger.dividends")} />
      <div className="mb-3 grid grid-cols-2 gap-4">
        <Figure label={t("finance.ledger.trailing")} value={formatMoney(locale, trailing, BASE_CURRENCY)} tone={trailing > 0 ? "up" : "neutral"} />
        <Figure label={t("finance.ledger.allTime")} value={formatMoney(locale, total, BASE_CURRENCY)} />
      </div>
      {total > 0 ? (
        <div className="h-40">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={last12} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
              <XAxis dataKey="month" tick={AXIS_TICK} tickLine={false} axisLine={false} tickFormatter={fmtMonth} interval={1} />
              <Tooltip content={<ChartTooltip formatLabel={(m) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString(localeTag(locale), { month: "long", year: "numeric" })} formatValue={(v) => formatMoney(locale, v, BASE_CURRENCY)} />} cursor={{ fill: "var(--fill)" }} />
              <BarShape dataKey="amountCzk" name={t("finance.ledger.dividends")} fill="var(--success, #2f9e8f)" radius={[6, 6, 2, 2]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <p className="text-sm text-fg-subtle">{t("finance.ledger.noDividends")}</p>
      )}
    </Card>
  );
}

function LedgerCard({ trades, rates, name, onEdit }: { trades: PortfolioTrade[]; rates: Record<string, number>; name: (symbol: string) => string; onEdit: (trade: PortfolioTrade) => void }) {
  const t = useT();
  const locale = useLocale();
  const [filter, setFilter] = useState<LedgerFilter>("all");
  const list = useMemo(() => [...trades].reverse().filter((x) => filter === "all" || x.kind === filter), [trades, filter]);
  const remove = (trade: PortfolioTrade) => {
    const gone = usePortfolio.getState().removeTrade(trade.id);
    if (!gone) return toast.error(t("finance.ledger.removeBlocked"));
    toast(t("finance.ledger.removed"), { action: { label: t("common.undo"), onClick: () => usePortfolio.getState().restoreTrades([gone]) } });
  };
  const fmtDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(localeTag(locale), { day: "numeric", month: "short", year: "numeric" });
  return (
    <Card>
      <CardHeader
        icon={<Wallet />}
        title={t("finance.ledger.title")}
        action={<Segmented<LedgerFilter> label={t("finance.ledger.filter")} value={filter} onChange={setFilter} options={(["all", "buy", "sell", "dividend"] as const).map((k) => ({ value: k, label: t(k === "all" ? "finance.ledger.all" : `finance.ledger.kind.${k}`) }))} className="max-sm:hidden" />}
      />
      <Segmented<LedgerFilter> label={t("finance.ledger.filter")} value={filter} onChange={setFilter} options={(["all", "buy", "sell", "dividend"] as const).map((k) => ({ value: k, label: t(k === "all" ? "finance.ledger.all" : `finance.ledger.kind.${k}`) }))} className="mb-3 w-full sm:hidden [&>button]:flex-1" />
      <ul className="-mx-2 flex flex-col" aria-label={t("finance.ledger.title")}>
        {list.map((trade) => {
          const rate = tradeRate(trade, rates);
          const cash = tradeCash(trade);
          return (
            <li key={trade.id} className="flex items-center gap-2 rounded-2xl px-2 py-2 transition-colors hover:bg-fill">
              <span className={cn("shrink-0 rounded-lg px-2 py-1 text-[11px] font-semibold", KIND_TONE[trade.kind])}>{t(`finance.ledger.kind.${trade.kind}`)}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{name(trade.symbol)}</span>
                <span className="tabular block truncate text-xs text-fg-subtle">
                  {fmtDay(trade.date)} · {trade.kind === "dividend" ? formatMoney(locale, trade.amount, trade.currency) : `${formatQuantity(locale, trade.quantity)} × ${formatPrice(locale, trade.price)} ${trade.currency}`}
                  {trade.note ? ` · ${trade.note}` : ""}
                </span>
              </span>
              <span className="flex shrink-0 flex-col items-end">
                <span className={cn("tabular text-sm font-semibold", cash > 0 ? "text-success" : "text-fg")}>{rate === null ? formatMoney(locale, cash, trade.currency, true) : formatMoney(locale, cash * rate, BASE_CURRENCY, true)}</span>
                {trade.currency !== BASE_CURRENCY && <span className="tabular text-[11px] text-fg-subtle">{trade.fxCzk ? `@ ${formatPrice(locale, trade.fxCzk, 3)}` : t("finance.ledger.noRate")}</span>}
              </span>
              <RowButton label={t("finance.ledger.editOf", { name: name(trade.symbol) })} onClick={() => onEdit(trade)}>
                <PencilSimple className="size-4" />
              </RowButton>
              <RowButton label={t("finance.ledger.removeOf", { name: name(trade.symbol) })} onClick={() => remove(trade)} danger>
                <Trash className="size-4" />
              </RowButton>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

