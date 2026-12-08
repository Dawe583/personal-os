"use client";

import { ChartLine, DotsThree, Flame, GridFour, Minus, PencilSimple, PiggyBank, Plus, Repeat, Target, Trash, Trophy } from "@/components/icons";
import { useMemo, useState } from "react";
import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Page } from "@/components/shell/Page";
import { ACTIVE_DOT, AXIS_TICK, ChartTooltip, TrendDot } from "@/components/ui/charts";
import { Dialog, Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/overlays";
import { Button, Card, CardHeader, CheckCircle, EmptyState, Field, Input, ProgressBar, ProgressRing, Select, Stagger, Stat } from "@/components/ui/primitives";

import { GoalDialog } from "@/features/goals/GoalDialog";
import { ColorPicker } from "@/features/tasks/TasksView";
import { money } from "@/features/budget/BankPanel";
import { useFxRates } from "@/features/finance/fx";
import { latestReliableNetWorth } from "@/features/finance/netWorth";
import { useNetWorth } from "@/features/finance/useNetWorth";
import { ACTIVITY_WEEKS, ActivityHeatmap } from "./ActivityHeatmap";
import { HABIT_ICONS, HabitIcon } from "./HabitIcon";
import { PALETTE } from "@/lib/accents";
import { addDays, bestStreak, completionRate, currentStreak, dayKey, habitTrend, isHabitActive, isScheduled, lastNDays, reviewWindow } from "@/lib/dates";
import { completedPerDay } from "@/lib/domain";
import { formatDue, formatShortDay, formatWeekday, weekDays } from "@/lib/format";
import { useToday } from "@/lib/hooks";
import { useLocale, useT } from "@/lib/i18n";
import { goalNeedsFxRates, monthlyNeeded, sourceProgress } from "@/lib/goalProgress";
import { useStore } from "@/lib/store";
import type { DayKey, Goal, Habit } from "@/lib/types";
import { cn, uid } from "@/lib/utils";

const WEEKS = 15;

function Heatmap({ habit, today }: { habit: Habit; today: DayKey }) {
  const locale = useLocale();
  const weekStartsOn = useStore((s) => s.settings.weekStartsOn);
  const days = useMemo(() => {
    const end = weekDays(today, weekStartsOn)[6];
    return lastNDays(WEEKS * 7, end);
  }, [today, weekStartsOn]);
  const log = useMemo(() => new Set(habit.log), [habit.log]);
  return (
    <div className="scrollbar-none overflow-x-auto" aria-hidden>
      <div className="grid w-max grid-flow-col grid-rows-7 gap-[3px]">
        {days.map((d) => {
          const future = d > today;
          const active = isHabitActive(habit, d);
          const done = active && log.has(d);
          return (
            <span
              key={d}
              title={`${formatShortDay(locale, d)}${done ? " ✓" : ""}`}
              className={cn("size-3 rounded-[4px]", future && "opacity-0")}
              style={{ background: !active ? "var(--fill)" : done ? habit.color : isScheduled(habit, d) ? "var(--fill-strong)" : "var(--fill)" }}
            />
          );
        })}
      </div>
    </div>
  );
}

function HabitDialog({ habit, onClose }: { habit?: Habit; onClose: () => void }) {
  const t = useT();
  const locale = useLocale();
  const weekStartsOn = useStore((s) => s.settings.weekStartsOn);
  const goals = useStore((s) => s.goals);
  const { addHabit, updateHabit } = useStore.getState();
  const [name, setName] = useState(habit?.name ?? "");
  const [emoji, setEmoji] = useState(habit?.emoji ?? HABIT_ICONS[0].value);
  const [color, setColor] = useState(habit?.color ?? PALETTE[1]);
  const [days, setDays] = useState<number[]>(habit?.days ?? [0, 1, 2, 3, 4, 5, 6]);
  const [goalId, setGoalId] = useState(habit?.goalId ?? "");
  // 2024-01-07 is a Sunday; used only to label weekdays.
  const order = Array.from({ length: 7 }, (_, i) => (i + weekStartsOn) % 7);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={habit ? t("habits.edit") : t("habits.new")}>
      <form
        className="flex flex-col gap-6"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim() || days.length === 0) return;
          const input = { name: name.trim(), emoji, color, days: [...days].sort(), goalId: goalId || undefined };
          if (habit) updateHabit(habit.id, input);
          else addHabit(input);
          onClose();
        }}
      >
        <Field label={t("habits.name")}>
          <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={t("habits.namePlaceholder")} />
        </Field>
        <div role="radiogroup" aria-label={t("habits.icon")} className="flex flex-wrap gap-1.5">
          {HABIT_ICONS.map(({ value, label }) => (
            <button key={value} type="button" role="radio" aria-label={t(label)} title={t(label)} aria-checked={emoji === value} onClick={() => setEmoji(value)} className={cn("grid size-10 place-items-center rounded-xl text-accent-text", emoji === value ? "bg-accent-soft ring-1 ring-accent" : "bg-fill hover:bg-fill-strong")}>
              <HabitIcon value={value} />
            </button>
          ))}
        </div>
        <Field label={t("habits.days")}>
          <div className="flex gap-1.5">
            {order.map((d) => {
              const on = days.includes(d);
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setDays(on ? days.filter((x) => x !== d) : [...days, d])}
                  className={cn("h-10 flex-1 rounded-xl text-[13px] font-medium capitalize", on ? "bg-accent text-accent-fg" : "bg-fill text-fg-muted")}
                >
                  {formatWeekday(locale, addDays("2024-01-07", d))}
                </button>
              );
            })}
          </div>
        </Field>
        <Field label={t("goals.linkedGoal")}>
          <Select aria-label={t("goals.linkedGoal")} value={goalId} onChange={(e) => setGoalId(e.target.value)}>
            <option value="">{t("goals.noLinkedGoal")}</option>
            {goalId && !goals.some((goal) => goal.id === goalId) && <option value={goalId}>{t("goals.missingGoal")}</option>}
            {goals.map((goal) => <option key={goal.id} value={goal.id}>{goal.title}</option>)}
          </Select>
        </Field>
        <ColorPicker value={color} onChange={setColor} label={t("common.color")} />
        <Button type="submit" variant="primary" disabled={!name.trim() || days.length === 0} className="self-end">
          {t("common.save")}
        </Button>
      </form>
    </Dialog>
  );
}

/** Wrapper that prices net worth only when a goal actually reads it. */
function NetWorthGoalCard(props: { goal: Goal; today: DayKey; onEdit: () => void }) {
  const { result, fx } = useNetWorth();
  return <GoalCard {...props} netWorth={latestReliableNetWorth(result)} fxRates={fx.rates} />;
}

function FxGoalCard(props: { goal: Goal; today: DayKey; onEdit: () => void }) {
  const { rates } = useFxRates();
  return <GoalCard {...props} fxRates={rates} />;
}

function GoalCardAny({ goal, ...rest }: { goal: Goal; today: DayKey; onEdit: () => void }) {
  const budget = useStore((s) => s.budget);
  if (goal.source?.kind === "netWorth") return <NetWorthGoalCard goal={goal} {...rest} />;
  if (goalNeedsFxRates(goal, budget)) return <FxGoalCard goal={goal} {...rest} />;
  return <GoalCard goal={goal} {...rest} />;
}

function GoalCard({ goal, today, onEdit, netWorth, fxRates }: { goal: Goal; today: DayKey; onEdit: () => void; netWorth?: number | null; fxRates?: Record<string, number> }) {
  const t = useT();
  const locale = useLocale();
  const { updateGoal, deleteGoal } = useStore.getState();
  const budget = useStore((s) => s.budget);
  const [draft, setDraft] = useState("");
  const live = goal.source ? sourceProgress(goal.source, { budget, netWorth, fxRates }, today) : null;
  const current = live ?? (goal.source ? 0 : goal.current);
  const pct = goal.target ? Math.min(1, current / goal.target) : 0;
  const step = (d: number) => updateGoal(goal.id, { current: Math.max(0, Math.min(goal.target, goal.current + d)) });
  const milestonesDone = goal.milestones.filter((m) => m.done).length;
  const needed = goal.source && live === null ? null : monthlyNeeded(goal, current, today);
  const fmt = (n: number) => (goal.source ? money(locale, budget.currency, n) : `${n} ${goal.unit}`.trim());
  const sourceLabel = !goal.source ? null : t(goal.source.kind === "netWorth" ? "goals.sourceNetWorth" : goal.source.kind === "budgetCategory" ? "goals.sourceCategory" : "goals.sourceAccount");
  return (
    <Card className="flex flex-col gap-4">
      <div className="flex items-start gap-4">
        <ProgressRing value={pct} size={64} stroke={7} color={goal.color} label={goal.title}>
          <span className="tabular text-[13px] font-semibold">{Math.round(pct * 100)}%</span>
        </ProgressRing>
        <div className="min-w-0 flex-1">
          <h3 className="text-[16px] leading-snug font-semibold tracking-tight">{goal.title}</h3>
          {goal.why && <p className="mt-0.5 text-[13px] text-fg-muted">{goal.why}</p>}
          <p className="tabular mt-1.5 text-xs text-fg-subtle">
            {live === null && goal.source ? `—/${fmt(goal.target)}` : `${fmt(current)}/${fmt(goal.target)}`}
            {goal.due && ` · ${t("goals.by", { date: formatDue(locale, goal.due, today) })}`}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            {sourceLabel && <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-accent-text">{t("goals.live", { source: sourceLabel })}</span>}
            {needed !== null && needed > 0 && <span className="rounded-full bg-fill px-2 py-0.5 text-[11px] font-medium text-fg-muted">{t("goals.monthly", { amount: fmt(needed) })}</span>}
          </div>
        </div>
        <Menu>
          <MenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label={t("common.more")} className="-mt-1 -mr-1.5">
              <DotsThree />
            </Button>
          </MenuTrigger>
          <MenuContent align="end">
            <MenuItem onSelect={onEdit}>
              <PencilSimple />
              {t("common.edit")}
            </MenuItem>
            <MenuItem danger onSelect={() => deleteGoal(goal.id)}>
              <Trash />
              {t("common.delete")}
            </MenuItem>
          </MenuContent>
        </Menu>
      </div>
      {!goal.source && (
        <div className="flex items-center gap-2">
          <Button size="icon-sm" onClick={() => step(-1)} aria-label={t("goals.decrease")} disabled={goal.current <= 0}>
            <Minus />
          </Button>
          <Button size="sm" onClick={() => step(1)} disabled={goal.current >= goal.target} className="flex-1">
            <Plus />
            {t("goals.logProgress")}
          </Button>
        </div>
      )}
      <ul className="flex flex-col gap-0.5 border-t border-hairline pt-3">
        {goal.milestones.length > 0 && (
          <li className="mb-1.5 flex items-center gap-3">
            <span className="tabular shrink-0 text-xs font-medium text-fg-muted" aria-live="polite">
              {t("goals.milestones", { done: milestonesDone, total: goal.milestones.length })}
            </span>
            <ProgressBar label={`${goal.title}: ${t("goals.milestones", { done: milestonesDone, total: goal.milestones.length })}`} value={milestonesDone / goal.milestones.length} color={goal.color} />
          </li>
        )}
        {goal.milestones.map((m) => (
          <li key={m.id} className="group/ms flex min-h-9 items-center gap-2.5">
            <CheckCircle
              size={18}
              checked={m.done}
              color={goal.color}
              label={m.title}
              onChange={() => updateGoal(goal.id, { milestones: goal.milestones.map((x) => (x.id === m.id ? { ...x, done: !x.done } : x)) })}
            />
            <span className={cn("min-w-0 flex-1 text-[14px]", m.done && "text-fg-subtle line-through")}>{m.title}</span>
            <button type="button" aria-label={t("common.delete")} onClick={() => updateGoal(goal.id, { milestones: goal.milestones.filter((x) => x.id !== m.id) })} className="grid size-7 place-items-center rounded-lg text-fg-subtle hover:bg-fill hover:text-danger sm:opacity-0 sm:group-hover/ms:opacity-100 sm:focus-visible:opacity-100">
              <Trash className="size-3.5" />
            </button>
          </li>
        ))}
        <li>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!draft.trim()) return;
              updateGoal(goal.id, { milestones: [...goal.milestones, { id: uid(), title: draft.trim(), done: false }] });
              setDraft("");
            }}
          >
            <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={t("goals.addMilestone")} aria-label={t("goals.addMilestone")} className="h-9 w-full bg-transparent pl-[28px] text-[14px] outline-none placeholder:text-fg-subtle" />
          </form>
        </li>
      </ul>
    </Card>
  );
}

function HabitsOverview({ habits, doneToday, scheduledToday, rate7, rate30, bestCurrent }: { habits: Habit[]; doneToday: number; scheduledToday: number; rate7: number; rate30: number; bestCurrent: number }) {
  const t = useT();
  if (habits.length === 0) return null;
  const metrics = [
    { icon: <Repeat weight="duotone" />, label: t("habits.overview.active"), value: habits.length, sub: t("habits.overview.activeSub") },
    { icon: <Target weight="duotone" />, label: t("habits.overview.today"), value: `${doneToday}/${scheduledToday}`, sub: t("habits.overview.todaySub") },
    { icon: <ChartLine weight="duotone" />, label: t("habits.rate7"), value: `${Math.round(rate7 * 100)}%`, sub: t("habits.rate30", { n: Math.round(rate30 * 100) }) },
    { icon: <Flame weight="duotone" />, label: t("today.stat.streak"), value: bestCurrent, sub: t("habits.daysInRow") },
  ];
  return (
    <div className="compact-overview grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="habits-overview">
      {metrics.map((metric) => (
        <Card key={metric.label} className="p-3 sm:p-4">
          <Stat icon={metric.icon} label={metric.label} value={metric.value} sub={metric.sub} wrapSub />
        </Card>
      ))}
    </div>
  );
}

export function HabitsView() {
  const t = useT();
  const locale = useLocale();
  const today = useToday();
  const allHabits = useStore((s) => s.habits);
  const goals = useStore((s) => s.goals);
  const tasks = useStore((s) => s.tasks);
  const notes = useStore((s) => s.notes);
  const weekStartsOn = useStore((s) => s.settings.weekStartsOn);
  const { toggleHabit, deleteHabit } = useStore.getState();
  const [habitDialog, setHabitDialog] = useState<{ habit?: Habit } | null>(null);
  const [goalDialog, setGoalDialog] = useState<{ goal?: Goal } | null>(null);

  const habits = useMemo(() => allHabits.filter((h) => !h.archived), [allHabits]);
  const week = useMemo(() => weekDays(today, weekStartsOn), [today, weekStartsOn]);
  const scheduledToday = habits.filter((h) => isScheduled(h, today));
  const doneToday = scheduledToday.filter((h) => h.log.includes(today)).length;
  const review = useMemo(() => reviewWindow(today), [today]);
  const rate7 = completionRate(habits, review);
  const rate30 = completionRate(habits, lastNDays(30, today));
  const trend = useMemo(
    () => habitTrend(habits, today).map((d) => ({ ...d, label: formatShortDay(locale, d.day) })),
    [habits, today, locale],
  );
  const tracked = trend.filter((d) => d.rate !== null);
  const trendAverage = tracked.length > 1 ? Math.round(tracked.reduce((n, d) => n + (d.rate ?? 0), 0) / tracked.length) : null;
  const tasksDone = completedPerDay(tasks, review).reduce((n, d) => n + d.count, 0);
  const notesTouched = notes.filter((n) => dayKey(new Date(n.updatedAt)) >= review[0]).length;
  const bestCurrent = Math.max(0, ...habits.map((h) => currentStreak(h, today)));
  const topStreak = (length: (h: Habit) => number) => habits.reduce<{ habit: Habit; n: number } | null>((top, habit) => (length(habit) > (top?.n ?? 0) ? { habit, n: length(habit) } : top), null);
  const current = topStreak((h) => currentStreak(h, today));
  const best = topStreak(bestStreak);
  const streakSub = (top: { habit: Habit } | null) => (top ? <span className="inline-flex items-center gap-1.5"><HabitIcon value={top.habit.emoji} className="size-3.5" />{top.habit.name}</span> : t("habits.daysInRow"));

  return (
    <Page
      hideActionsOnMobile
      hideCaptureOnMobile
      mobileActions={<Button variant="primary" size="icon" aria-label={t("habits.new")} title={t("habits.new")} onClick={() => setHabitDialog({})} className="size-11 rounded-xl"><Plus weight="bold" /></Button>}
      title={t("nav.habits")}
      subtitle={t("habits.todayCount", { done: doneToday, total: scheduledToday.length })}
      actions={
        <Button variant="primary" aria-label={t("habits.new")} title={t("habits.new")} onClick={() => setHabitDialog({})} className="max-sm:size-11 max-sm:px-0">
          <Plus />
          <span className="max-sm:hidden">{t("habits.new")}</span>
        </Button>
      }
    >
      <HabitsOverview habits={habits} doneToday={doneToday} scheduledToday={scheduledToday.length} rate7={rate7} rate30={rate30} bestCurrent={bestCurrent} />
      <Stagger className="mt-5 grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader icon={<Target />} title={t("habits.thisWeek")} />
          {habits.length === 0 ? (
            <EmptyState icon={<Target />} title={t("habits.empty")} hint={t("habits.emptyHint")} action={<Button size="sm" onClick={() => setHabitDialog({})}><Plus />{t("habits.new")}</Button>} />
          ) : (
            <div className="flex flex-col">
              <div className="mb-1 hidden items-center gap-2 sm:flex">
                <span className="min-w-0 flex-1" />
                {week.map((d) => (
                  <span key={d} className={cn("w-8 text-center text-[11px] font-medium capitalize", d === today ? "text-accent-text" : "text-fg-subtle")}>
                    {formatWeekday(locale, d, "narrow")}
                  </span>
                ))}
                <span className="w-8" />
              </div>
              {habits.map((h) => {
                const streak = currentStreak(h, today);
                return (
                  <div key={h.id} className="-mx-2 flex min-h-[56px] flex-wrap items-center gap-x-2.5 gap-y-2.5 rounded-xl border-t border-hairline px-2 py-2.5 transition-colors first:border-t-0 hover:bg-fill sm:flex-nowrap sm:py-0 sm:first:border-t">
                    <span className="grid size-9 shrink-0 place-items-center rounded-xl" style={{ color: h.color, background: `color-mix(in oklab, ${h.color} 12%, transparent)` }}><HabitIcon value={h.emoji} /></span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[14.5px] font-medium">{h.name}</p>
                      <p className="tabular flex items-center gap-1 text-[11.5px] text-fg-subtle">
                        <Flame weight={streak > 0 ? "fill" : undefined} className={cn("size-3", streak > 0 && "text-warning")} />
                        {t("habits.streak", { n: streak })} · {t("habits.best", { n: bestStreak(h) })}
                      </p>
                    </div>
                    <div className="order-last flex w-full sm:order-none sm:w-auto sm:gap-2">
                    {week.map((d) => {
                      const scheduled = isScheduled(h, d);
                      const future = d > today;
                      return (
                        <span key={d} className="flex flex-1 flex-col items-center gap-1.5 sm:w-8 sm:flex-none">
                          <span className={cn("text-[10.5px] font-medium capitalize sm:hidden", d === today ? "text-accent-text" : "text-fg-subtle")}>{formatWeekday(locale, d, "narrow")}</span>
                          {scheduled ? (
                            <CheckCircle
                              size={d === today ? 26 : 22}
                              checked={h.log.includes(d)}
                              color={h.color}
                              label={`${h.name}, ${formatShortDay(locale, d)}`}
                              disabled={future}
                              onChange={() => toggleHabit(h.id, d)}
                              className={cn(future && "pointer-events-none opacity-35")}
                            />
                          ) : (
                            <span className="grid h-[22px] place-items-center"><span className="size-[19px] rounded-full border-[1.5px] border-dashed border-hairline-strong/50" /></span>
                          )}
                        </span>
                      );
                    })}
                    </div>
                    <Menu>
                      <MenuTrigger asChild>
                        <Button variant="ghost" size="icon-sm" aria-label={t("common.more")}>
                          <DotsThree />
                        </Button>
                      </MenuTrigger>
                      <MenuContent align="end">
                        <MenuItem onSelect={() => setHabitDialog({ habit: h })}>
                          <PencilSimple />
                          {t("common.edit")}
                        </MenuItem>
                        <MenuItem danger onSelect={() => deleteHabit(h.id)}>
                          <Trash />
                          {t("common.delete")}
                        </MenuItem>
                      </MenuContent>
                    </Menu>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        <Card>
          <CardHeader icon={<Trophy />} title={t("habits.weeklyReview")} />
          <div className="grid grid-cols-2 gap-x-4 gap-y-5">
            <Stat label={t("habits.tasksDone")} value={tasksDone} sub={t("habits.last7Lower")} />
            <Stat label={t("habits.notesTouched")} value={notesTouched} sub={t("habits.last7Lower")} />
          </div>
        </Card>

        <Card className="flex flex-col lg:col-span-2">
          <CardHeader icon={<ChartLine />} title={t("habits.trend")} />
          {/* Fills the row beside the activity card; the absolute box gives the chart a definite height to measure. */}
          <div className="relative min-h-44 flex-1">
            <div className="absolute inset-0">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trend} margin={{ top: 8, right: 8, bottom: 0, left: -22 }}>
                <defs>
                  <linearGradient id="habit-trend" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="var(--accent)" stopOpacity={0.38} />
                    <stop offset="1" stopColor="var(--accent)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="var(--hairline)" />
                <XAxis dataKey="label" axisLine={false} tickLine={false} tick={AXIS_TICK} interval="preserveStartEnd" minTickGap={36} />
                <YAxis domain={[0, 100]} ticks={[0, 50, 100]} axisLine={false} tickLine={false} tick={AXIS_TICK} />
                <Tooltip cursor={{ stroke: "var(--accent)", strokeOpacity: 0.35, strokeDasharray: "3 4" }} animationDuration={160} content={<ChartTooltip formatValue={(v) => `${v}%`} />} />
                {trendAverage !== null && <ReferenceLine y={trendAverage} stroke="var(--fg-subtle)" strokeOpacity={0.5} strokeDasharray="2 5" ifOverflow="extendDomain" />}
                <Area
                  type="monotone"
                  dataKey="rate"
                  name={t("habits.completion")}
                  connectNulls={false}
                  stroke="var(--accent)"
                  strokeWidth={2.4}
                  fill="url(#habit-trend)"
                  dot={<TrendDot />}
                  activeDot={ACTIVE_DOT}
                />
              </AreaChart>
            </ResponsiveContainer>
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader icon={<GridFour />} title={t("habits.activity", { n: ACTIVITY_WEEKS })} />
          <div className="mb-4 grid gap-3">
            <Stat icon={<Flame weight="duotone" />} label={t("habits.currentStreak")} value={current?.n ?? 0} sub={streakSub(current)} wrapSub />
            <Stat icon={<Trophy weight="duotone" />} label={t("habits.bestStreak")} value={best?.n ?? 0} sub={streakSub(best)} wrapSub />
            <Stat icon={<ChartLine weight="duotone" />} label={t("habits.rate30Label")} value={`${Math.round(rate30 * 100)}%`} sub={t("habits.last30Lower")} />
          </div>
          <ActivityHeatmap habits={habits} today={today} />
        </Card>

        {habits.length > 0 && (
          <Card className="lg:col-span-3">
            <CardHeader icon={<Flame />} title={t("habits.history", { n: WEEKS })} />
            <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
              {habits.map((h) => (
                <div key={h.id} className="min-w-0">
                  <p className="mb-2 flex items-center gap-2 text-[13.5px] font-medium">
                    <HabitIcon value={h.emoji} className="size-4 text-accent-text" />
                    <span className="truncate">{h.name}</span>
                  </p>
                  <Heatmap habit={h} today={today} />
                </div>
              ))}
            </div>
          </Card>
        )}
      </Stagger>

      <div className="mt-8 mb-4 flex items-center justify-between gap-3">
        <h2 className="text-xl font-semibold tracking-tight">{t("goals.heading")}</h2>
        <Button onClick={() => setGoalDialog({})}>
          <Plus />
          {t("goals.new")}
        </Button>
      </div>
      {goals.length === 0 ? (
        <Card>
          <EmptyState icon={<Trophy />} title={t("goals.empty")} hint={t("goals.emptyHint")} />
        </Card>
      ) : (
        <>
          <div className="grid items-start gap-6 md:grid-cols-2">
            {goals.filter((g) => !g.sinking).map((g) => <GoalCardAny key={g.id} goal={g} today={today} onEdit={() => setGoalDialog({ goal: g })} />)}
          </div>
          {goals.some((g) => g.sinking) && (
            <>
              <h3 className="mt-6 mb-3 flex items-center gap-2 text-[15px] font-semibold tracking-tight"><PiggyBank className="size-4 text-accent-text" /> {t("goals.sinkingHeading")}</h3>
              <div className="grid items-start gap-4 md:grid-cols-2" data-testid="sinking-goals">
                {goals.filter((g) => g.sinking).map((g) => <GoalCardAny key={g.id} goal={g} today={today} onEdit={() => setGoalDialog({ goal: g })} />)}
              </div>
            </>
          )}
        </>
      )}

      {habitDialog && <HabitDialog key={habitDialog.habit?.id ?? "new"} habit={habitDialog.habit} onClose={() => setHabitDialog(null)} />}
      {goalDialog && <GoalDialog key={goalDialog.goal?.id ?? "new"} goal={goalDialog.goal} onClose={() => setGoalDialog(null)} />}
    </Page>
  );
}
