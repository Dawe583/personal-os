"use client";

import { useMemo, useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, BookOpen, Brain, CheckCircle as CheckCircleIcon, CheckSquareOffset, Flag, Minus, PencilSimple, Plus, Repeat, Target, Trash, TrendDown, Trophy, Wallet, WarningCircle } from "@/components/icons";
import { Page } from "@/components/shell/Page";
import { ShellLink } from "@/components/shell/ShellLink";
import { Badge, Button, Card, CardHeader, CheckCircle, EmptyState, ProgressBar, ProgressRing, Stat, Stagger } from "@/components/ui/primitives";
import { money } from "@/features/budget/BankPanel";
import { latestReliableNetWorth } from "@/features/finance/netWorth";
import { useNetWorth } from "@/features/finance/useNetWorth";
import { GoalDialog } from "./GoalDialog";
import { formatDue, formatNumber } from "@/lib/format";
import { projectGoalCenter, type GoalAttention, type GoalCenter, type GoalCenterItem, type GoalPaceStatus } from "@/lib/goal-center";
import { monthlyNeeded } from "@/lib/goalProgress";
import { useToday } from "@/lib/hooks";
import { plural, useLocale, useT, type TFunction } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import type { Goal, Locale } from "@/lib/types";
import { cn, uid } from "@/lib/utils";

const percent = (locale: Locale, value: number | null) => value === null ? "—" : formatNumber(locale, value, { style: "percent", maximumFractionDigits: 0 });
const number = (locale: Locale, value: number) => formatNumber(locale, value, { maximumFractionDigits: 1 });

function valueText(locale: Locale, goal: Goal, currency: string, value: number) {
  return goal.source ? money(locale, currency, value) : `${number(locale, value)}${goal.unit ? ` ${goal.unit}` : ""}`;
}

function progressText(locale: Locale, goal: Goal, currency: string, current: number) {
  if (goal.source) return `${valueText(locale, goal, currency, current)} / ${valueText(locale, goal, currency, goal.target)}`;
  return `${number(locale, current)} / ${number(locale, goal.target)}${goal.unit ? ` ${goal.unit}` : ""}`;
}

function unitText(locale: Locale, count: number, unit: string) {
  const normalized = unit.trim().toLocaleLowerCase(locale === "cs" ? "cs-CZ" : "en-GB");
  if (locale === "cs") {
    if (["kniha", "knihy", "knih"].includes(normalized)) return plural(locale, count, ["kniha", "knihy", "knih"]);
    if (["hodina", "hodiny", "hodin", "h"].includes(normalized)) return plural(locale, count, ["hodina", "hodiny", "hodin"]);
    if (["den", "dny", "dní"].includes(normalized)) return plural(locale, count, ["den", "dny", "dní"]);
    return unit;
  }
  if (["book", "books"].includes(normalized)) return plural(locale, count, ["book", "books", "books"]);
  if (["hour", "hours", "h"].includes(normalized)) return plural(locale, count, ["hour", "hours", "hours"]);
  if (["day", "days"].includes(normalized)) return plural(locale, count, ["day", "days", "days"]);
  return unit;
}

function paceAmountText(locale: Locale, goal: Goal, currency: string, value: number) {
  if (goal.source) return money(locale, currency, value);
  return `${number(locale, value)}${goal.unit ? ` ${unitText(locale, value, goal.unit)}` : ""}`;
}

function displaysPositive(locale: Locale, value: number) {
  return number(locale, value) !== number(locale, 0);
}

function paceText(status: GoalPaceStatus, t: TFunction) {
  if (status === "complete") return t("goals.pace.complete");
  if (status === "overdue") return t("goals.pace.overdue");
  if (status === "behind") return t("goals.pace.behind");
  if (status === "ahead") return t("goals.pace.ahead");
  if (status === "onTrack") return t("goals.pace.onTrack");
  return t("goals.pace.unscheduled");
}

function attentionText(item: GoalAttention, t: TFunction, locale: Locale, today: string) {
  switch (item.kind) {
    case "overdueGoal": return t("goals.attention.overdueGoal");
    case "behindPace": return t("goals.attention.behindPace");
    case "dueSoon": return t("goals.attention.dueSoon");
    case "missingSource": return t("goals.attention.missingSource");
    case "overdueTask": return t("goals.attention.overdueTask", { title: item.task?.title ?? "", date: item.task?.due ? formatDue(locale, item.task.due, today) : "" });
    case "habitToday": return t("goals.attention.habitToday", { title: item.habit?.name ?? "" });
  }
}

function paceColor(status: GoalPaceStatus) {
  if (status === "complete" || status === "ahead") return "var(--success)";
  if (status === "overdue") return "var(--danger)";
  if (status === "behind") return "var(--warning)";
  return "var(--accent)";
}

function Hero({ center }: { center: GoalCenter }) {
  const t = useT();
  const locale = useLocale();
  return <div className="grid grid-cols-2 gap-3 xl:grid-cols-4" data-testid="goals-hero">
    <Card className="p-3 sm:p-4"><Stat icon={<Trophy weight="duotone" />} label={t("goals.hero.active")} value={number(locale, center.summary.active)} sub={t("goals.hero.activeSub", { count: center.summary.complete })} wrapSub wrapLabel /></Card>
    <Card className="p-3 sm:p-4"><Stat icon={<Target weight="duotone" />} label={t("goals.hero.progress")} value={percent(locale, center.summary.averageProgress)} sub={t("goals.hero.progressSub")} wrapSub wrapLabel /></Card>
    <Card className="p-3 sm:p-4"><Stat icon={<WarningCircle weight="duotone" />} label={t("goals.hero.attention")} value={number(locale, center.summary.attention)} sub={t("goals.hero.attentionSub")} wrapSub wrapLabel /></Card>
    <Card className="p-3 sm:p-4"><Stat icon={<Flag weight="duotone" />} label={t("goals.hero.dueSoon")} value={number(locale, center.summary.dueSoon)} sub={t("goals.hero.dueSoonSub")} wrapSub wrapLabel /></Card>
  </div>;
}

function LiveMetrics({ center }: { center: GoalCenter }) {
  const t = useT();
  const locale = useLocale();
  const weight = center.metrics.weight;
  return <Card className="xl:col-span-12" data-testid="goals-metrics">
    <CardHeader icon={<Brain weight="duotone" />} title={t("goals.metrics.title")} />
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Stat icon={<TrendDown weight="duotone" />} label={t("goals.metrics.weight")} value={weight ? `${number(locale, weight.current)} kg` : "—"} sub={weight?.target !== undefined ? t("goals.metrics.weightTarget", { delta: number(locale, Math.abs(weight.deltaToTarget ?? 0)), direction: (weight.deltaToTarget ?? 0) > 0 ? t("goals.metrics.above") : t("goals.metrics.below") }) : t("goals.metrics.noWeight")} wrapSub />
      <Stat icon={<BookOpen weight="duotone" />} label={t("goals.metrics.books")} value={`${center.metrics.books.finishedThisYear}/${center.metrics.books.yearlyTarget}`} sub={t("goals.metrics.booksSub")} />
      <Stat icon={<Repeat weight="duotone" />} label={t("goals.metrics.reviews")} value={number(locale, center.metrics.reviewedCards7d)} sub={t("goals.metrics.reviewsSub")} />
      <Stat icon={<Wallet weight="duotone" />} label={t("goals.metrics.netWorth")} value={typeof center.metrics.netWorth === "number" ? money(locale, center.metrics.currency, center.metrics.netWorth) : "—"} sub={t("goals.metrics.netWorthSub")} />
    </div>
  </Card>;
}

function GoalRow({ item, selected, onSelect }: { item: GoalCenterItem; selected: boolean; onSelect: () => void }) {
  const t = useT();
  const locale = useLocale();
  const currency = useStore((s) => s.budget.currency);
  const high = item.attention.filter((entry) => entry.severity === "high").length;
  const progressLabel = item.current === null ? `— / ${valueText(locale, item.goal, currency, item.goal.target)}` : progressText(locale, item.goal, currency, item.current);
  return <li>
    <button type="button" aria-pressed={selected} onClick={onSelect} data-testid={`goal-${item.goal.id}`} className={cn("group flex w-full min-w-0 items-center gap-3 rounded-2xl border px-3 py-3 text-left transition-[background,border-color,box-shadow] focus-visible:-outline-offset-2", selected ? "border-accent/45 bg-accent-soft/70 shadow-[0_0_0_1px_var(--accent-soft)]" : "border-transparent hover:border-hairline hover:bg-fill")}>
      <span aria-hidden className="icon-tile grid size-10 shrink-0 place-items-center rounded-[13px] [&_svg]:size-5" style={{ color: item.goal.color }}>
        {item.pace.status === "complete" ? <Trophy weight="duotone" /> : <Target weight="duotone" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2"><span className="truncate text-sm font-semibold">{item.goal.title}</span>{high > 0 && <Badge color="var(--danger)">{high}</Badge>}</span>
        <span className="mt-1 flex items-center gap-2 text-xs text-fg-muted">
          <span className="truncate" style={{ color: paceColor(item.pace.status) }}>{paceText(item.pace.status, t)}</span>
          <span aria-hidden>·</span>
          <span className="tabular shrink-0">{progressLabel}</span>
        </span>
        {item.progress !== null ? <span className="progress-track mt-2 block h-1 w-full overflow-hidden rounded-full bg-fill-strong" role="progressbar" aria-label={t("goals.progress", { title: item.goal.title })} aria-valuenow={Math.round(item.progress * 100)} aria-valuemin={0} aria-valuemax={100}>
          <span className="block h-full rounded-full" style={{ width: `${item.progress * 100}%`, backgroundColor: high ? "var(--danger)" : item.goal.color }} />
        </span> : null}
      </span>
      <ArrowRight aria-hidden className="size-4 shrink-0 text-fg-subtle transition-transform group-hover:translate-x-0.5" />
    </button>
  </li>;
}

function GoalList({ items, selectedId, select }: { items: GoalCenterItem[]; selectedId?: string; select: (id: string) => void }) {
  const t = useT();
  return <Card className="xl:col-span-4" data-testid="goals-list">
    <CardHeader icon={<Trophy weight="duotone" />} title={t("goals.portfolio")} action={<Badge>{items.length}</Badge>} />
    {items.length === 0 ? <EmptyState icon={<Target weight="duotone" />} title={t("goals.empty")} hint={t("goals.emptyHint")} /> : <ul className="-mx-2 grid gap-1">
      {items.map((item) => <GoalRow key={item.goal.id} item={item} selected={item.goal.id === selectedId} onSelect={() => select(item.goal.id)} />)}
    </ul>}
  </Card>;
}

function AttentionList({ item }: { item: GoalCenterItem }) {
  const t = useT();
  const locale = useLocale();
  const today = useToday();
  if (!item.attention.length) return <div className="flex items-center gap-3 rounded-2xl border border-hairline bg-bg-elevated/55 px-3 py-3">
    <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-success/15 text-success"><CheckCircleIcon weight="duotone" className="size-5" /></span>
    <span><span className="block text-sm font-semibold">{t("goals.clear")}</span><span className="mt-0.5 block text-xs text-fg-muted">{t("goals.clearHint")}</span></span>
  </div>;
  return <ul className="-mx-2 divide-y divide-hairline" data-testid="goal-attention">
    {item.attention.map((entry, index) => <li key={`${entry.kind}-${entry.task?.id ?? entry.habit?.id ?? index}`}>
      <ShellLink href={entry.href} className="group flex min-h-11 items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-fill focus-visible:-outline-offset-2">
        <span aria-hidden className={cn("size-2 shrink-0 rounded-full", entry.severity === "high" ? "bg-danger" : entry.severity === "medium" ? "bg-warning" : "bg-accent")} />
        <span className="min-w-0 flex-1 text-sm leading-snug wrap-anywhere">{attentionText(entry, t, locale, today)}</span>
        <ArrowRight aria-hidden className="size-4 shrink-0 text-fg-subtle transition-transform group-hover:translate-x-0.5" />
      </ShellLink>
    </li>)}
  </ul>;
}

function Milestones({ item }: { item: GoalCenterItem }) {
  const t = useT();
  const { updateGoal } = useStore.getState();
  const [draft, setDraft] = useState("");
  const goal = item.goal;
  return <section className="rounded-2xl border border-hairline bg-bg-elevated/60 p-3" data-testid="goal-milestones">
    <div className="mb-2 flex items-center justify-between gap-3">
      <h3 className="text-sm font-semibold">{t("goals.milestonesTitle")}</h3>
      {item.milestones.total > 0 && <Badge>{t("goals.milestones", { done: item.milestones.done, total: item.milestones.total })}</Badge>}
    </div>
    {item.milestones.total > 0 && <ProgressBar value={item.milestones.done / item.milestones.total} color={goal.color} label={t("goals.progress", { title: goal.title })} />}
    <ul className="mt-2 flex flex-col gap-0.5">
      {goal.milestones.map((milestone) => <li key={milestone.id} id={`milestone-${milestone.id}`} className="group/ms flex min-h-9 scroll-mt-28 items-center gap-2.5">
        <CheckCircle size={18} checked={milestone.done} color={goal.color} label={milestone.title} onChange={() => updateGoal(goal.id, { milestones: goal.milestones.map((entry) => entry.id === milestone.id ? { ...entry, done: !entry.done } : entry) })} />
        <span className={cn("min-w-0 flex-1 text-[14px]", milestone.done && "text-fg-subtle line-through")}>{milestone.title}</span>
        <button type="button" aria-label={t("common.delete")} onClick={() => updateGoal(goal.id, { milestones: goal.milestones.filter((entry) => entry.id !== milestone.id) })} className="grid size-7 place-items-center rounded-lg text-fg-subtle hover:bg-fill hover:text-danger sm:opacity-0 sm:group-hover/ms:opacity-100 sm:focus-visible:opacity-100">
          <Trash className="size-3.5" />
        </button>
      </li>)}
      <li>
        <form onSubmit={(event) => {
          event.preventDefault();
          if (!draft.trim()) return;
          updateGoal(goal.id, { milestones: [...goal.milestones, { id: uid(), title: draft.trim(), done: false }] });
          setDraft("");
        }}>
          <input value={draft} onChange={(event) => setDraft(event.target.value)} placeholder={t("goals.addMilestone")} aria-label={t("goals.addMilestone")} className="h-9 w-full bg-transparent pl-[28px] text-[14px] outline-none placeholder:text-fg-subtle" />
        </form>
      </li>
    </ul>
  </section>;
}

function WorkRow({ href, icon, title, meta, tone }: { href: string; icon: ReactNode; title: string; meta?: string; tone?: string }) {
  return <li><ShellLink href={href} className="group flex min-h-11 items-center gap-2.5 rounded-xl px-2 py-2 transition-colors hover:bg-fill focus-visible:-outline-offset-2">
    <span aria-hidden className="icon-tile grid size-7 shrink-0 place-items-center rounded-[9px] [&_svg]:size-3.5" style={tone ? { color: tone } : undefined}>{icon}</span>
    <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium">{title}</span>{meta && <span className="mt-0.5 block truncate text-xs text-fg-muted">{meta}</span>}</span>
    <ArrowRight aria-hidden className="size-4 shrink-0 text-fg-subtle transition-transform group-hover:translate-x-0.5" />
  </ShellLink></li>;
}

function LinkedWork({ item }: { item: GoalCenterItem }) {
  const t = useT();
  const locale = useLocale();
  const today = useToday();
  const openTasks = item.tasks.filter((task) => task.status !== "done").slice(0, 4);
  if (!openTasks.length && !item.habits.length) return null;
  return <section className="rounded-2xl border border-hairline bg-bg-elevated/60 p-3" data-testid="goal-work">
    <h3 className="mb-1 px-1.5 text-sm font-semibold">{t("goals.linkedWork")}</h3>
    <div className={cn("grid gap-2", openTasks.length > 0 && item.habits.length > 0 && "lg:grid-cols-2")}>
      {openTasks.length > 0 && <ul>
        {openTasks.map((task) => <WorkRow key={task.id} href={`/tasks?task=${encodeURIComponent(task.id)}`} icon={<CheckSquareOffset weight="duotone" />} title={task.title} meta={task.due ? formatDue(locale, task.due, today) : t("goals.noDate")} />)}
      </ul>}
      {item.habits.length > 0 && <ul>
        {item.habits.slice(0, 4).map((habit) => <WorkRow key={habit.id} href="/habits" icon={<Repeat weight="duotone" />} title={habit.name} meta={habit.log.includes(today) ? t("goals.habitDone") : t("goals.habitOpen")} tone={habit.color} />)}
      </ul>}
    </div>
  </section>;
}

function GoalDetail({ item, edit, select }: { item: GoalCenterItem; edit: () => void; select: () => void }) {
  const t = useT();
  const locale = useLocale();
  const today = useToday();
  const currency = useStore((s) => s.budget.currency);
  const { updateGoal } = useStore.getState();
  const goal = item.goal;
  const current = item.current;
  const needed = current === null ? null : monthlyNeeded(goal, current, today);
  const step = (delta: number) => {
    select();
    updateGoal(goal.id, { current: Math.max(0, Math.min(goal.target, goal.current + delta)) });
  };
  const linkedCount = item.tasks.length + item.habits.length;
  return <Card className="xl:col-span-8" data-testid="goal-detail">
    <CardHeader
      icon={<Target weight="duotone" />}
      title={goal.title}
      action={<div className="flex items-center gap-2"><Badge color={paceColor(item.pace.status)}>{paceText(item.pace.status, t)}</Badge><Button size="sm" onClick={edit}><PencilSimple />{t("common.edit")}</Button></div>}
    />
    {goal.why && <p className="-mt-2 mb-4 text-sm leading-relaxed text-fg-muted">{goal.why}</p>}
    <div className="grid gap-5 lg:grid-cols-[auto_1fr] lg:items-center">
      <div className="flex justify-center">
        <ProgressRing value={item.progress ?? 0} size={112} stroke={9} color={paceColor(item.pace.status)} label={goal.title}>
          <span className="tabular text-xl font-semibold">{item.progress === null ? "—" : `${Math.round(item.progress * 100)}%`}</span>
        </ProgressRing>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label={t("goals.detail.progress")} value={current === null ? "—" : valueText(locale, goal, currency, current)} sub={t("goals.detail.target", { target: valueText(locale, goal, currency, goal.target) })} />
        <Stat label={t("goals.detail.deadline")} value={goal.due ? formatDue(locale, goal.due, today) : "—"} sub={goal.due ? undefined : t("goals.noDeadline")} wrapSub />
        <Stat label={t("goals.detail.linked")} value={number(locale, linkedCount)} sub={t("goals.detail.linkedSub")} />
      </div>
    </div>
    {item.pace.requiredPerDay !== undefined && current !== null && item.pace.status !== "complete" && (displaysPositive(locale, item.pace.requiredPerDay) || (needed !== null && needed > 0)) && <p className="tabular mt-4 text-sm text-fg-muted">
      {[
        displaysPositive(locale, item.pace.requiredPerDay) ? t("goals.requiredPerDay", { amount: paceAmountText(locale, goal, currency, item.pace.requiredPerDay) }) : "",
        needed !== null && needed > 0 ? t("goals.monthly", { amount: paceAmountText(locale, goal, currency, needed) }) : "",
      ].filter(Boolean).join(" · ")}
    </p>}
    {!goal.source && <div id={`goal-progress-${goal.id}`} className="mt-4 flex items-center gap-2">
      <Button size="icon-sm" onClick={() => step(-1)} aria-label={t("goals.decrease")} disabled={goal.current <= 0}><Minus /></Button>
      {item.pace.status !== "complete" && <Button size="sm" data-progress-log onClick={() => step(1)} disabled={goal.current >= goal.target}><Plus />{t("goals.logProgress")}</Button>}
    </div>}
    {item.nextStep && <div className="mt-4 rounded-2xl border border-accent/25 bg-accent-soft/45 p-3" data-testid="goal-next">
      <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-accent-text">{t("goals.nextStep")}</p>
      {item.nextStep.kind === "task" || item.nextStep.kind === "habit" ? <ShellLink href={item.nextStep.href} className="mt-1 block truncate text-sm font-semibold hover:underline">{item.nextStep.title}</ShellLink> : <button type="button" onClick={() => {
        const target = document.getElementById(item.nextStep?.kind === "milestone" ? `milestone-${item.nextStep.id}` : `goal-progress-${goal.id}`);
        target?.scrollIntoView({ behavior: "smooth", block: "center" });
        window.setTimeout(() => target?.querySelector<HTMLElement>("[data-progress-log]")?.focus(), 250);
      }} className="mt-1 block max-w-full truncate text-left text-sm font-semibold hover:underline">{item.nextStep.title}</button>}
      <p className="mt-0.5 text-xs text-fg-muted">{t(`goals.nextKind.${item.nextStep.kind}`)}</p>
    </div>}
    <div className="mt-5">
      <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold"><WarningCircle weight="duotone" className="size-4 text-warning" />{t("goals.needsAttention")}</h3>
      <AttentionList item={item} />
    </div>
    <div className="mt-5 grid gap-3 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <Milestones item={item} />
      <LinkedWork item={item} />
    </div>
  </Card>;
}

export function GoalsView() {
  const t = useT();
  const router = useRouter();
  const requestedGoal = useSearchParams().get("goal");
  const goals = useStore((s) => s.goals);
  const tasks = useStore((s) => s.tasks);
  const habits = useStore((s) => s.habits);
  const budget = useStore((s) => s.budget);
  const health = useStore((s) => s.health);
  const learning = useStore((s) => s.learning);
  const today = useToday();
  const { result, fx } = useNetWorth();
  const fxRates = fx.rates;
  const netWorth = latestReliableNetWorth(result);
  const [selectedId, setSelectedId] = useState<string>();
  const [dialog, setDialog] = useState<{ goal?: Goal } | null>(null);
  const center = useMemo(() => projectGoalCenter({ goals, tasks, habits, budget, health, learning, fxRates, netWorth, today }), [goals, tasks, habits, budget, health, learning, fxRates, netWorth, today]);
  const selected = center.items.find((item) => item.goal.id === requestedGoal) ?? center.items.find((item) => item.goal.id === selectedId) ?? center.items[0];
  const select = (id: string) => {
    setSelectedId(id);
    if (id !== requestedGoal) router.replace(`/goals?goal=${encodeURIComponent(id)}`, { scroll: false });
  };
  return <Page
    title={t("goals.centerTitle")}
    subtitle={t("goals.centerSubtitle")}
    wide
    hideActionsOnMobile
    hideCaptureOnMobile
    actions={<Button variant="primary" onClick={() => setDialog({})}><Plus />{t("goals.new")}</Button>}
    mobileActions={<Button isIconOnly variant="primary" aria-label={t("goals.new")} onClick={() => setDialog({})}><Plus weight="bold" /></Button>}
  >
    <Stagger className="grid grid-cols-1 gap-4 pb-6 sm:gap-5 xl:grid-cols-12 xl:items-start">
      <div className="xl:col-span-12"><Hero center={center} /></div>
      <LiveMetrics center={center} />
      <GoalList items={center.items} selectedId={selected?.goal.id} select={select} />
      {selected ? <GoalDetail item={selected} edit={() => setDialog({ goal: selected.goal })} select={() => select(selected.goal.id)} /> : <Card className="xl:col-span-8" data-testid="goal-detail-empty"><EmptyState icon={<Target weight="duotone" />} title={t("goals.empty")} hint={t("goals.emptyHint")} action={<Button variant="primary" onClick={() => setDialog({})}><Plus />{t("goals.new")}</Button>} /></Card>}
    </Stagger>
    {dialog && <GoalDialog key={dialog.goal?.id ?? "new"} goal={dialog.goal} onClose={() => setDialog(null)} />}
  </Page>;
}
