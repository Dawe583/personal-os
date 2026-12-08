"use client";

import { motion } from "motion/react";
import { useSearchParams } from "next/navigation";
import { useMemo, useState, type ReactNode } from "react";
import { Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArrowLeft, CalendarClock, Hourglass, ChatCircle, Envelope, FileSignature, Handshake, MagnifyingGlass, Notebook, Phone, ReceiptText, Stack, Timer, Tray, User, Warning, Wallet, type Icon } from "@/components/icons";
import { Page } from "@/components/shell/Page";
import { ShellLink as Link } from "@/components/shell/ShellLink";
import { AXIS_TICK, ChartTooltip } from "@/components/ui/charts";
import { Badge, Card, CardHeader, EmptyState, Input, Stagger, Stat } from "@/components/ui/primitives";
import { useJobFormat } from "@/features/jobs/ui";
import { clientDirectory, clientHref, clientHub, clientKey, clientMonths, clientTimeline, clientTotals, mainCurrency, type ClientData, type ClientEvent, type ClientEventKind, type MoneyByCurrency } from "@/lib/clients";
import { addDays } from "@/lib/dates";
import { formatMonthShort, formatNumber, formatShortDay } from "@/lib/format";
import { useToday } from "@/lib/hooks";
import { useLocale, useT } from "@/lib/i18n";
import { avatarHue, initials } from "@/lib/people";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { effectiveRate, rateReviews } from "@/lib/wellbeing";

const KIND: Record<ClientEventKind, { icon: Icon; color: string }> = {
  invoice: { icon: ReceiptText, color: "var(--accent)" },
  payment: { icon: Wallet, color: "var(--success)" },
  job: { icon: Stack, color: "#f59e0b" },
  offer: { icon: Tray, color: "#eab308" },
  contract: { icon: FileSignature, color: "#6366f1" },
  meeting: { icon: CalendarClock, color: "#0ea5e9" },
  time: { icon: Timer, color: "#8b5cf6" },
  touch: { icon: ChatCircle, color: "#f43f5e" },
  note: { icon: Notebook, color: "#d97706" },
};

function useClientData(): ClientData {
  const people = useStore((s) => s.people);
  const jobs = useStore((s) => s.jobs);
  const offers = useStore((s) => s.offers);
  const invoices = useStore((s) => s.invoices);
  const contracts = useStore((s) => s.contracts);
  const timeEntries = useStore((s) => s.timeEntries);
  const timesheets = useStore((s) => s.timesheets);
  const meetings = useStore((s) => s.meetings);
  const notes = useStore((s) => s.notes);
  return useMemo(() => ({ people, jobs, offers, invoices, contracts, timeEntries, timesheets, meetings, notes }), [people, jobs, offers, invoices, contracts, timeEntries, timesheets, meetings, notes]);
}

/** Totals per currency, whole amounts without decimals; `zero` names the currency for an empty total. */
function useMoney() {
  const locale = useLocale();
  const one = (minor: number, currency: string) => formatNumber(locale, minor / 100, { style: "currency", currency, minimumFractionDigits: minor % 100 ? 2 : 0, maximumFractionDigits: 2 });
  return (m: MoneyByCurrency, zero?: string) => {
    const parts = Object.entries(m).filter(([, v]) => v !== 0);
    return parts.length ? parts.map(([c, v]) => one(v, c)).join(" · ") : zero ? one(0, zero) : "—";
  };
}

function Avatar({ name, size }: { name: string; size: number }) {
  const hue = avatarHue(name);
  return (
    <span aria-hidden className="grid shrink-0 place-items-center rounded-full font-semibold text-white shadow-sm" style={{ width: size, height: size, fontSize: size * 0.34, background: `linear-gradient(140deg, hsl(${hue} 72% 60%), hsl(${(hue + 50) % 360} 62% 40%))` }}>
      {initials(name)}
    </span>
  );
}

function combinedMoney(items: MoneyByCurrency[]): MoneyByCurrency {
  const total: MoneyByCurrency = {};
  for (const item of items) for (const [currency, minor] of Object.entries(item)) total[currency] = (total[currency] ?? 0) + minor;
  return total;
}

function ClientsOverview({ clients, today }: { clients: ReturnType<typeof clientDirectory>; today: string }) {
  const t = useT();
  const sum = useMoney();
  const outstanding = combinedMoney(clients.map((client) => client.outstanding));
  const overdueCount = clients.reduce((count, client) => count + client.overdueCount, 0);
  const recent = clients.filter((client) => client.last && client.last >= addDays(today, -30)).length;
  const metrics = [
    { icon: <Handshake weight="duotone" />, label: t("clients.overview.clients"), value: clients.length, sub: t("clients.overview.clientsSub") },
    { icon: <Wallet weight="duotone" />, label: t("clients.outstanding"), value: sum(outstanding), sub: overdueCount ? t("clients.overdueCount", { count: overdueCount }) : t("clients.overview.outstandingSub") },
    { icon: <CalendarClock weight="duotone" />, label: t("clients.overview.recent"), value: recent, sub: t("clients.overview.recentSub") },
  ];
  return (
    <div className="compact-overview mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3" data-testid="clients-overview">
      {metrics.map((metric, index) => (
        <Card key={metric.label} className={cn("p-3 sm:p-4", index === 2 && "max-sm:col-span-2")}>
          <Stat icon={metric.icon} label={metric.label} value={metric.value} sub={metric.sub} wrapSub />
        </Card>
      ))}
    </div>
  );
}

export function ClientsView() {
  const name = useSearchParams().get("c")?.trim();
  return name ? <ClientPage key={clientKey(name)} name={name} /> : <Directory />;
}

function Directory() {
  const t = useT();
  const locale = useLocale();
  const today = useToday();
  const data = useClientData();
  const sum = useMoney();
  const [query, setQuery] = useState("");
  const all = useMemo(() => clientDirectory(data, today), [data, today]);
  const shown = all.filter((c) => clientKey(c.name).includes(clientKey(query)));
  return (
    <Page title={t("nav.clients")} subtitle={t("clients.subtitle")} wide>
      {all.length === 0 ? (
        <Card><EmptyState icon={<Handshake />} title={t("clients.nothing")} hint={t("clients.empty")} /></Card>
      ) : (
        <>
          <ClientsOverview clients={all} today={today} />
          <label className="relative mb-5 block max-w-md">
            <MagnifyingGlass aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-subtle" />
            <Input aria-label={t("clients.search")} placeholder={t("clients.search")} value={query} onChange={(e) => setQuery(e.target.value)} className="w-full pl-9" />
          </label>
          {shown.length === 0 && <p className="text-sm text-fg-muted">{t("clients.noMatch", { query })}</p>}
          <Stagger className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="clients-directory">
            {shown.map((c) => (
              <Card key={c.key} interactive className="p-0">
                <Link href={clientHref(c.name)} className="flex items-center gap-3 p-4" data-testid="client-card">
                  <Avatar name={c.name} size={44} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{c.name}</span>
                    <span className="block line-clamp-2 text-xs leading-snug text-fg-muted">{c.last ? t("clients.last", { date: formatShortDay(locale, c.last) }) : t("clients.never")} · {t("clients.records", { count: c.records })}</span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    <span className="tabular text-sm font-medium">{sum(c.outstanding)}</span>
                    {c.overdueCount > 0 && <Badge color="var(--danger)" className="text-danger"><Warning />{t("clients.overdueCount", { count: c.overdueCount })}</Badge>}
                  </span>
                </Link>
              </Card>
            ))}
          </Stagger>
        </>
      )}
    </Page>
  );
}

function ClientPage({ name }: { name: string }) {
  const t = useT();
  const locale = useLocale();
  const today = useToday();
  const data = useClientData();
  const sum = useMoney();
  const { money, hours } = useJobFormat();
  const hub = useMemo(() => clientHub(data, name), [data, name]);
  const [kind, setKind] = useState<ClientEventKind | "all">("all");
  const back = <Link href="/clients" className="mb-4 inline-flex items-center gap-1.5 text-sm text-fg-muted hover:text-fg"><ArrowLeft className="size-4" />{t("clients.back")}</Link>;
  const view = useMemo(() => {
    if (!hub) return undefined;
    const currency = mainCurrency(hub);
    return { totals: clientTotals(hub, today), events: clientTimeline(hub), currency, months: clientMonths(hub, today, 12, currency), rate: effectiveRate(hub, currency), review: rateReviews(hub.jobs, hub.timeEntries, today).sort((a, b) => Number(b.currency === currency) - Number(a.currency === currency))[0] };
  }, [hub, today]);
  if (!hub || !view) return <Page title={name}>{back}<Card><EmptyState icon={<Handshake />} title={t("clients.notFound")} hint={t("clients.empty")} /></Card></Page>;
  const { totals, events, months, currency, rate, review } = view;
  const upcoming = events.filter((e) => e.on > today).reverse();
  const past = events.filter((e) => e.on <= today && (kind === "all" || e.kind === kind || (kind === "invoice" && e.kind === "payment")));
  const counts: { kind: ClientEventKind; label: string; count: number; href: string }[] = [
    { kind: "job", label: t("nav.jobs"), count: hub.jobs.length, href: "/jobs" },
    { kind: "offer", label: t("nav.offers"), count: hub.offers.length, href: "/offers" },
    { kind: "contract", label: t("nav.contracts"), count: hub.contracts.length, href: "/contracts" },
    { kind: "invoice", label: t("nav.invoices"), count: hub.invoices.length, href: "/invoices" },
    { kind: "time", label: t("nav.time"), count: hub.timeEntries.length, href: "/time" },
    { kind: "meeting", label: t("nav.meet"), count: hub.meetings.length, href: "/meet" },
    { kind: "note", label: t("nav.notes"), count: hub.notes.length, href: "/notes" },
    ...(hub.contact ? [{ kind: "touch" as const, label: t("nav.people"), count: hub.contact.touches.length, href: `/people?id=${encodeURIComponent(hub.contact.id)}` }] : []),
  ];
  const chartData = months.map((m) => ({ label: formatMonthShort(locale, m.month), invoiced: m.invoiced / 100, hours: Math.round(m.minutes / 6) / 10 }));
  const hasChart = months.some((m) => m.invoiced || m.minutes);
  const hue = avatarHue(hub.name);
  return (
    <Page title={hub.name} subtitle={hub.contact ? t("clients.person") : t("clients.client")} wide>
      {back}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-6">
          <Card strong className="relative overflow-hidden p-0" data-testid="client-hero">
            <div aria-hidden className="absolute inset-0 opacity-90" style={{ background: `radial-gradient(120% 140% at 0% 0%, hsl(${hue} 80% 60% / .28), transparent 60%), radial-gradient(90% 120% at 100% 100%, color-mix(in oklab, var(--accent) 22%, transparent), transparent 70%)` }} />
            <div className="relative flex flex-wrap items-center gap-4 p-5">
              <Avatar name={hub.name} size={64} />
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-2xl font-semibold tracking-tight">{hub.name}</h2>
                <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-fg-muted">
                  {hub.contact?.email && <a href={`mailto:${hub.contact.email}`} className="inline-flex items-center gap-1 hover:text-fg"><Envelope className="size-4" />{hub.contact.email}</a>}
                  {hub.contact?.phone && <a href={`tel:${hub.contact.phone}`} className="inline-flex items-center gap-1 hover:text-fg"><Phone className="size-4" />{hub.contact.phone}</a>}
                  {hub.contact && <Link href={`/people?id=${encodeURIComponent(hub.contact.id)}`} className="inline-flex items-center gap-1 text-accent-text hover:underline"><User className="size-4" />{t("nav.people")}</Link>}
                </div>
              </div>
            </div>
            <div className="relative grid grid-cols-2 gap-x-6 gap-y-4 border-t border-hairline p-5 sm:grid-cols-4">
              <Stat label={t("clients.outstanding")} value={sum(totals.outstanding, currency)} sub={Object.keys(totals.paid).length ? t("clients.paid", { amount: sum(totals.paid) }) : undefined} />
              <Stat label={t("clients.overdue")} value={<span className={cn(totals.overdueCount > 0 && "text-danger")}>{sum(totals.overdue, currency)}</span>} sub={totals.overdueCount ? t("clients.overdueCount", { count: totals.overdueCount }) : undefined} />
              <Stat label={t("clients.activeWork")} value={sum(totals.activeWork, currency)} sub={t("clients.count", { count: totals.activeJobs })} />
              <Stat label={t("clients.tracked")} value={hours(totals.minutes)} sub={totals.unbilledMinutes ? t("clients.unbilled", { hours: hours(totals.unbilledMinutes) }) : undefined} />
            </div>
          </Card>

          {hasChart && (
            <Card>
              <CardHeader title={t("clients.chart")} icon={<ReceiptText />} />
              {/* The absolute box gives the chart a definite size to measure, so it never pushes the grid wider. */}
              <div className="relative h-48 min-w-0 overflow-hidden" data-testid="client-chart">
                <div className="absolute inset-0">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={chartData} margin={{ top: 8, right: 0, bottom: 0, left: 0 }}>
                    <CartesianGrid vertical={false} stroke="var(--hairline)" />
                    <XAxis dataKey="label" axisLine={false} tickLine={false} tick={AXIS_TICK} interval="preserveStartEnd" minTickGap={16} />
                    <YAxis yAxisId="m" hide />
                    <YAxis yAxisId="h" hide orientation="right" />
                    <Tooltip cursor={{ fill: "var(--fill)" }} animationDuration={160} content={<ChartTooltip formatValue={(v, key) => key === "hours" ? hours(v * 60) : money(Math.round(v * 100), currency ?? "CZK")} />} />
                    {currency && <Bar yAxisId="m" dataKey="invoiced" name={t("clients.invoiced")} fill="var(--accent)" radius={[6, 6, 2, 2]} maxBarSize={28} />}
                    <Line yAxisId="h" dataKey="hours" name={t("clients.hours")} type="monotone" stroke="#8b5cf6" strokeWidth={2} dot={{ r: 2.5, fill: "#8b5cf6", strokeWidth: 0 }} activeDot={{ r: 4 }} />
                  </ComposedChart>
                </ResponsiveContainer>
                </div>
              </div>
            </Card>
          )}

          <Card data-testid="client-timeline">
            <CardHeader title={t("clients.timeline")} icon={<CalendarClock />} />
            <div role="group" aria-label={t("clients.filter")} className="-mx-1 mb-4 flex gap-1.5 overflow-x-auto px-1 pb-1">
              {(["all", ...counts.filter((c) => c.count).map((c) => c.kind)] as const).map((k) => (
                <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={cn("h-8 shrink-0 rounded-full px-3 text-xs font-medium transition-colors", kind === k ? "bg-accent text-white" : "bg-fill text-fg-muted hover:text-fg")}>
                  {k === "all" ? t("clients.all") : counts.find((c) => c.kind === k)!.label}
                </button>
              ))}
            </div>
            {past.length === 0 ? <p className="py-6 text-center text-sm text-fg-muted">{t("clients.nothing")}</p> : (
              <ol key={kind} className="relative space-y-1 before:absolute before:bottom-2 before:left-[15px] before:top-2 before:w-px before:bg-hairline">
                {past.slice(0, 60).map((e) => <EventRow key={e.id} event={e} />)}
              </ol>
            )}
          </Card>
        </div>

        <div className="min-w-0 space-y-4">
          {(rate || review) && (
            <Card data-testid="client-rate">
              <CardHeader title={t("clients.effectiveRate")} icon={<Hourglass />} />
              {rate && <>
              <p className="tabular text-3xl font-semibold tracking-tight">{money(rate.rateMinor, rate.currency)}<span className="ml-1 text-base font-medium text-fg-subtle">/h</span></p>
              <p className="mt-1 text-xs text-fg-subtle">{t("clients.effectiveSub", { hours: hours(rate.minutes) })}</p>
              {rate.listMinor !== undefined && (
                <div className="mt-4">
                  <div className="relative h-1.5 overflow-hidden rounded-full bg-fill" aria-hidden>
                    <motion.div className={cn("h-full rounded-full", rate.rateMinor >= rate.listMinor ? "bg-success" : rate.rateMinor >= rate.listMinor * 0.8 ? "bg-accent" : "bg-warning")} initial={{ width: 0 }} animate={{ width: `${Math.min(1, rate.rateMinor / rate.listMinor) * 100}%` }} transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }} />
                  </div>
                  <p className="mt-2 text-sm text-fg-muted">{t("clients.effectiveList", { pct: `${formatNumber(locale, Math.round((rate.rateMinor / rate.listMinor) * 100))} %`, rate: money(rate.listMinor, rate.currency) })}</p>
                </div>
              )}
              </>}
              {review && <p className="mt-3 rounded-lg bg-accent-soft px-3 py-2 text-sm text-accent-text" data-testid="client-rate-review">{t("clients.rateReview", { day: formatShortDay(locale, review.since) })}</p>}
            </Card>
          )}
          {upcoming.length > 0 && (
            <Card data-testid="client-upcoming">
              <CardHeader title={t("clients.upcoming")} icon={<CalendarClock />} />
              <ol className="space-y-1">{upcoming.slice(0, 6).map((e) => <EventRow key={e.id} event={e} />)}</ol>
            </Card>
          )}
          <Card data-testid="client-modules">
            <CardHeader title={t("clients.modules")} icon={<Handshake />} />
            <div className="grid grid-cols-2 gap-2">
              {counts.map((c) => {
                const { icon: I, color } = KIND[c.kind];
                return (
                  <button key={c.kind} type="button" disabled={!c.count} aria-pressed={kind === c.kind} onClick={() => setKind(kind === c.kind ? "all" : c.kind)} className={cn("flex items-center gap-2 rounded-xl border border-hairline p-3 text-left transition-colors enabled:hover:bg-fill disabled:opacity-50", kind === c.kind && "border-accent bg-fill")}>
                    <span className="grid size-8 place-items-center rounded-lg" style={{ background: `color-mix(in oklab, ${color} 16%, transparent)`, color }}><I className="size-4" /></span>
                    <span className="min-w-0"><span className="tabular block text-lg font-semibold leading-none">{c.count}</span><span className="block truncate text-xs text-fg-muted">{c.label}</span></span>
                  </button>
                );
              })}
            </div>
            {Object.keys(totals.pipeline).length > 0 && <p className="mt-3 text-sm text-fg-muted">{t("clients.pipeline")}: <span className="tabular font-medium text-fg">{sum(totals.pipeline)}</span></p>}
          </Card>
        </div>
      </div>
    </Page>
  );
}

function EventRow({ event }: { event: ClientEvent }) {
  const t = useT();
  const locale = useLocale();
  const sum = useMoney();
  const { hours } = useJobFormat();
  const { icon: I, color } = KIND[event.kind];
  const detail: ReactNode = event.amount ? sum({ [event.amount.currency]: event.amount.minor }, event.amount.currency) : event.minutes ? hours(event.minutes) : null;
  return (
    <motion.li initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18 }}>
      <Link href={event.href} className="relative flex items-center gap-3 rounded-xl px-1 py-2 hover:bg-fill" data-testid="client-event">
        <span className="relative z-10 grid size-8 shrink-0 place-items-center rounded-full ring-4 ring-(--bg)" style={{ background: `color-mix(in oklab, ${color} 18%, var(--bg))`, color }}><I className="size-4" /></span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{event.title || t(`clients.kind.${event.kind}`)}</span>
          <span className="block truncate text-xs text-fg-muted">{t(`clients.kind.${event.kind}`)} · {formatShortDay(locale, event.on)}</span>
        </span>
        {detail && <span className={cn("tabular shrink-0 text-sm", event.kind === "payment" ? "text-success" : "text-fg-muted")}>{event.kind === "payment" ? "+" : ""}{detail}</span>}
      </Link>
    </motion.li>
  );
}
