"use client";

import { useMemo, useState, type ReactNode } from "react";
import { ArrowRight, CheckSquareOffset, FileSignature, Handshake, Hourglass, Kanban, Notebook, ReceiptText, Stack, Timer, Tray, WarningCircle } from "@/components/icons";
import { Page } from "@/components/shell/Page";
import { ShellLink } from "@/components/shell/ShellLink";
import { Badge, Card, CardHeader, EmptyState, ProgressBar, Stat, Stagger } from "@/components/ui/primitives";
import { formatNumber, formatShortDay } from "@/lib/format";
import { useToday } from "@/lib/hooks";
import { useLocale, useT, type TFunction } from "@/lib/i18n";
import { missionControl, type MissionAttention, type MissionSnapshot } from "@/lib/mission-control";
import { useStore } from "@/lib/store";
import type { Locale } from "@/lib/types";
import { cn } from "@/lib/utils";

const money = (locale: Locale, minor: number, currency: string) => formatNumber(locale, minor / 100, { style: "currency", currency, maximumFractionDigits: minor % 100 ? 2 : 0 });
const hours = (locale: Locale, minutes: number) => formatNumber(locale, minutes / 60, { maximumFractionDigits: 1 });
const count = (locale: Locale, value: number) => formatNumber(locale, value, { maximumFractionDigits: 0 });

function attentionText(item: MissionAttention, t: TFunction, locale: Locale, today: string) {
  const date = item.date ? formatShortDay(locale, item.date) : "";
  switch (item.kind) {
    case "overdueTask": return t("missions.attention.overdueTask", { title: item.title, date });
    case "taskDue": return t("missions.attention.taskDue", { title: item.title, date });
    case "jobDue": return t("missions.attention.jobDue", { title: item.title, date });
    case "jobRisk": return t("missions.attention.jobRisk", { title: item.title });
    case "pendingChange": return t("missions.attention.pendingChange", { title: item.title });
    case "offerExpiry": return t("missions.attention.offerExpiry", { title: item.title, date });
    case "invoiceOverdue": return t("missions.attention.invoiceOverdue", { title: item.title, date });
    case "invoiceDue": return t("missions.attention.invoiceDue", { title: item.title, date });
    case "staleUnbilled": return t("missions.attention.staleUnbilled", { hours: hours(locale, item.value ?? 0) });
    case "contractObligation": return item.date && item.date < today ? t("missions.attention.contractObligationOverdue", { title: item.title, date }) : t("missions.attention.contractObligation", { title: item.title, date });
    case "uncontractedJob": return t("missions.attention.uncontractedJob", { title: item.title });
  }
}

function contractStatus(status: string, t: TFunction) {
  if (status === "draft") return t("ctr.status.draft");
  if (status === "sent") return t("ctr.status.sent");
  if (status === "signed") return t("ctr.status.signed");
  if (status === "active") return t("ctr.status.active");
  if (status === "ended") return t("ctr.status.ended");
  return t("ctr.status.terminated");
}

function Hero({ missions }: { missions: MissionSnapshot[] }) {
  const t = useT();
  const locale = useLocale();
  const high = missions.reduce((sum, mission) => sum + mission.attention.filter((item) => item.severity === "high").length, 0);
  const openTasks = missions.reduce((sum, mission) => sum + mission.metrics.taskOpen, 0);
  const unbilled = missions.reduce((sum, mission) => sum + mission.metrics.unbilledMinutes, 0);
  const pipelineByCurrency = new Map<string, number>();
  for (const row of missions.flatMap((mission) => mission.money)) pipelineByCurrency.set(row.currency, (pipelineByCurrency.get(row.currency) ?? 0) + row.pipelineMinor);
  const pipeline = [...pipelineByCurrency].filter(([, minor]) => minor > 0);
  return <div className="grid grid-cols-2 gap-3 xl:grid-cols-4" data-testid="missions-hero">
    <Card className="p-3 sm:p-4"><Stat icon={<Kanban weight="duotone" />} label={t("missions.hero.missions")} value={count(locale, missions.length)} sub={t("missions.hero.missionsSub")} wrapSub wrapLabel /></Card>
    <Card className="p-3 sm:p-4"><Stat icon={<WarningCircle weight="duotone" />} label={t("missions.hero.attention")} value={count(locale, high)} sub={t("missions.hero.attentionSub")} wrapSub wrapLabel /></Card>
    <Card className="p-3 sm:p-4"><Stat icon={<CheckSquareOffset weight="duotone" />} label={t("missions.hero.openTasks")} value={count(locale, openTasks)} sub={t("missions.hero.openTasksSub")} wrapSub wrapLabel /></Card>
    <Card className="p-3 sm:p-4"><Stat icon={<Timer weight="duotone" />} label={t("missions.hero.unbilled")} value={`${hours(locale, unbilled)} h`} sub={pipeline.length ? pipeline.map(([currency, minor]) => money(locale, minor, currency)).join(" · ") : t("missions.hero.noPipeline")} wrapSub wrapLabel /></Card>
  </div>;
}

function MissionRow({ mission, selected, onSelect }: { mission: MissionSnapshot; selected: boolean; onSelect: () => void }) {
  const t = useT();
  const locale = useLocale();
  const high = mission.attention.filter((item) => item.severity === "high").length;
  return <li>
    <button type="button" aria-pressed={selected} onClick={onSelect} data-testid={`mission-${mission.key}`} className={cn("group flex w-full min-w-0 items-center gap-3 rounded-2xl border px-3 py-3 text-left transition-[background,border-color,box-shadow] focus-visible:-outline-offset-2", selected ? "border-accent/45 bg-accent-soft/70 shadow-[0_0_0_1px_var(--accent-soft)]" : "border-transparent hover:border-hairline hover:bg-fill")}>
      <span aria-hidden className={cn("icon-tile grid size-10 shrink-0 place-items-center rounded-[13px] [&_svg]:size-5", mission.kind === "client" && "text-rose")} style={mission.color ? { color: mission.color } : undefined}>
        {mission.kind === "client" ? <Handshake weight="duotone" /> : <Kanban weight="duotone" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2"><span className="truncate text-sm font-semibold">{mission.title}</span>{high > 0 && <Badge color="var(--danger)">{high}</Badge>}</span>
        <span className="mt-1 flex items-center gap-2 text-xs text-fg-muted">
          <span className="truncate">{mission.kind === "client" ? t("missions.kind.client") : t("missions.kind.project")}</span>
          <span aria-hidden>·</span>
          <span className="tabular shrink-0">{mission.metrics.progress === undefined ? "—" : formatNumber(locale, mission.metrics.progress, { style: "percent", maximumFractionDigits: 0 })}</span>
        </span>
        {mission.metrics.progress !== undefined ? <span className="progress-track mt-2 block h-1 w-full overflow-hidden rounded-full bg-fill-strong" role="progressbar" aria-label={t("missions.progress", { title: mission.title })} aria-valuenow={Math.round(mission.metrics.progress * 100)} aria-valuemin={0} aria-valuemax={100}>
          <span className="block h-full rounded-full" style={{ width: `${mission.metrics.progress * 100}%`, backgroundColor: high ? "var(--danger)" : "var(--accent)" }} />
        </span> : null}
      </span>
      <ArrowRight aria-hidden className="size-4 shrink-0 text-fg-subtle transition-transform group-hover:translate-x-0.5" />
    </button>
  </li>;
}

function MissionList({ missions, selectedKey, select }: { missions: MissionSnapshot[]; selectedKey?: string; select: (key: string) => void }) {
  const t = useT();
  return <Card className="xl:col-span-4" data-testid="missions-list">
    <CardHeader icon={<Kanban weight="duotone" />} title={t("missions.portfolio")} action={<Badge>{missions.length}</Badge>} />
    {missions.length === 0 ? <EmptyState icon={<Kanban weight="duotone" />} title={t("missions.empty")} hint={t("missions.emptyHint")} /> : <ul className="-mx-2 grid gap-1">
      {missions.map((mission) => <MissionRow key={mission.key} mission={mission} selected={mission.key === selectedKey} onSelect={() => select(mission.key)} />)}
    </ul>}
  </Card>;
}

function Row({ href, icon, title, meta, value, danger }: { href: string; icon: ReactNode; title: ReactNode; meta?: ReactNode; value?: ReactNode; danger?: boolean }) {
  return <li><ShellLink href={href} className="group flex min-h-11 items-center gap-2.5 rounded-xl px-2 py-2 transition-colors hover:bg-fill focus-visible:-outline-offset-2">
    <span aria-hidden className={cn("icon-tile grid size-7 shrink-0 place-items-center rounded-[9px] [&_svg]:size-3.5", danger && "text-danger")}>{icon}</span>
    <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium">{title}</span>{meta && <span className="mt-0.5 block truncate text-xs text-fg-muted">{meta}</span>}</span>
    {value && <span className={cn("tabular shrink-0 text-[13px] font-semibold", danger && "text-danger")}>{value}</span>}
  </ShellLink></li>;
}

function RecordGroup({ title, children }: { title: ReactNode; children: ReactNode }) {
  return <section className="min-w-0 rounded-2xl border border-hairline bg-bg-elevated/60 p-2.5">
    <h3 className="mb-1 px-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-fg-subtle">{title}</h3>
    <ul>{children}</ul>
  </section>;
}

function AttentionList({ mission }: { mission: MissionSnapshot }) {
  const t = useT();
  const locale = useLocale();
  const today = useToday();
  if (!mission.attention.length) return <EmptyState className="py-4" icon={<WarningCircle weight="duotone" />} title={t("missions.clear")} hint={t("missions.clearHint")} />;
  return <ul className="-mx-2 divide-y divide-hairline" data-testid="mission-attention">
    {mission.attention.slice(0, 6).map((item) => <li key={item.id}>
      <ShellLink href={item.href} className="group flex min-h-11 items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-fill focus-visible:-outline-offset-2">
        <span aria-hidden className={cn("size-2 shrink-0 rounded-full", item.severity === "high" ? "bg-danger" : item.severity === "medium" ? "bg-warning" : "bg-accent")} />
        <span className="min-w-0 flex-1 text-sm leading-snug wrap-anywhere">{attentionText(item, t, locale, today)}</span>
        <ArrowRight aria-hidden className="size-4 shrink-0 text-fg-subtle transition-transform group-hover:translate-x-0.5" />
      </ShellLink>
    </li>)}
  </ul>;
}

function MissionDetail({ mission }: { mission: MissionSnapshot }) {
  const t = useT();
  const locale = useLocale();
  const today = useToday();
  const moneyText = (minor: number, currency: string) => money(locale, minor, currency);
  const linkedInvoices = mission.invoices.slice(0, 3);
  const openTasks = mission.tasks.filter((task) => task.status !== "done").slice(0, 3);
  const linkedJobs = [...mission.jobs].sort((a, b) => {
    const weight = (job: typeof a) => (job.status === "active" ? 2 : 0)
      + (mission.timeEntries.some((entry) => entry.jobId === job.id && entry.billable && !entry.lockedBy) ? 1 : 0)
      + (job.changes.some((change) => change.status === "proposed") ? 1 : 0);
    return weight(b) - weight(a);
  }).slice(0, 3);
  const openOffers = mission.offers.filter((offer) => offer.status === "open" || offer.status === "sent").slice(0, 3);
  const moneyRows = mission.money.filter((row) => row.pipelineMinor || row.outstandingMinor || row.unbilledMinor);
  return <Card className="xl:col-span-8" data-testid="mission-detail">
    <CardHeader
      icon={mission.kind === "client" ? <Handshake weight="duotone" /> : <Kanban weight="duotone" />}
      title={mission.title}
      action={<Badge color={mission.color}>{mission.kind === "client" ? t("missions.kind.client") : t("missions.kind.project")}</Badge>}
    />
    {mission.subtitle && <p className="-mt-2 mb-4 text-sm leading-relaxed text-fg-muted">{mission.subtitle}</p>}
    <div className="grid gap-4 sm:grid-cols-4">
      <Stat label={t("missions.detail.progress")} value={mission.metrics.progress === undefined ? "—" : formatNumber(locale, mission.metrics.progress, { style: "percent", maximumFractionDigits: 0 })} sub={mission.metrics.taskTotal ? t("missions.detail.progressSubTasks") : t("missions.detail.progressSubTime", { worked: `${hours(locale, mission.metrics.actualJobMinutes)} h`, planned: `${hours(locale, mission.metrics.plannedJobMinutes)} h` })} wrapSub wrapLabel />
      <Stat label={t("missions.detail.openTasks")} value={count(locale, mission.metrics.taskOpen)} sub={t("missions.detail.totalTasks", { count: mission.metrics.taskTotal })} wrapSub wrapLabel />
      <Stat label={t("missions.detail.tracked")} value={`${hours(locale, mission.metrics.trackedMinutes)} h`} sub={t("missions.detail.unbilledHours", { hours: hours(locale, mission.metrics.unbilledMinutes) })} wrapSub wrapLabel />
      <Stat label={t("missions.detail.records")} value={count(locale, mission.tasks.length + mission.jobs.length + mission.offers.length + mission.invoices.length + mission.notes.length + mission.contracts.length + mission.timeEntries.length)} sub={t("missions.detail.recordsSub")} wrapSub wrapLabel />
    </div>
    {mission.metrics.progress !== undefined && <ProgressBar className="mt-4" value={mission.metrics.progress} label={t("missions.progress", { title: mission.title })} />}
    {mission.nextTask && <div className="mt-4 rounded-2xl border border-accent/25 bg-accent-soft/45 p-3" data-testid="mission-next">
      <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-accent-text">{t("missions.nextStep")}</p>
      <ShellLink href="/tasks" className="mt-1 block truncate text-sm font-semibold hover:underline">{mission.nextTask.title}</ShellLink>
      {mission.nextTask.due && <p className="mt-0.5 text-xs text-fg-muted">{formatShortDay(locale, mission.nextTask.due)}</p>}
    </div>}
    <div className="mt-5">
      <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold"><WarningCircle weight="duotone" className="size-4 text-warning" />{t("missions.needsAttention")}</h3>
      <AttentionList mission={mission} />
    </div>
    {moneyRows.length > 0 && <div className="mt-5 grid gap-2 sm:grid-cols-3" data-testid="mission-money">
      {moneyRows.map((row) => <div key={row.currency} className="rounded-2xl border border-hairline bg-fill/60 p-3">
        <p className="flex items-center justify-between text-xs font-medium text-fg-muted"><span>{t("missions.money.pipeline")}</span><Badge>{row.currency}</Badge></p>
        <p className="tabular mt-1 text-lg font-semibold">{row.pipelineMinor ? moneyText(row.pipelineMinor, row.currency) : "—"}</p>
        <p className="mt-2 text-xs text-fg-muted">{t("missions.money.outstanding")}: <span className="tabular font-medium text-fg">{row.outstandingMinor ? moneyText(row.outstandingMinor, row.currency) : "—"}</span></p>
        <p className="mt-1 text-xs text-fg-muted">{t("missions.money.unbilled")}: <span className="tabular font-medium text-fg">{row.unbilledMinor ? moneyText(row.unbilledMinor, row.currency) : "—"}</span></p>
      </div>)}
    </div>}
    <div className="mt-5 grid gap-3 lg:grid-cols-2" data-testid="mission-records">
      {openTasks.length > 0 && <RecordGroup title={t("missions.records.tasks")}>{openTasks.map((task) => <Row key={task.id} href={`/tasks?task=${encodeURIComponent(task.id)}`} icon={<CheckSquareOffset weight="duotone" />} title={task.title} meta={task.due ? formatShortDay(locale, task.due) : t("missions.noDate")} danger={!!task.due && task.due < today} />)}</RecordGroup>}
      {mission.notes.length > 0 && <RecordGroup title={t("missions.records.notes")}>{mission.notes.slice(0, 3).map((note) => <Row key={note.id} href={`/notes#note=${encodeURIComponent(note.id)}`} icon={<Notebook weight="duotone" />} title={note.title} meta={formatShortDay(locale, note.updatedAt.slice(0, 10))} />)}</RecordGroup>}
      {linkedJobs.length > 0 && <RecordGroup title={t("missions.records.jobs")}>{linkedJobs.map((job) => <Row key={job.id} href={`/jobs?job=${encodeURIComponent(job.id)}`} icon={<Stack weight="duotone" />} title={job.title} meta={job.client} />)}</RecordGroup>}
      {openOffers.length > 0 && <RecordGroup title={t("missions.records.offers")}>{openOffers.map((offer) => <Row key={offer.id} href={`/offers?offer=${encodeURIComponent(offer.id)}`} icon={<Tray weight="duotone" />} title={offer.title} meta={offer.validUntil ? formatShortDay(locale, offer.validUntil) : offer.client} />)}</RecordGroup>}
      {linkedInvoices.length > 0 ? <RecordGroup title={t("missions.records.invoices")}>{linkedInvoices.map((invoice) => <Row key={invoice.id} href={`/invoices?invoice=${encodeURIComponent(invoice.id)}#inv-detail`} icon={<ReceiptText weight="duotone" />} title={`${invoice.number} · ${invoice.client}`} meta={formatShortDay(locale, invoice.paidOn ?? invoice.due)} value={moneyText(Math.round(invoice.amount * 100), invoice.currency)} danger={!invoice.paidOn && invoice.due < today} />)}</RecordGroup> : null}
      {mission.contracts.length > 0 && <RecordGroup title={t("missions.records.contracts")}>{mission.contracts.slice(0, 3).map((contract) => <Row key={contract.id} href={`/contracts?contract=${encodeURIComponent(contract.id)}`} icon={<FileSignature weight="duotone" />} title={contract.title} meta={contractStatus(contract.status, t)} />)}</RecordGroup>}
    </div>
  </Card>;
}

export function MissionControlView() {
  const projects = useStore((s) => s.projects);
  const tasks = useStore((s) => s.tasks);
  const notes = useStore((s) => s.notes);
  const jobs = useStore((s) => s.jobs);
  const offers = useStore((s) => s.offers);
  const invoices = useStore((s) => s.invoices);
  const timeEntries = useStore((s) => s.timeEntries);
  const expenses = useStore((s) => s.expenses);
  const contracts = useStore((s) => s.contracts);
  const people = useStore((s) => s.people);
  const today = useToday();
  const t = useT();
  const [selectedKey, select] = useState<string>();
  const missions = useMemo(() => missionControl({ projects, tasks, notes, jobs, offers, invoices, timeEntries, expenses, contracts, people }, today), [projects, tasks, notes, jobs, offers, invoices, timeEntries, expenses, contracts, people, today]);
  const selected = missions.find((mission) => mission.key === selectedKey) ?? missions[0];
  return <Page title={t("missions.title")} subtitle={t("missions.subtitle")} wide>
    <Stagger className="grid grid-cols-1 gap-4 pb-6 sm:gap-5 xl:grid-cols-12 xl:items-start">
      <div className="xl:col-span-12"><Hero missions={missions} /></div>
      <MissionList missions={missions} selectedKey={selected?.key} select={select} />
      {selected ? <MissionDetail mission={selected} /> : <Card className="xl:col-span-8" data-testid="mission-detail-empty"><EmptyState icon={<Hourglass weight="duotone" />} title={t("missions.empty")} hint={t("missions.emptyHint")} /></Card>}
    </Stagger>
  </Page>;
}
