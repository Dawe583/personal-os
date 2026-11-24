"use client";

import Link from "next/link";
import { Bank, ChartLineUp, Desktop, FileText, ScaleIcon, TrendDown, TrendUp, Wallet } from "@/components/icons";
import { useMemo, useState } from "react";
import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ACTIVE_DOT, AXIS_TICK, ChartTooltip } from "@/components/ui/charts";
import { AnimatedNumber, Card, CardHeader, EmptyState, Segmented } from "@/components/ui/primitives";
import { addDays, dayKey } from "@/lib/dates";
import { useLocale, useT } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import { ruleFor } from "@/lib/taxes/rules";
import { cn } from "@/lib/utils";
import { formatMoney, formatPercent, localeTag } from "./format";
import { FX_SYMBOLS, useFxRates } from "./fx";
import { BASE_CURRENCY, closeOn, portfolioSeries, seriesDays } from "./ledger";
import { NET_WORTH_PARTS, netWorthSeries, netWorthStart, type NetWorthPart } from "./netWorth";
import { Pill, TONE_TEXT, toneOf } from "./parts";
import { usePortfolio } from "./portfolioState";
import { useInstruments } from "./state";
import { useBars } from "./useBars";
import { useQuotes } from "./useMarket";

type Range = "3M" | "1Y" | "ALL";
const RANGE_DAYS: Record<Range, number | null> = { "3M": 92, "1Y": 366, ALL: null };
const PART_COLOR: Record<NetWorthPart, string> = { portfolio: "var(--accent)", cash: "#3fa37a", assets: "#8a7ad6", receivables: "#e0a03c", debt: "#d0605e" };
const PART_ICON = { portfolio: ChartLineUp, cash: Wallet, assets: Desktop, receivables: FileText, debt: Bank } as const;
const PART_HREF: Record<NetWorthPart, string> = { portfolio: "/finance?tab=portfolio", cash: "/budget", assets: "/assets", receivables: "/invoices", debt: "/assets" };

/** Everything owned minus everything owed, in crowns, over time. */
export function NetWorthView() {
  const t = useT();
  const locale = useLocale();
  const budget = useStore((s) => s.budget);
  const invoices = useStore((s) => s.invoices);
  const assets = useStore((s) => s.assets);
  const trades = usePortfolio((s) => s.trades);
  const fx = useFxRates();
  const today = dayKey();
  const [range, setRange] = useState<Range>("1Y");
  const [hidden, setHidden] = useState<Set<NetWorthPart>>(() => new Set());

  const symbols = useMemo(() => [...new Set(trades.map((x) => x.symbol))], [trades]);
  const { latest } = useQuotes(symbols, { spark: false });
  const instruments = useInstruments();
  const currencies = useMemo(
    () => new Set([...trades.map((x) => x.currency), budget.currency, ...invoices.map((i) => i.currency), ...assets.map((a) => a.currency)].filter((c) => c !== BASE_CURRENCY)),
    [trades, budget.currency, invoices, assets],
  );
  const first = useMemo(
    () => netWorthStart([trades[0]?.date, ...budget.transactions.map((x) => x.date), ...invoices.map((i) => i.issued), ...assets.map((a) => a.purchasedOn)]),
    [trades, budget.transactions, invoices, assets],
  );
  // Every known rate loads with holdings, since a holding may be quoted in another currency than it was bought in.
  const barIds = useMemo(() => [...symbols, ...new Set([...(symbols.length ? Object.keys(FX_SYMBOLS) : []), ...currencies].map((c) => FX_SYMBOLS[c]).filter(Boolean))], [symbols, currencies]);
  const history = useBars(barIds, barIds.length ? first : null);
  const quotedIn = useMemo(() => {
    const known = Object.fromEntries(symbols.map((s) => [s, latest[s]?.currency ?? history.currencies[s] ?? instruments.find((x) => x.id === s)?.currency]));
    return (symbol: string) => known[symbol];
  }, [symbols, latest, history.currencies, instruments]);
  // Today takes the live rate like Portfolio does; a past day only its own close, never today's rate.
  const fxOn = useMemo(
    () => (currency: string, day: string) => (day >= today ? fx.rates[currency] ?? closeOn(history.bars[FX_SYMBOLS[currency]], day) : closeOn(history.bars[FX_SYMBOLS[currency]], day)),
    [history.bars, fx.rates, today],
  );

  const result = useMemo(() => {
    if (!first) return null;
    const days = seriesDays(first, today);
    const bars = { ...history.bars };
    for (const s of symbols) if (latest[s]?.price) bars[s] = [...(bars[s] ?? []), { time: Date.parse(`${today}T00:00:00Z`) / 1000, close: latest[s].price }];
    const pf = trades.length ? portfolioSeries({ trades, days, bars, fxOn, quotedIn }) : [];
    const byDay = new Map(pf.map((p) => [p.date, p.holdings]));
    const firstTrade = trades.reduce<string | null>((min, x) => (!min || x.date < min ? x.date : min), null);
    return netWorthSeries({ days, holdings: (d) => (firstTrade && firstTrade <= d ? byDay.get(d) ?? null : 0), budget, invoices, assets, fxOn, rulesFor: ruleFor });
  }, [first, today, history.bars, symbols, latest, trades, fxOn, quotedIn, budget, invoices, assets]);

  if (!result || !first) {
    return (
      <Card>
        <EmptyState icon={<ScaleIcon />} title={t("finance.netWorth.emptyTitle")} hint={t("finance.netWorth.emptyHint")} />
      </Card>
    );
  }

  const points = result.points;
  const now = points[points.length - 1];
  const from = RANGE_DAYS[range] === null ? "" : addDays(today, -RANGE_DAYS[range]!);
  const shown = points.filter((p) => p.date >= from);
  // The change counts from the last point at or before the cutoff, so nothing between it and the first shown sample is skipped.
  const start = points.findLast((p) => p.date <= from) ?? shown[0] ?? now;
  const change = now.total - start.total;
  const changePct = start.total > 0 ? (change / start.total) * 100 : null;
  const tone = toneOf(change);
  const money = (v: number, signed = false) => formatMoney(locale, v, BASE_CURRENCY, signed);
  const fmtDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(localeTag(locale), { day: "numeric", month: "short", year: "2-digit" });
  const names = Object.fromEntries([...NET_WORTH_PARTS.map((p) => [p, t(`finance.netWorth.part.${p}`)]), ["total", t("finance.netWorth.total")]]) as Record<NetWorthPart | "total", string>;
  const data = shown.map((p) => {
    const row: Record<string, number | string> = { date: p.date };
    for (const part of NET_WORTH_PARTS) if (!hidden.has(part)) row[part] = Math.round(p[part]);
    row.total = Math.round(NET_WORTH_PARTS.reduce((sum, part) => (hidden.has(part) ? sum : sum + p[part]), 0));
    return row;
  });
  const toggle = (part: NetWorthPart) =>
    setHidden((h) => {
      const next = new Set(h);
      if (next.has(part)) next.delete(part);
      else next.add(part);
      return next;
    });

  return (
    <div className="flex flex-col gap-4" data-testid="net-worth-view">
      <Card strong className="overflow-hidden">
        <p className="text-xs font-medium text-fg-muted">{t("finance.netWorth.title")}</p>
        <p className="tabular mt-1 text-[34px] leading-none font-semibold tracking-tight max-sm:text-[28px]" data-testid="net-worth-total">
          <AnimatedNumber value={now.total} format={(n) => money(n)} />
        </p>
        <p className={cn("tabular mt-2 flex flex-wrap items-center gap-2 text-sm font-medium", TONE_TEXT[tone])}>
          {tone === "down" ? <TrendDown className="size-4" /> : <TrendUp className="size-4" />}
          {money(change, true)}
          {changePct !== null && <Pill tone={tone}>{formatPercent(locale, changePct)}</Pill>}
          <span className="text-fg-subtle">{t(`finance.netWorth.since.${range}`)}</span>
        </p>
        <ul className="mt-4 grid grid-cols-2 gap-2 border-t border-hairline pt-4 sm:grid-cols-3 lg:grid-cols-5" aria-label={t("finance.netWorth.parts")}>
          {NET_WORTH_PARTS.map((part) => {
            const Icon = PART_ICON[part];
            const off = hidden.has(part);
            return (
              <li key={part}>
                <button
                  type="button"
                  aria-pressed={!off}
                  onClick={() => toggle(part)}
                  className={cn("w-full rounded-xl border border-hairline px-3 py-2.5 text-left transition hover:bg-fill focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none", off && "opacity-45")}
                >
                  <span className="flex items-center gap-1.5 text-xs text-fg-muted">
                    <span className="size-2 rounded-full" style={{ background: PART_COLOR[part] }} />
                    <Icon className="size-3.5" />
                    {names[part]}
                  </span>
                  <span className={cn("tabular mt-1 block text-[15px] font-semibold", part === "debt" && now.debt < 0 && TONE_TEXT.down)}>{money(now[part])}</span>
                </button>
              </li>
            );
          })}
        </ul>
        <p className="mt-2 text-[11px] text-fg-subtle">{t("finance.netWorth.toggleHint")}</p>
      </Card>

      <Card>
        <CardHeader icon={<ScaleIcon />} title={t("finance.netWorth.overTime")} action={<Segmented<Range> label={t("finance.ledger.range")} value={range} onChange={setRange} options={(["3M", "1Y", "ALL"] as const).map((r) => ({ value: r, label: t(`finance.ledger.range.${r}`) }))} />} />
        <div className="h-80 max-sm:h-64" data-testid="net-worth-chart">
          {data.length > 1 ? (
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 0 }} stackOffset="sign">
                <CartesianGrid vertical={false} stroke="var(--hairline)" />
                <XAxis dataKey="date" tick={AXIS_TICK} tickLine={false} axisLine={false} minTickGap={40} tickFormatter={fmtDay} />
                <YAxis tick={AXIS_TICK} tickLine={false} axisLine={false} width={74} tickFormatter={(v: number) => new Intl.NumberFormat(localeTag(locale), { notation: "compact", maximumFractionDigits: 1 }).format(v)} />
                <Tooltip content={<ChartTooltip formatLabel={fmtDay} formatValue={(v) => money(v)} />} cursor={{ stroke: "var(--fg-subtle)", strokeDasharray: "3 3" }} />
                {NET_WORTH_PARTS.filter((p) => !hidden.has(p)).map((part) => (
                  <Area key={part} type="monotone" dataKey={part} name={names[part]} stackId="nw" stroke={PART_COLOR[part]} strokeWidth={1.25} fill={PART_COLOR[part]} fillOpacity={0.22} activeDot={false} isAnimationActive={false} />
                ))}
                <Line type="monotone" dataKey="total" name={names.total} stroke="var(--fg)" strokeWidth={2.25} dot={false} activeDot={ACTIVE_DOT} />
              </ComposedChart>
            </ResponsiveContainer>
          ) : (
            <div className="grid h-full place-items-center text-sm text-fg-subtle">{t("finance.netWorth.oneDay")}</div>
          )}
        </div>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-fg-muted">
          <span className="flex items-center gap-1.5"><span className="h-0.5 w-3 bg-fg" />{names.total}</span>
          {result.unconverted.length > 0 && <span className="text-fg-subtle">{t("finance.netWorth.unconverted", { list: result.unconverted.join(", ") })}</span>}
          {trades.length > 0 && result.unpricedDays > 0 && !history.loading && <span className="text-fg-subtle">{t("finance.netWorth.unpriced")}</span>}
          {(fx.staleSince || history.cached) && <span className="text-fg-subtle">{t("finance.ledger.offline")}</span>}
        </div>
      </Card>

      <Card>
        <CardHeader icon={<FileText />} title={t("finance.netWorth.sources")} />
        <ul className="grid gap-1 text-sm sm:grid-cols-2">
          {NET_WORTH_PARTS.map((part) => (
            <li key={part} className="flex items-start gap-2 rounded-lg px-2 py-1.5">
              <span className="mt-1.5 size-2 shrink-0 rounded-full" style={{ background: PART_COLOR[part] }} />
              <span className="min-w-0">
                <Link href={PART_HREF[part]} className="font-medium hover:underline">{names[part]}</Link>
                <span className="block text-xs text-fg-subtle">{t(`finance.netWorth.explain.${part}`)}</span>
              </span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
