"use client";

import { ArrowBendUpRight, ArrowRight, CalendarCheck, ChartBar, Flame, Notebook, Plus, Sparkle, Star, Target, Trophy } from "@/components/icons";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Bar, CartesianGrid, Cell, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import { Page } from "@/components/shell/Page";
import { ACTIVE_DOT, AXIS_TICK, ChartTooltip, TrendDot } from "@/components/ui/charts";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuTrigger } from "@/components/ui/overlays";
import { Button, Card, CardHeader, CheckCircleMark, EmptyState, Input, ProgressBar, ProgressRing, Stagger } from "@/components/ui/primitives";
import { MarketsGlance } from "@/features/finance/MarketsGlance";
import { FocusCard } from "@/features/focus/FocusCard";
import { TaskRow } from "@/features/tasks/TaskRow";
import { dailyBrief } from "@/lib/assistant";
import { completionRate, currentStreak, dayKey, dueLabelKind, isScheduled, lastNDays } from "@/lib/dates";
import { completedPerDay, focusTasks, MAX_FOCUS, suggestNext, unfinishedToday } from "@/lib/domain";
import { formatLongDate, formatRelativeTime, formatWeekday } from "@/lib/format";
import { useToday } from "@/lib/hooks";
import { useLocale, useT } from "@/lib/i18n";
import { spring } from "@/lib/motion";
import { useStore } from "@/lib/store";
import { useUI } from "@/lib/ui";
import { cn } from "@/lib/utils";
import { useRollUnfinished } from "./rollover";

function greetingKey(hour: number) {
  return hour < 5 ? "today.greeting.night" : hour < 11 ? "today.greeting.morning" : hour < 18 ? "today.greeting.afternoon" : "today.greeting.evening";
}

export function TodayView() {
  const t = useT();
  const locale = useLocale();
  const today = useToday();
  const tasks = useStore((s) => s.tasks);
  const habits = useStore((s) => s.habits);
  const notes = useStore((s) => s.notes);
  const goals = useStore((s) => s.goals);
  const name = useStore((s) => s.settings.name);
  const { addTask, toggleHabit, toggleFocus } = useStore.getState();
  const { openNote, openCapture, openTask } = useUI.getState();
  const [draft, setDraft] = useState("");
  const rollUnfinished = useRollUnfinished();

  const focus = useMemo(() => focusTasks(tasks, today), [tasks, today]);
  const suggestions = useMemo(() => suggestNext(tasks.filter((x) => x.focus !== today), today, 6), [tasks, today]);
  const agenda = useMemo(
    () =>
      unfinishedToday(tasks, today)
        .sort((a, b) => a.due!.localeCompare(b.due!) || b.priority - a.priority || a.order - b.order),
    [tasks, today],
  );
  const doneToday = useMemo(() => tasks.filter((x) => x.completedAt && dayKey(new Date(x.completedAt)) === today), [tasks, today]);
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
  const weekTotal = week.reduce((n, d) => n + d.count, 0);
  const habitRate = completionRate(habits.filter((h) => !h.archived), lastNDays(7, today));
  const topStreak = Math.max(0, ...habits.map((h) => currentStreak(h, today)));
  const recentNotes = useMemo(() => [...notes].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 4), [notes]);
  const brief = useMemo(() => dailyBrief({ tasks, habits, goals, notes }, today, locale), [tasks, habits, goals, notes, today, locale]);

  const greeting = t(greetingKey(new Date().getHours()));

  return (
    <Page
      title={name ? `${greeting}, ${name}` : greeting}
      subtitle={formatLongDate(locale)}
      actions={<Button variant="primary" onClick={() => openCapture()}><Plus />{t("capture.title")}</Button>}
    >
      <Stagger className="grid gap-5 lg:grid-cols-6">
        <Card className="flex flex-col gap-5 sm:flex-row sm:items-center lg:col-span-6">
          <ProgressRing value={progress} size={88} stroke={6} label={t("today.dayProgress")}>
            <div className="text-center">
              <p className="tabular text-xl font-semibold tracking-tight">{Math.round(progress * 100)}%</p>
              <p className="text-[11px] text-fg-muted">{t("today.ofDay")}</p>
            </div>
          </ProgressRing>
          <div className="min-w-0 flex-1 sm:border-l sm:border-hairline sm:pl-5">
            <p className="text-[15px] leading-relaxed wrap-anywhere text-fg">{brief.headline}</p>
            <div className="mt-4 grid grid-cols-3 gap-3">
              {[
                { icon: <CalendarCheck />, value: `${doneToday.length}/${doneToday.length + planned}`, label: t("today.stat.tasks") },
                { icon: <Target />, value: `${habitsDone}/${todaysHabits.length}`, label: t("today.stat.habits") },
                { icon: <Flame />, value: String(topStreak), label: t("today.stat.streak") },
              ].map((s) => (
                <div key={s.label} className="min-w-0">
                  <p className="flex items-center gap-1.5 text-[11.5px] font-medium text-fg-muted [&_svg]:size-3.5">
                    {s.icon}
                    <span className="truncate">{s.label}</span>
                  </p>
                  <p className="tabular mt-0.5 text-xl font-semibold tracking-tight">{s.value}</p>
                </div>
              ))}
            </div>
          </div>
        </Card>

        <Card className="lg:col-span-3">
          <CardHeader icon={<Star />} title={t("today.top3")} action={<span className="tabular text-xs text-fg-subtle">{focus.length}/{MAX_FOCUS}</span>} />
          <ol className="flex flex-col gap-2">
            <AnimatePresence initial={false} mode="popLayout">
              {focus.map((task, i) => (
                <motion.li key={task.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97 }} className="glass-soft flex items-center gap-2 rounded-2xl pl-3.5">
                  <span className="tabular w-3 text-sm font-semibold text-fg-subtle">{i + 1}</span>
                  <TaskRow task={task} today={today} stacked className="min-w-0 flex-1 hover:bg-transparent" />
                </motion.li>
              ))}
            </AnimatePresence>
            {Array.from({ length: MAX_FOCUS - focus.length }, (_, i) => (
              <li key={`slot-${i}`}>
                <Menu>
                  <MenuTrigger asChild>
                    <button
                      type="button"
                      className="flex h-[52px] w-full items-center gap-3 rounded-2xl border border-dashed border-hairline-strong px-3.5 text-sm text-fg-subtle transition-colors hover:border-accent hover:text-accent-text"
                    >
                      <Plus className="size-4" />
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

        <Card className="lg:col-span-3">
          <CardHeader icon={<CalendarCheck />} title={t("today.agenda")} action={agenda.length > 0 ? <span className="tabular text-xs text-fg-subtle">{agenda.length}</span> : undefined} />
          <div className="-mx-2.5 flex flex-col">
            {agenda.length === 0 && <p className="px-2.5 py-3 text-sm text-fg-muted">{t("today.agendaEmpty")}</p>}
            {agenda.slice(0, 6).map((task) => (
              <TaskRow key={task.id} task={task} today={today} stacked />
            ))}
            {agenda.length > 6 && (
              <Link href="/tasks" className="px-2.5 py-2 text-[13px] font-medium text-accent-text hover:underline">
                {t("today.moreTasks", { n: agenda.length - 6 })}
              </Link>
            )}
          </div>
          <AnimatePresence initial={false}>
            {agenda.length > 0 && (
              <motion.div key="roll" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={spring.gentle} className="overflow-hidden">
                <button
                  type="button"
                  data-testid="roll-unfinished"
                  onClick={() => rollUnfinished(today)}
                  className="mt-2 flex h-10 w-full items-center gap-2.5 rounded-xl border border-dashed border-hairline-strong px-3 text-[13px] font-medium text-fg-muted transition-colors hover:border-accent hover:text-accent-text [&_svg]:size-4 [&_svg]:shrink-0"
                >
                  <ArrowBendUpRight />
                  <span className="min-w-0 flex-1 truncate text-left">{t("today.rollOver")}</span>
                  <span className="tabular text-xs text-fg-subtle">{agenda.length}</span>
                </button>
              </motion.div>
            )}
          </AnimatePresence>
          <form
            className="mt-2 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!draft.trim()) return;
              const task = addTask({ title: draft, due: today });
              setDraft("");
              toast(t("capture.taskSaved"), {
                description: task.title,
                action: {
                  label: t("common.open"),
                  onClick: () => {
                    // Release focus before the modal hides the agenda and toast.
                    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
                    openTask(task.id);
                  },
                },
              });
            }}
          >
            <Input className="min-w-0" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={t("today.addForToday")} aria-label={t("today.addForToday")} />
            <Button type="submit" variant="glass" size="icon" aria-label={t("common.add")} disabled={!draft.trim()}>
              <Plus />
            </Button>
          </form>
        </Card>

        <FocusCard className="lg:col-span-6" />

        <Card className="lg:col-span-2">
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
                      className={cn("group/check flex h-12 w-full items-center gap-3 rounded-2xl px-3 text-left transition-colors", done ? "bg-fill" : "hover:bg-fill")}
                    >
                      <span className="text-xl leading-none">{h.emoji}</span>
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

        <Card className="lg:col-span-4">
          <CardHeader icon={<ChartBar />} title={t("today.week")} />
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="tabular text-3xl font-semibold tracking-tight">{weekTotal}</p>
              <p className="text-xs text-fg-muted">{t("today.weekDone")}</p>
            </div>
            <div className="text-right">
              <p className="tabular text-lg font-semibold tracking-tight">{Math.round(habitRate * 100)}%</p>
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
        </Card>

        <Card className="lg:col-span-3">
          <CardHeader icon={<Sparkle />} title={t("nav.assistant")} />
          <ul className="flex flex-col gap-2 text-[14px] leading-relaxed text-fg-muted">
            {brief.points.slice(0, 4).map((p, i) => (
              <li key={i} className="flex gap-2.5">
                <span className="mt-[9px] size-1 shrink-0 rounded-full bg-fg-subtle" />
                <span className="min-w-0 wrap-anywhere">{p}</span>
              </li>
            ))}
          </ul>
          <Link href="/assistant" className="mt-4 inline-flex items-center gap-1 text-[13px] font-medium text-accent-text hover:underline">
            {t("common.open")}
            <ArrowRight className="size-3.5" />
          </Link>
        </Card>

        <Card className="lg:col-span-3">
          <CardHeader
            icon={<Trophy />}
            title={t("today.goals")}
            action={
              <Link href="/habits" className="text-[13px] font-medium text-accent-text hover:underline">
                {t("common.all")}
              </Link>
            }
          />
          {goals.length === 0 ? (
            <p className="py-3 text-sm text-fg-muted">{t("goals.empty")}</p>
          ) : (
            <ul className="flex flex-col gap-4">
              {goals.slice(0, 3).map((g) => (
                <li key={g.id}>
                  <div className="mb-1.5 flex items-baseline justify-between gap-3">
                    <span className="truncate text-[14.5px] font-medium">{g.title}</span>
                    <span className="tabular shrink-0 text-xs text-fg-muted">
                      {g.current}/{g.target} {g.unit}
                    </span>
                  </div>
                  <ProgressBar value={g.target ? g.current / g.target : 0} color={g.color} />
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="lg:col-span-6">
          <CardHeader
            icon={<Notebook />}
            title={t("today.recentNotes")}
            action={
              <Button size="sm" variant="ghost" onClick={() => openCapture("note")}>
                <Plus />
                {t("capture.note")}
              </Button>
            }
          />
          {recentNotes.length === 0 ? (
            <EmptyState icon={<Notebook />} title={t("notes.empty")} className="py-6" />
          ) : (
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {recentNotes.map((n) => (
                <Link key={n.id} href="/notes" onClick={() => openNote(n.id)} className="glass-soft flex min-h-24 flex-col gap-1 rounded-2xl p-3.5 transition-colors hover:bg-fill">
                  <span className="truncate text-[14.5px] font-medium">{n.title || t("notes.untitled")}</span>
                  <span className="line-clamp-2 flex-1 text-[13px] text-fg-muted">{n.body.replace(/[#>*`\[\]_-]/g, "").trim() || n.url}</span>
                  <span className="text-[11.5px] text-fg-subtle">{formatRelativeTime(locale, n.updatedAt)}</span>
                </Link>
              ))}
            </div>
          )}
        </Card>
        <MarketsGlance className="lg:col-span-6" />
      </Stagger>
    </Page>
  );
}
