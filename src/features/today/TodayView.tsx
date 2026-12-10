"use client";

import { HabitIcon } from "@/features/habits/HabitIcon";

import { ArrowRight, CalendarCheck, ChartBar, Flame, ListChecks, Notebook, Plus, Sparkle, Star, SunHorizon, Target, Trophy } from "@/components/icons";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { needsFollowUp } from "@/features/offers/followUp";
import { Bar, CartesianGrid, Cell, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import { Page } from "@/components/shell/Page";
import { ShellLink } from "@/components/shell/ShellLink";
import { ACTIVE_DOT, AXIS_TICK, ChartTooltip, TrendDot } from "@/components/ui/charts";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuTrigger } from "@/components/ui/overlays";
import { AnimatedNumber, Button, Card, CardHeader, CheckCircleMark, EmptyState, ProgressBar, ProgressRing } from "@/components/ui/primitives";
import { useFxRates } from "@/features/finance/fx";
import { MarketsGlance } from "@/features/finance/MarketsGlance";
import { latestReliableNetWorth } from "@/features/finance/netWorth";
import { useNetWorth } from "@/features/finance/useNetWorth";
import { FocusCard } from "@/features/focus/FocusCard";
import { useFocus } from "@/features/focus/state";
import { fromTemplate } from "@/features/notes/templates";
import { TaskRow } from "@/features/tasks/TaskRow";
import { dailyBrief } from "@/lib/assistant";
import { addDays, completionRate, currentStreak, dayKey, dueLabelKind, isScheduled, lastNDays } from "@/lib/dates";
import { completedPerDay, focusTasks, MAX_FOCUS, suggestNext, unfinishedToday } from "@/lib/domain";
import { formatLongDate, formatNumber, formatRelativeTime, formatWeekday } from "@/lib/format";
import { useToday } from "@/lib/hooks";
import { plural, useLocale, useT } from "@/lib/i18n";
import { unbilled } from "@/lib/time";
import { quarterOf, reimbursable, uncategorized } from "@/lib/expenses";
import { uncontractedJobs } from "@/lib/contracts";
import { isUnconfirmed, meetingsOn } from "@/lib/meetings";
import { unloggedOdometer } from "@/lib/trips";
import { navigateOffline } from "@/lib/pwa";
import { goalNeedsFxRates, sourceProgress } from "@/lib/goalProgress";
import { useStore } from "@/lib/store";
import { useUI } from "@/lib/ui";
import { cn } from "@/lib/utils";
import type { DayKey, Goal } from "@/lib/types";
import { DayTimeline } from "./DayTimeline";
import { WeeklyAgenda } from "./WeeklyAgenda";
import { jobBudget } from "@/lib/jobs";
import { useJobFormat } from "@/features/jobs/ui";
import { reflectionDraft, reviewSnapshot, reviewTag } from "./reflection";
import { Rituals } from "./Rituals";
import { SmartRadar } from "./SmartRadar";
import { FirstStepsCard } from "./FirstStepsCard";
import { WellbeingCard } from "@/features/wellbeing/Wellbeing";
import { AttentionPanel, type AttentionItem } from "./AttentionPanel";

function TodayGoalsWithNetWorth(props: { goals: Goal[]; today: DayKey; className?: string }) {
  const { result, fx } = useNetWorth();
  return <TodayGoalsContent {...props} netWorth={latestReliableNetWorth(result)} fxRates={fx.rates} />;
}

function TodayGoalsWithFx(props: { goals: Goal[]; today: DayKey; className?: string }) {
  const { rates } = useFxRates();
  return <TodayGoalsContent {...props} netWorth={null} fxRates={rates} />;
}

function TodayGoalsCard({ goals, ...props }: { goals: Goal[]; today: DayKey; className?: string }) {
  const budget = useStore((s) => s.budget);
  const needsNetWorth = goals.some((goal) => goal.source?.kind === "netWorth");
  const needsRates = goals.some((goal) => goalNeedsFxRates(goal, budget));
  if (needsNetWorth) return <TodayGoalsWithNetWorth goals={goals} {...props} />;
  return needsRates ? <TodayGoalsWithFx goals={goals} {...props} /> : <TodayGoalsContent goals={goals} {...props} netWorth={null} />;
}

function TodayGoalsContent({ goals, today, className, netWorth, fxRates }: { goals: Goal[]; today: DayKey; className?: string; netWorth?: number | null; fxRates?: Record<string, number> }) {
  const t = useT();
  const locale = useLocale();
  const budget = useStore((s) => s.budget);
  const rows = goals.slice(0, 3).map((goal) => {
    const current = goal.source ? sourceProgress(goal.source, { budget, netWorth, fxRates }, today) : goal.current;
    const money = (n: number) => formatNumber(locale, n, { style: "currency", currency: budget.currency, maximumFractionDigits: Number.isInteger(n) ? 0 : 2 });
    const plain = (n: number) => formatNumber(locale, n);
    const amount = (n: number) => goal.source ? money(n) : plain(n);
    const suffix = goal.source || !goal.unit ? "" : ` ${goal.unit}`;
    return { goal, current, progress: `${current === null ? "—" : amount(current)}/${amount(goal.target)}${suffix}` };
  });
  return (
    <Card className={className}>
      <CardHeader
        icon={<Trophy />}
        title={t("today.goals")}
        action={
          <Link href="/goals" className="text-[13px] font-medium text-accent-text hover:underline">
            {t("common.all")}
          </Link>
        }
      />
      {goals.length === 0 ? (
        <p className="py-3 text-sm text-fg-muted">{t("goals.empty")}</p>
      ) : (
        <ul className="flex flex-col gap-4">
          {rows.map(({ goal, current, progress }) => (
            <li key={goal.id}>
              <div className="mb-1.5 flex items-baseline justify-between gap-3">
                <span className="truncate text-[14.5px] font-medium">{goal.title}</span>
                <span className="tabular shrink-0 text-xs text-fg-muted">{progress}</span>
              </div>
              <ProgressBar label={goal.title} value={current === null ? undefined : goal.target ? current / goal.target : 0} color={goal.color} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function greetingKey(hour: number) {
  return hour < 5 ? "today.greeting.night" : hour < 11 ? "today.greeting.morning" : hour < 18 ? "today.greeting.afternoon" : "today.greeting.evening";
}

export function TodayView() {
  const t = useT();
  const locale = useLocale();
  const today = useToday();
  const router = useRouter();
  const tasks = useStore((s) => s.tasks);
  const timeEntries = useStore((s) => s.timeEntries);
  const habits = useStore((s) => s.habits);
  const notes = useStore((s) => s.notes);
  const goals = useStore((s) => s.goals);
  const jobs = useStore((s) => s.jobs);
  const riskJob = jobs.find((job) => job.status === "active" && jobBudget(job).atRisk);
  const name = useStore((s) => s.settings.name);
  const focusLog = useFocus((s) => s.log);
  const review = reviewSnapshot(tasks, habits, focusLog, today);
  const { toggleHabit, toggleFocus } = useStore.getState();
  const { openNote, openCapture } = useUI.getState();
  const showNote = (kind: "daily" | "reflection") => {
    const { notes, addNote } = useStore.getState();
    const { openNote, startNote } = useUI.getState();
    const entry = kind === "daily" ? fromTemplate(notes, "daily", locale, today) : null;
    const existing = entry && "existing" in entry ? entry.existing : kind === "reflection"
      ? notes.find((note) => note.tags.includes(reviewTag(today))) : undefined;
    const note = existing ?? addNote(entry && "draft" in entry ? entry.draft : reflectionDraft(review, locale));
    if (existing) openNote(note.id);
    else startNote(note.id);
    const url = `/notes#note=${encodeURIComponent(note.id)}${existing ? "" : "&edit=1"}`;
    if (!navigateOffline(url)) router.push(url);
  };
  const startTaskFocus = (id: string) => {
    if (!useFocus.getState().startTask(id)) {
      toast(t("today.focusBusy"));
      return;
    }
    const timer = document.getElementById("focus-timer");
    timer?.focus({ preventScroll: true });
    timer?.scrollIntoView({ block: "nearest" });
  };

  const focus = useMemo(() => focusTasks(tasks, today), [tasks, today]);
  const leadPriorityId = focus.find((task) => task.status !== "done")?.id;
  const suggestions = useMemo(() => suggestNext(tasks.filter((x) => x.focus !== today), today, 6), [tasks, today]);
  const agenda = useMemo(
    () =>
      unfinishedToday(tasks, today)
        .sort((a, b) => a.due!.localeCompare(b.due!) || b.priority - a.priority || a.order - b.order),
    [tasks, today],
  );
  const doneToday = useMemo(() => tasks.filter((x) => x.completedAt && dayKey(new Date(x.completedAt)) === today), [tasks, today]);
  const { hours } = useJobFormat();
  const unbilledMinutes = useMemo(() => unbilled(timeEntries).reduce((sum, e) => sum + e.minutes, 0), [timeEntries]);
  const expenses = useStore((s) => s.expenses);
  const expSignal = useMemo(() => {
    const sort = uncategorized(expenses).length;
    if (sort > 0) return plural(locale, sort, [t("exp.today.uncategorized.one", { n: sort }), t("exp.today.uncategorized.few", { n: sort }), t("exp.today.uncategorized.many", { n: sort })]);
    const back = reimbursable(expenses).length;
    if (back > 0) return plural(locale, back, [t("exp.today.reimbursable.one", { n: back }), t("exp.today.reimbursable.few", { n: back }), t("exp.today.reimbursable.many", { n: back })]);
    const prev = quarterOf(today, -1);
    // Remind to export the packet during the first two weeks of a new quarter.
    const inQuarterStart = Number(today.slice(5, 7)) % 3 === 1 && Number(today.slice(8, 10)) <= 14;
    if (inQuarterStart && expenses.some((e) => { const q = quarterOf(e.date); return q.year === prev.year && q.quarter === prev.quarter; })) return t("exp.today.quarter", { quarter: `Q${prev.quarter} ${prev.year}` });
    return undefined;
  }, [expenses, today, t, locale]);
  const contracts = useStore((s) => s.contracts);
  const offers = useStore((s) => s.offers);
  const followUpCount = useMemo(() => offers.filter((offer) => needsFollowUp(offer, today)).length, [offers, today]);
  const ctrSignal = useMemo(() => {
    const renewing = contracts.filter((contract) => {
      if (contract.status === "ended" || contract.status === "terminated" || !contract.endsOn) return false;
      const horizon = contract.autoRenew && contract.noticeDays ? addDays(contract.endsOn, -contract.noticeDays) : contract.endsOn;
      return horizon >= today && horizon <= addDays(today, 30);
    }).length;
    if (renewing === 1) return t("ctr.today.renewal.one");
    if (renewing > 1) return t("ctr.today.renewal.many", { n: renewing });
    const bare = uncontractedJobs({ contracts, jobs });
    if (bare.length === 1) return t("ctr.today.jobs.one");
    if (bare.length > 1) return t("ctr.today.jobs.many", { n: bare.length });
    return undefined;
  }, [contracts, jobs, today, t]);
  const trips = useStore((s) => s.trips);
  const meetings = useStore((s) => s.meetings);
  const meetSignal = useMemo(() => {
    const todays = meetingsOn(meetings, today).filter((m) => m.status !== "cancelled");
    if (todays.length === 0) return undefined;
    const titles = todays.slice(0, 2).map((m) => {
      const d = new Date(m.startsAt);
      return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")} ${m.title}`;
    }).join(", ");
    return plural(locale, todays.length, [t("meet.today.one", { n: todays.length }), t("meet.today.few", { n: todays.length }), t("meet.today.many", { n: todays.length })]) + ` — ${titles}`;
  }, [meetings, today, t, locale]);
  const unconfirmed = meetings.filter(isUnconfirmed).length;
  const unconfirmedSignal = unconfirmed > 0 ? plural(locale, unconfirmed, [t("meet.unconfirmed.one", { n: unconfirmed }), t("meet.unconfirmed.few", { n: unconfirmed }), t("meet.unconfirmed.many", { n: unconfirmed })]) : undefined;
  const tripSignal = useMemo(() => {
    const missing = unloggedOdometer(trips).length;
    if (missing > 0) return plural(locale, missing, [t("trip.today.odometer.one", { n: missing }), t("trip.today.odometer.few", { n: missing }), t("trip.today.odometer.many", { n: missing })]);
    return undefined;
  }, [trips, t, locale]);
  const todaysHabits = useMemo(() => habits.filter((h) => !h.archived && isScheduled(h, today)), [habits, today]);
  const habitsDone = todaysHabits.filter((h) => h.log.includes(today)).length;

  const planned = new Set([...agenda, ...focus.filter((x) => x.status !== "done")].map((x) => x.id)).size;
  const total = planned + doneToday.length + todaysHabits.length;
  const progress = total === 0 ? 0 : (doneToday.length + habitsDone) / total;

  const week = useMemo(() => {
    const days = lastNDays(7, today);
    const active = habits.filter((h) => !h.archived);
    return completedPerDay(tasks, days).map((d) => ({
      ...d,
      label: formatWeekday(locale, d.day),
      // No habit scheduled that day: leave a gap instead of drawing 0 %.
      rate: active.some((h) => isScheduled(h, d.day)) ? Math.round(completionRate(active, [d.day]) * 100) : null,
    }));
  }, [tasks, habits, today, locale]);
  const topStreak = Math.max(0, ...habits.map((h) => currentStreak(h, today)));
  const recentNotes = useMemo(() => [...notes].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 4), [notes]);
  const brief = useMemo(() => dailyBrief({ tasks, habits, goals, notes }, today, locale), [tasks, habits, goals, notes, today, locale]);

  const greeting = t(greetingKey(new Date().getHours()));
  const attention: AttentionItem[] = [
    ...(riskJob ? [{ href: `/jobs?job=${encodeURIComponent(riskJob.id)}`, label: t("jobs.todayRisk", { title: riskJob.title }), urgent: true }] : []),
    ...(unbilledMinutes > 0 ? [{ href: "/time?tab=invoice", label: t("time.todayUnbilled", { hours: hours(unbilledMinutes) }) }] : []),
    ...(followUpCount > 0 ? [{ href: "/offers", label: t("offers.attentionFollowUp", { count: followUpCount }), urgent: true }] : []),
    ...(ctrSignal ? [{ href: "/contracts", label: ctrSignal }] : []),
    ...(meetSignal ? [{ href: "/meet", label: meetSignal }] : []),
    ...(unconfirmedSignal ? [{ href: "/meet", label: unconfirmedSignal }] : []),
    ...(tripSignal ? [{ href: "/trips", label: tripSignal }] : []),
    ...(expSignal ? [{ href: "/expenses", label: expSignal }] : []),
  ];

  return (
    <Page
      title={name ? `${greeting}, ${name}` : greeting}
      subtitle={formatLongDate(locale)}
    >
      <div className="today-layout grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-12">
        <Card className="daily-overview relative flex flex-col gap-6 overflow-hidden sm:flex-row sm:items-center lg:col-span-8 lg:min-h-56 lg:p-6">
          <span aria-hidden className="pointer-events-none absolute -top-40 -right-20 size-96 rounded-full border-[48px] border-white/[0.025]" />
          <ProgressRing className="daily-progress-ring" value={progress} size={96} stroke={7} label={t("today.dayProgress")}>
            <div className="text-center">
              <p className="tabular text-[22px] font-semibold tracking-tight"><AnimatedNumber value={Math.round(progress * 100)} />%</p>
              <p className="text-[11px] text-fg-muted">{t("today.ofDay")}</p>
            </div>
          </ProgressRing>
          <div className="relative min-w-0 flex-1 sm:border-l sm:border-hairline sm:pl-6">
            <p className="mb-2 flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.14em] text-fg-muted uppercase"><SunHorizon aria-hidden weight="duotone" className="size-4" />{t("today.dayProgress")}</p>
            <p className="max-w-2xl text-[14px] leading-relaxed font-medium tracking-tight wrap-anywhere text-fg sm:text-[18px]">{brief.headline}</p>
            <div
              className="daily-mobile-progress"
              role="progressbar"
              aria-label={t("today.dayProgress")}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(progress * 100)}
            >
              <span style={{ width: `${Math.round(progress * 100)}%` }} />
            </div>
            <div className="mt-5 grid grid-cols-3 gap-2.5">
              {[
                { icon: <CalendarCheck />, value: `${doneToday.length}/${doneToday.length + planned}`, label: t("today.stat.tasks") },
                { icon: <Target />, value: `${habitsDone}/${todaysHabits.length}`, label: t("today.stat.habits") },
                { icon: <Flame />, value: String(topStreak), label: t("today.stat.streak") },
              ].map((s) => (
                <div key={s.label} className="min-w-0 rounded-xl border border-white/[0.07] bg-white/[0.045] px-3 py-2.5 first:pl-3">
                  <p className="flex items-center gap-1.5 text-[11px] font-medium text-white/60 [&_svg]:size-3.5 [&_svg]:shrink-0 [&_svg]:text-accent-text">
                    {s.icon}
                    <span className="truncate">{s.label}</span>
                  </p>
                  <p className="tabular mt-1 text-[20px] font-semibold tracking-tight text-white sm:text-[23px]">{s.value}</p>
                </div>
              ))}
            </div>
          </div>
        </Card>

        <FirstStepsCard />

        <FocusCard compact className="lg:col-span-4" />

        <AttentionPanel items={attention} />

        <Card className="today-priorities lg:col-span-7" data-testid="today-priorities">
          <CardHeader
            icon={<Star />}
            title={t("today.top3")}
            action={
              <>
                <span className="tabular rounded-full border border-hairline bg-fill px-2.5 py-1 text-fg-muted">{focus.length}/{MAX_FOCUS}</span>
                <Button className="min-h-11 gap-1.5" size="sm" variant="ghost" onClick={() => openCapture("task")}>
                  <Plus aria-hidden className="size-4" />
                  {t("palette.newTask")}
                </Button>
              </>
            }
          />
          <ol className="flex flex-col gap-2">
            <AnimatePresence initial={false} mode="popLayout">
              {focus.map((task, i) => (
                <motion.li
                  key={task.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.97 }}
                  aria-current={task.id === leadPriorityId ? "true" : undefined}
                  className={cn(
                    "priority-row flex min-w-0 items-center gap-1.5 rounded-2xl border border-transparent py-1.5 pl-2 transition-colors hover:bg-fill sm:gap-2.5",
                    task.id === leadPriorityId && "today-priority-lead",
                  )}
                >
                  <span aria-hidden className="today-priority-rank tabular grid size-8 shrink-0 place-items-center rounded-lg border border-hairline bg-fill text-xs font-semibold tracking-tight text-fg-muted sm:size-9 sm:text-sm">0{i + 1}</span>
                  <TaskRow task={task} today={today} stacked onStartFocus={startTaskFocus} className="min-w-0 flex-1 hover:bg-transparent" />
                </motion.li>
              ))}
            </AnimatePresence>
            {Array.from({ length: MAX_FOCUS - focus.length }, (_, i) => (
              <li key={`slot-${i}`}>
                <Menu>
                  <MenuTrigger asChild>
                    <button
                      type="button"
                      className="group flex h-[52px] w-full items-center gap-3 rounded-2xl border border-dashed border-hairline-strong px-3.5 text-sm text-fg-subtle transition-colors hover:border-accent hover:bg-accent-soft hover:text-accent-text"
                    >
                      <Plus className="size-4 transition-transform duration-300 group-hover:rotate-90" />
                      {t("today.pickPriority")}
                    </button>
                  </MenuTrigger>
                  <MenuContent align="start" className="w-[min(340px,calc(100vw-40px))]">
                    <MenuLabel>{t("today.suggested")}</MenuLabel>
                    {suggestions.length === 0 && <p className="px-2.5 py-2 text-sm text-fg-muted">{t("today.noSuggestions")}</p>}
                    {suggestions.map((s) => (
                      <MenuItem key={s.id} onSelect={() => toggleFocus(s.id)}>
                        <span className={cn("size-2 shrink-0 rounded-full", dueLabelKind(s.due, today) === "overdue" ? "bg-danger" : "bg-fg-subtle")} />
                        <span className="truncate">{s.title}</span>
                      </MenuItem>
                    ))}
                    <MenuItem onSelect={() => openCapture("task")}>
                      <Plus />
                      {t("palette.newTask")}
                    </MenuItem>
                  </MenuContent>
                </Menu>
              </li>
            ))}
          </ol>
        </Card>

        <WeeklyAgenda tasks={tasks} today={today} overdue={agenda.filter((task) => task.due! < today)} onStartFocus={startTaskFocus} />

        <DayTimeline tasks={tasks} meetings={meetings} today={today} />

        <Rituals today={today} />

        <SmartRadar today={today} />

        <ShellLink href="/monthly-close" className="glass glass-interactive group flex min-h-14 items-center gap-3 rounded-(--radius-card) px-4 py-2.5 lg:col-span-12">
          <span aria-hidden className="icon-tile size-8 shrink-0 rounded-[10px] text-accent-text"><ListChecks className="size-[18px]" /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold">{t("nav.monthlyClose")}</span>
            <span className="block text-xs text-fg-muted">{t("close.today")}</span>
          </span>
          <ArrowRight aria-hidden className="size-4 shrink-0 text-fg-muted group-hover:text-accent-text" />
        </ShellLink>

        <Card className="lg:col-span-4">
          <CardHeader
            icon={<Target />}
            title={t("today.habits")}
            action={
              <Link href="/habits" className="text-[13px] font-medium text-accent-text hover:underline">
                {t("common.all")}
              </Link>
            }
          />
          {todaysHabits.length === 0 ? (
            <p className="py-3 text-sm text-fg-muted">{t("today.habitsEmpty")}</p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {todaysHabits.map((h) => {
                const done = h.log.includes(today);
                const streak = currentStreak(h, today);
                return (
                  <li key={h.id}>
                    <button
                      type="button"
                      onClick={() => toggleHabit(h.id, today)}
                      role="checkbox"
                      aria-checked={done}
                      aria-label={h.name}
                      className={cn("group/check flex h-12 w-full items-center gap-3 rounded-2xl px-2 text-left transition-colors", !done && "hover:bg-fill")}
                      style={done ? { background: `color-mix(in oklab, ${h.color} 10%, transparent)` } : undefined}
                    >
                      <span
                        className="grid size-8 shrink-0 place-items-center rounded-[10px] text-lg leading-none transition-transform group-hover/check:scale-105"
                        style={{ color: h.color, background: `color-mix(in oklab, ${h.color} 12%, transparent)` }}
                      >
                        <HabitIcon value={h.emoji} />
                      </span>
                      <span className={cn("min-w-0 flex-1 truncate text-[14.5px]", done && "text-fg-muted")}>{h.name}</span>
                      {streak > 0 && (
                        <span className="tabular flex items-center gap-1 text-xs font-medium text-fg-muted">
                          <Flame className="size-3.5 text-warning" />
                          {streak}
                        </span>
                      )}
                      <CheckCircleMark checked={done} color={h.color} />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card className="lg:col-span-8">
          <CardHeader icon={<ChartBar />} title={t("today.week")} />
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="tabular text-3xl font-semibold tracking-tight">{review.completed.length}</p>
              <p className="text-xs text-fg-muted">{t("today.weekDone")}</p>
            </div>
            <div className="text-right">
              <p className="tabular text-lg font-semibold tracking-tight">{review.habitPercent}%</p>
              <p className="text-xs text-fg-muted">{t("today.weekHabits")}</p>
            </div>
          </div>
          <div className="mt-3 h-36">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={week} margin={{ top: 8, right: 6, bottom: 0, left: 6 }}>
                <defs>
                  <linearGradient id="today-bars" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="var(--accent)" stopOpacity={0.95} />
                    <stop offset="1" stopColor="var(--accent)" stopOpacity={0.45} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="var(--hairline)" />
                <XAxis dataKey="label" axisLine={false} tickLine={false} tick={AXIS_TICK} />
                <YAxis yAxisId="count" hide allowDecimals={false} />
                <YAxis yAxisId="rate" hide domain={[0, 100]} />
                <Tooltip
                  cursor={{ fill: "var(--fill)", radius: 8 }}
                  animationDuration={160}
                  content={<ChartTooltip formatValue={(v, key) => (key === "rate" ? `${v}%` : v)} />}
                />
                <Bar yAxisId="count" dataKey="count" name={t("today.weekDone")} fill="url(#today-bars)" radius={[7, 7, 3, 3]} maxBarSize={24}>
                  {week.map((d) => (
                    <Cell key={d.day} fillOpacity={d.day === today ? 1 : 0.55} />
                  ))}
                </Bar>
                <Line
                  yAxisId="rate"
                  type="monotone"
                  dataKey="rate"
                  name={t("today.weekHabits")}
                  stroke="var(--success)"
                  strokeWidth={2}
                  connectNulls={false}
                  dot={<TrendDot color="var(--success)" />}
                  activeDot={{ ...ACTIVE_DOT, fill: "var(--success)" }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-3 text-xs text-fg-muted">{t("today.weekFocus", review.focus)}</p>
          <Button className="mt-2" size="sm" variant="ghost" onClick={() => showNote("reflection")}>{t("today.reflection")}</Button>
        </Card>

        <Card className="lg:col-span-6">
          <CardHeader icon={<Sparkle />} title={t("nav.assistant")} />
          <ul className="flex flex-col gap-2 text-[14px] leading-relaxed text-fg-muted">
            {brief.points.slice(0, 4).map((p, i) => (
              <li key={i} className="flex gap-2.5">
                <span className="mt-[8px] size-1.5 shrink-0 rounded-full bg-accent opacity-70" />
                <span className="min-w-0 wrap-anywhere">{p}</span>
              </li>
            ))}
          </ul>
          <Link href="/assistant" className="group mt-4 inline-flex items-center gap-1 text-[13px] font-medium text-accent-text">
            {t("common.open")}
            <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
          </Link>
        </Card>

        <TodayGoalsCard goals={goals} today={today} className="lg:col-span-6" />

        <WellbeingCard today={today} className="lg:col-span-12" />

        <Card className="lg:col-span-12">
          <CardHeader
            icon={<Notebook />}
            title={t("today.recentNotes")}
            action={
              <Button size="sm" variant="ghost" onClick={() => showNote("daily")}>{t("today.dailyNote")}</Button>
            }
          />
          {recentNotes.length === 0 ? (
            <EmptyState icon={<Notebook />} title={t("notes.empty")} className="py-6" />
          ) : (
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {recentNotes.map((n) => (
                <Link key={n.id} href="/notes" onClick={() => openNote(n.id)} className="lift flex min-h-36 flex-col gap-2 rounded-xl border border-hairline bg-fill/40 p-4">
                  <Notebook aria-hidden weight="duotone" className="mb-1 size-5 text-accent-text" />
                  <span className="truncate text-[14.5px] font-medium">{n.title || t("notes.untitled")}</span>
                  <span className="line-clamp-2 flex-1 text-[13px] text-fg-muted">{n.body.replace(/[#>*`\[\]_-]/g, "").trim() || n.url}</span>
                  <span className="text-[11.5px] text-fg-subtle">{formatRelativeTime(locale, n.updatedAt)}</span>
                </Link>
              ))}
            </div>
          )}
        </Card>
        <MarketsGlance className="lg:col-span-12" />
      </div>
    </Page>
  );
}
