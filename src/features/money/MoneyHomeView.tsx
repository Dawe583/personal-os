"use client";

import { ArrowRight, Bank, CalendarClock, ChartLineUp, FileSignature, Hourglass, ReceiptText, Repeat, Timer, Wallet, WarningCircle } from "@/components/icons";
import { useMemo, type ReactNode } from "react";
import { Page } from "@/components/shell/Page";
import { ShellLink } from "@/components/shell/ShellLink";
import { Badge, Card, CardHeader, EmptyState, ProgressBar, Stat, Stagger } from "@/components/ui/primitives";
import { formatDayMonth, formatMonth, formatNumber, formatShortDay } from "@/lib/format";
import { useLocale, useT, type TFunction } from "@/lib/i18n";
import { useToday } from "@/lib/hooks";
import type { MessageKey } from "@/lib/locales/en";
import { moneyHomeSnapshot, type MoneyAttention, type MoneyCashflowSummary, type MoneyHomeSnapshot } from "@/lib/money-home";
import { useStore } from "@/lib/store";
import type { Locale } from "@/lib/types";
import { cn } from "@/lib/utils";

const money = (locale: Locale, minor: number, currency: string) => formatNumber(locale, minor / 100, { style: "currency", currency, maximumFractionDigits: minor % 100 ? 2 : 0 });
const hours = (locale: Locale, minutes: number) => formatNumber(locale, minutes / 60, { maximumFractionDigits: 1 });
const monthCount = (locale: Locale, months: number) => formatNumber(locale, months, { maximumFractionDigits: 1 });

function attentionText(item: MoneyAttention, t: TFunction, locale: Locale, today: string, fmt: (minor: number, currency: string) => string) {
  const date = item.date ? formatShortDay(locale, item.date) : "";
  const amount = item.amountMinor !== undefined && item.currency ? fmt(item.amountMinor, item.currency) : "";
  switch (item.kind) {
    case "zero": return t("moneyHome.attention.zero", { currency: item.title, date });
    case "reserve": return t("moneyHome.attention.reserve", { currency: item.title, date, amount });
    case "invoice": return t("moneyHome.attention.invoice", { title: item.title, days: item.detail ?? "0", amount });
    case "unbilled": return t("moneyHome.attention.unbilled", { count: item.detail ?? "0", amount: amount || t("moneyHome.unpriced") });
    case "subscription": return t("moneyHome.attention.subscription", { title: item.title, date, amount });
    case "tax": return t("moneyHome.attention.tax", { title: t(item.title as MessageKey), date });
    case "document": return item.date && item.date < today ? t("moneyHome.attention.documentExpired", { title: item.title, date }) : t("moneyHome.attention.document", { title: item.title, date });
    case "spending": return t("moneyHome.attention.spending", { amount });
  }
}

function AttentionCard({ snapshot, fmt }: { snapshot: MoneyHomeSnapshot; fmt: (minor: number, currency: string) => string }) {
  const t = useT();
  const locale = useLocale();
  const today = useToday();
  return <Card className="xl:col-span-5" data-testid="money-attention">
    <CardHeader icon={<WarningCircle weight="duotone" />} title={t("moneyHome.attention.title")} action={<Badge color={snapshot.attention.some((x) => x.tone === "danger") ? "var(--danger)" : "var(--warning)"}>{snapshot.attention.length}</Badge>} />
    {snapshot.attention.length === 0 ? (
      <EmptyState icon={<Bank weight="duotone" />} title={t("moneyHome.attention.clear")} hint={t("moneyHome.attention.clearHint")} />
    ) : (
      <ul className="-mx-2 divide-y divide-hairline">
        {snapshot.attention.slice(0, 7).map((item) => (
          <li key={item.id}>
            <ShellLink href={item.href} className="group flex min-h-12 items-center gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-fill focus-visible:-outline-offset-2">
              <span aria-hidden className={cn("size-2 shrink-0 rounded-full", item.tone === "danger" ? "bg-danger" : item.tone === "warning" ? "bg-warning" : "bg-accent")} />
              <span className="min-w-0 flex-1 text-sm leading-snug wrap-anywhere">{attentionText(item, t, locale, today, fmt)}</span>
              <ArrowRight aria-hidden className="size-4 shrink-0 text-fg-subtle transition-transform group-hover:translate-x-0.5" />
            </ShellLink>
          </li>
        ))}
      </ul>
    )}
  </Card>;
}

function BalanceSparkline({ plan }: { plan: MoneyCashflowSummary }) {
  const points = plan.dailyBalances;
  if (points.length < 2) return <div className="h-16 rounded-2xl bg-fill/70" aria-hidden />;
  const width = 260;
  const height = 64;
  const values = [plan.balanceMinor, ...points.map((point) => point.balance)];
  const min = Math.min(...values, plan.reserveMinor);
  const max = Math.max(...values, plan.reserveMinor);
  const span = Math.max(1, max - min);
  const xy = values.map((value, index) => [8 + (index / Math.max(1, values.length - 1)) * (width - 16), height - 8 - ((value - min) / span) * (height - 16)] as const);
  const path = xy.map(([x, y], index) => `${index ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const reserveY = height - 8 - ((plan.reserveMinor - min) / span) * (height - 16);
  return <svg viewBox={`0 0 ${width} ${height}`} aria-hidden className="h-16 w-full overflow-visible">
    <line x1="8" x2={width - 8} y1={reserveY} y2={reserveY} stroke="var(--warning)" strokeDasharray="3 4" strokeWidth="1" opacity="0.65" />
    <path d={path} fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx={xy.at(-1)![0]} cy={xy.at(-1)![1]} r="3" fill="var(--accent)" />
  </svg>;
}

function CashflowCard({ snapshot, fmt }: { snapshot: MoneyHomeSnapshot; fmt: (minor: number, currency: string) => string }) {
  const t = useT();
  const locale = useLocale();
  return <Card className="xl:col-span-7" data-testid="money-cashflow">
    <CardHeader icon={<ChartLineUp weight="duotone" />} title={t("moneyHome.cashflow")} action={<ShellLink href="/cashflow" className="text-xs font-semibold text-accent-text">{t("moneyHome.open")}</ShellLink>} />
    {snapshot.cashflow.length === 0 ? (
      <EmptyState icon={<ChartLineUp weight="duotone" />} title={t("moneyHome.noCashflow")} hint={t("moneyHome.noCashflowHint")} action={<ShellLink href="/cashflow" className="text-sm font-semibold text-accent-text">{t("moneyHome.setCashflow")}</ShellLink>} />
    ) : (
      <div className="grid gap-3">
        {snapshot.cashflow.map((plan) => {
          const reserveShare = plan.balanceMinor > 0 ? Math.min(1, Math.max(0, plan.reserveMinor / plan.balanceMinor)) : 0;
          return <ShellLink key={plan.currency} href={`/cashflow?currency=${plan.currency}`} className="group grid gap-3 rounded-2xl border border-hairline bg-bg-elevated/70 p-3.5 transition-colors hover:border-hairline-strong hover:bg-fill focus-visible:-outline-offset-2 sm:grid-cols-[150px_1fr_auto] sm:items-center sm:p-4">
            <span className="min-w-0">
              <span className="flex items-center gap-2 text-sm font-semibold"><Badge>{plan.currency}</Badge>{plan.reserveOn && <Badge color="var(--warning)">{t("moneyHome.reserveRisk")}</Badge>}</span>
              <span className="tabular mt-2 block text-2xl font-semibold tracking-tight">{fmt(plan.balanceMinor, plan.currency)}</span>
              <span className="mt-1 block text-xs text-fg-muted">{t("moneyHome.reserveOf", { amount: fmt(plan.reserveMinor, plan.currency) })}</span>
            </span>
            <span className="min-w-0">
              <BalanceSparkline plan={plan} />
              <span className="mt-2 block"><ProgressBar value={reserveShare} label={t("moneyHome.reserveProgress")} color="var(--warning)" /></span>
            </span>
            <span className="grid min-w-28 grid-cols-2 gap-2 text-right sm:grid-cols-1">
              <span><span className="block text-[11px] font-medium uppercase tracking-wide text-fg-subtle">{t("moneyHome.runway")}</span><span className="tabular text-sm font-semibold">{plan.runwayMonths === undefined ? "—" : t("moneyHome.months", { n: monthCount(locale, plan.runwayMonths) })}</span></span>
              <span><span className="block text-[11px] font-medium uppercase tracking-wide text-fg-subtle">{t("moneyHome.burn")}</span><span className="tabular text-sm font-semibold">{plan.burnMinor ? fmt(plan.burnMinor, plan.currency) : "—"}</span></span>
            </span>
          </ShellLink>;
        })}
      </div>
    )}
  </Card>;
}

function MonthCard({ snapshot, fmt }: { snapshot: MoneyHomeSnapshot; fmt: (minor: number, currency: string) => string }) {
  const t = useT();
  const locale = useLocale();
  const month = snapshot.monthly;
  return <Card className="xl:col-span-4" data-testid="money-month">
    <CardHeader icon={<Wallet weight="duotone" />} title={formatMonth(locale, snapshot.month)} action={<ShellLink href="/budget" className="text-xs font-semibold text-accent-text">{t("moneyHome.open")}</ShellLink>} />
    <dl className="grid gap-2.5">
      {[
        [t("moneyHome.income"), fmt(month.incomeMinor, month.currency)],
        [t("moneyHome.spent"), fmt(month.spentMinor, month.currency)],
        [t("moneyHome.net"), fmt(month.netMinor, month.currency)],
      ].map(([label, value]) => <div key={label} className="flex items-baseline justify-between gap-3"><dt className="text-xs font-medium text-fg-muted">{label}</dt><dd className="tabular text-xl font-semibold tracking-tight">{value}</dd></div>)}
    </dl>
    {month.limitMinor > 0 && <div className="mt-5">
      <div className="mb-2 flex justify-between text-xs text-fg-muted"><span>{t("moneyHome.envelope")}</span><span className="tabular">{formatNumber(locale, month.spentShare ?? 0, { style: "percent", maximumFractionDigits: 0 })}</span></div>
      <ProgressBar value={month.spentShare ?? 0} label={t("moneyHome.envelope")} color={(month.spentShare ?? 0) > 1 ? "var(--danger)" : "var(--accent)"} />
    </div>}
    <ul className="mt-5 space-y-2.5 border-t border-hairline pt-4">
      {month.topCategories.map((category) => <li key={category.id} className="flex items-center gap-2 text-sm"><span className="size-2 rounded-full" style={{ background: category.color }} /><span className="min-w-0 flex-1 truncate">{category.name}</span><span className="tabular text-fg-muted">{fmt(category.totalMinor, month.currency)}</span></li>)}
    </ul>
  </Card>;
}

function RowLink({ href, icon, title, meta, value, danger }: { href: string; icon: ReactNode; title: ReactNode; meta?: ReactNode; value?: ReactNode; danger?: boolean }) {
  return <li><ShellLink href={href} className="group flex min-h-12 items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-fill focus-visible:-outline-offset-2">
    <span aria-hidden className={cn("icon-tile grid size-8 shrink-0 place-items-center rounded-[10px] [&_svg]:size-4", danger && "text-danger")}>{icon}</span>
    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{title}</span>{meta && <span className="mt-0.5 block truncate text-xs text-fg-muted">{meta}</span>}</span>
    {value && <span className={cn("tabular shrink-0 text-sm font-semibold", danger && "text-danger")}>{value}</span>}
  </ShellLink></li>;
}

function ReceivablesCard({ snapshot, fmt }: { snapshot: MoneyHomeSnapshot; fmt: (minor: number, currency: string) => string }) {
  const t = useT();
  const locale = useLocale();
  const rows = snapshot.invoices
    .flatMap((group) => group.items.map((item) => ({ ...item, currency: group.currency })))
    .sort((a, b) => Number(b.status === "overdue") - Number(a.status === "overdue") || (b.daysOverdue ?? 0) - (a.daysOverdue ?? 0) || a.invoice.due.localeCompare(b.invoice.due))
    .slice(0, 5);
  return <Card className="xl:col-span-4" data-testid="money-receivables">
    <CardHeader icon={<ReceiptText weight="duotone" />} title={t("moneyHome.receivables")} action={<ShellLink href="/invoices" className="text-xs font-semibold text-accent-text">{t("moneyHome.open")}</ShellLink>} />
    {rows.length === 0 ? <EmptyState icon={<ReceiptText weight="duotone" />} title={t("moneyHome.noReceivables")} /> : <ul className="-mx-2">
      {rows.map((item) => <RowLink key={item.invoice.id} href={`/invoices?invoice=${item.invoice.id}#inv-detail`} icon={<ReceiptText weight="duotone" />} title={`${item.invoice.number} · ${item.invoice.client}`} meta={item.status === "overdue" ? t("moneyHome.overdueBy", { days: item.daysOverdue ?? 0 }) : formatDayMonth(locale, item.invoice.due)} value={fmt(Math.round(item.invoice.amount * 100), item.currency)} danger={item.status === "overdue"} />)}
    </ul>}
  </Card>;
}

function UnbilledCard({ snapshot, fmt }: { snapshot: MoneyHomeSnapshot; fmt: (minor: number, currency: string) => string }) {
  const t = useT();
  const locale = useLocale();
  return <Card className="xl:col-span-4" data-testid="money-unbilled">
    <CardHeader icon={<Timer weight="duotone" />} title={t("moneyHome.unbilled")} action={<ShellLink href="/time" className="text-xs font-semibold text-accent-text">{t("moneyHome.open")}</ShellLink>} />
    {snapshot.unbilled.length === 0 ? <EmptyState icon={<Timer weight="duotone" />} title={t("moneyHome.noUnbilled")} /> : <ul className="-mx-2">
      {snapshot.unbilled.map((row) => <RowLink key={row.currency ?? "unpriced"} href="/time" icon={<Hourglass weight="duotone" />} title={row.currency ?? t("moneyHome.unpriced")} meta={`${hours(locale, row.minutes)} h · ${t("moneyHome.entries", { count: row.entries })}${row.staleEntries ? ` · ${t("moneyHome.stale", { count: row.staleEntries })}` : ""}`} value={row.pricedAmountMinor && row.currency ? fmt(row.pricedAmountMinor, row.currency) : undefined} danger={row.staleEntries > 0} />)}
    </ul>}
  </Card>;
}

function ChargesCard({ snapshot, fmt }: { snapshot: MoneyHomeSnapshot; fmt: (minor: number, currency: string) => string }) {
  const t = useT();
  const locale = useLocale();
  return <Card className="xl:col-span-6" data-testid="money-charges">
    <CardHeader icon={<Repeat weight="duotone" />} title={t("moneyHome.upcomingCharges")} action={<ShellLink href="/subscriptions" className="text-xs font-semibold text-accent-text">{t("moneyHome.open")}</ShellLink>} />
    {snapshot.upcomingCharges.length === 0 ? <EmptyState icon={<Repeat weight="duotone" />} title={t("moneyHome.noCharges")} /> : <ul className="-mx-2">
      {snapshot.upcomingCharges.slice(0, 6).map((charge) => <RowLink key={`${charge.subscription.id}:${charge.date}`} href="/subscriptions" icon={<Repeat weight="duotone" />} title={charge.subscription.name} meta={formatDayMonth(locale, charge.date)} value={fmt(charge.amountMinor, charge.subscription.currency)} />)}
    </ul>}
  </Card>;
}

function DeadlinesCard({ snapshot, fmt }: { snapshot: MoneyHomeSnapshot; fmt: (minor: number, currency: string) => string }) {
  const t = useT();
  const locale = useLocale();
  const rows = [
    ...snapshot.taxes.map((item) => ({ id: `tax:${item.filingId}`, date: item.date, href: "/taxes", icon: <Bank weight="duotone" />, title: t(item.labelKey), meta: formatDayMonth(locale, item.date), danger: item.overdue, amount: undefined as ReactNode })),
    ...snapshot.documents.map((item) => ({ id: `doc:${item.document.id}`, date: item.date, href: `/documents?id=${item.document.id}`, icon: item.document.kind === "contract" ? <FileSignature weight="duotone" /> : <CalendarClock weight="duotone" />, title: item.document.title, meta: item.expired ? t("moneyHome.expired") : formatDayMonth(locale, item.date), danger: item.expired, amount: item.amountMinor !== undefined && item.currency ? fmt(item.amountMinor, item.currency) : undefined })),
  ].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 7);
  return <Card className="xl:col-span-6" data-testid="money-deadlines">
    <CardHeader icon={<CalendarClock weight="duotone" />} title={t("moneyHome.deadlines")} />
    {rows.length === 0 ? <EmptyState icon={<CalendarClock weight="duotone" />} title={t("moneyHome.noDeadlines")} /> : <ul className="-mx-2">
      {rows.map((row) => <RowLink key={row.id} href={row.href} icon={row.icon} title={row.title} meta={row.meta} value={row.amount} danger={row.danger} />)}
    </ul>}
  </Card>;
}

function MoneyHero({ snapshot, fmt }: { snapshot: MoneyHomeSnapshot; fmt: (minor: number, currency: string) => string }) {
  const t = useT();
  const locale = useLocale();
  const invoiceValue = snapshot.invoices.map((row) => fmt(row.amountMinor, row.currency)).join(" · ") || "—";
  const unbilledMinutes = snapshot.unbilled.reduce((sum, row) => sum + row.minutes, 0);
  const unbilledValue = snapshot.unbilled.filter((row) => row.pricedAmountMinor && row.currency).map((row) => fmt(row.pricedAmountMinor, row.currency!)).join(" · ");
  const firstPlan = snapshot.cashflow[0];
  return <div className="compact-overview grid grid-cols-2 gap-3 xl:grid-cols-4" data-testid="money-hero">
    <Card className="p-3 sm:p-4"><Stat icon={<Wallet weight="duotone" />} label={t("moneyHome.monthNet")} value={fmt(snapshot.monthly.netMinor, snapshot.monthly.currency)} sub={formatMonth(locale, snapshot.month)} /></Card>
    <Card className="p-3 sm:p-4"><Stat icon={<ReceiptText weight="duotone" />} label={t("moneyHome.unpaidInvoices")} value={invoiceValue} sub={t("moneyHome.invoiceCount", { count: snapshot.invoices.reduce((sum, row) => sum + row.count, 0) })} wrapSub wrapLabel /></Card>
    <Card className="p-3 sm:p-4"><Stat icon={<Timer weight="duotone" />} label={t("moneyHome.unbilled")} value={`${hours(locale, unbilledMinutes)} h`} sub={unbilledValue || t("moneyHome.unpriced")} wrapSub wrapLabel /></Card>
    <Card className="p-3 sm:p-4"><Stat icon={<ChartLineUp weight="duotone" />} label={t("moneyHome.runway")} value={firstPlan?.runwayMonths === undefined ? <span className="text-sm font-medium text-fg-muted">{t("moneyHome.noCashflowShort")}</span> : t("moneyHome.months", { n: monthCount(locale, firstPlan.runwayMonths) })} sub={firstPlan ? firstPlan.currency : undefined} /></Card>
  </div>;
}

export function MoneyHomeView() {
  const budget = useStore((s) => s.budget);
  const invoices = useStore((s) => s.invoices);
  const jobs = useStore((s) => s.jobs);
  const offers = useStore((s) => s.offers);
  const cashflow = useStore((s) => s.cashflow);
  const assets = useStore((s) => s.assets);
  const contracts = useStore((s) => s.contracts);
  const timeEntries = useStore((s) => s.timeEntries);
  const documents = useStore((s) => s.documents);
  const taxYears = useStore((s) => s.taxYears);
  const locale = useLocale();
  const t = useT();
  const today = useToday();
  const snapshot = useMemo(() => moneyHomeSnapshot({ budget, invoices, jobs, offers, cashflow, assets, contracts, timeEntries, documents, taxYears }, today), [budget, invoices, jobs, offers, cashflow, assets, contracts, timeEntries, documents, taxYears, today]);
  const fmt = (minor: number, currency: string) => money(locale, minor, currency);
  return <Page title={t("moneyHome.title")} subtitle={t("moneyHome.subtitle")} wide>
    <Stagger className="grid grid-cols-1 gap-4 pb-6 sm:gap-5 xl:grid-cols-12 xl:items-start">
      <div className="xl:col-span-12"><MoneyHero snapshot={snapshot} fmt={fmt} /></div>
      <AttentionCard snapshot={snapshot} fmt={fmt} />
      <CashflowCard snapshot={snapshot} fmt={fmt} />
      <MonthCard snapshot={snapshot} fmt={fmt} />
      <ReceivablesCard snapshot={snapshot} fmt={fmt} />
      <UnbilledCard snapshot={snapshot} fmt={fmt} />
      <ChargesCard snapshot={snapshot} fmt={fmt} />
      <DeadlinesCard snapshot={snapshot} fmt={fmt} />
    </Stagger>
  </Page>;
}
