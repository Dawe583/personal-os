"use client";

import { AnimatePresence, motion } from "motion/react";
import { useMemo, useState } from "react";
import { Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import { BookOpen, CaretLeft, CaretRight, ChartBar, CheckSquareOffset, HeartPulse, Smiley, Sparkle, Timer, TrendDown, TrendUp, Wallet } from "@/components/icons";
import { Page } from "@/components/shell/Page";
import { ShellLink } from "@/components/shell/ShellLink";
import { AXIS_TICK, ChartTooltip } from "@/components/ui/charts";
import { AnimatedNumber, Button, Card, CardHeader, Segmented, Stagger, Stat, Textarea } from "@/components/ui/primitives";
import { HabitIcon } from "@/features/habits/HabitIcon";
import { MoodPicker } from "@/features/journal/JournalView";
import { formatMoney, localeTag } from "@/features/finance/format";
import { BASE_CURRENCY } from "@/features/finance/ledger";
import { useNetWorth } from "@/features/finance/useNetWorth";
import { useFocus } from "@/features/focus/state";
import { WellbeingCard } from "@/features/wellbeing/Wellbeing";
import { MAX_DIARY_TEXT } from "@/lib/backup";
import { formatDayMonth, formatMonth, formatNumber, formatShortDay, formatWeekday } from "@/lib/format";
import { useToday } from "@/lib/hooks";
import { plural, useLocale, useT, type TFunction } from "@/lib/i18n";
import { change, headline, mergeReflection, netWorthMove, previousPeriod, REFLECTION_PROMPTS, reflectionBlock, REVIEW_METRICS, reviewPeriod, savedReflection, shiftAnchor, summarize, type ReviewKind, type ReviewMetric, type ReviewPeriod, type ReviewSummary } from "@/lib/review";
import { useStore } from "@/lib/store";
import type { Locale, Mood } from "@/lib/types";
import { cn } from "@/lib/utils";

const METRIC_ICON = { spent: Wallet, tasks: CheckSquareOffset, habits: Sparkle, mood: Smiley, sleep: HeartPulse, time: Timer } as const;
/** Spending is the one number where less is better. */
const LESS_IS_BETTER = new Set<ReviewMetric>(["spent"]);

const duration = (t: TFunction, minutes: number) => (minutes < 60 ? t("reviews.minutes", { m: Math.round(minutes) }) : t("reviews.duration", { h: Math.floor(minutes / 60), m: Math.round(minutes % 60) }));

function formatMetric(metric: ReviewMetric, value: number, locale: Locale, t: TFunction, currency: string) {
  switch (metric) {
    case "spent": return formatMoney(locale, value, currency);
    case "habits": return `${formatNumber(locale, value)} %`;
    case "mood": return `${formatNumber(locale, value, { maximumFractionDigits: 1 })} / 5`;
    case "sleep": return `${formatNumber(locale, value, { maximumFractionDigits: 1 })} h`;
    case "time": return duration(t, value).replace(/ /g, "\u00a0");
    default: return formatNumber(locale, value);
  }
}

function Delta({ metric, current, previous, currency }: { metric: ReviewMetric; current: number | null; previous: number | null; currency: string }) {
  const t = useT();
  const locale = useLocale();
  const c = change(current, previous);
  if (!c || c.diff === 0) return <span className="text-[11.5px] text-fg-subtle">{previous === null ? t("reviews.noEarlier") : t("reviews.was", { value: formatMetric(metric, previous, locale, t, currency) })}</span>;
  const good = (c.diff > 0) !== LESS_IS_BETTER.has(metric);
  const sign = c.diff > 0 ? "+" : "−";
  const abs = Math.abs(c.diff);
  const text = metric === "habits" ? t("reviews.points", { n: `${sign}${formatNumber(locale, abs)}` }) : c.share !== null && metric !== "mood" && metric !== "sleep" ? `${sign}${formatNumber(locale, Math.abs(c.share), { style: "percent", maximumFractionDigits: 0 })}` : `${sign}${formatMetric(metric, abs, locale, t, currency)}`;
  const Icon = c.diff > 0 ? TrendUp : TrendDown;
  return (
    <span className={cn("tabular inline-flex h-[22px] items-center gap-1 rounded-full px-2 text-[11.5px] font-semibold", good ? "bg-success/12 text-success-ink" : "bg-danger/12 text-danger-ink")} title={t("reviews.was", { value: formatMetric(metric, previous!, locale, t, currency) })}>
      <Icon aria-hidden className="size-3.5" />
      {text}
    </span>
  );
}

function Row({ label, value, sub }: { label: string; value: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-2">
      <span className="text-sm text-fg-muted">{label}</span>
      <span className="text-right">
        <span className="tabular text-[15px] font-semibold">{value}</span>
        {sub && <span className="block text-[11.5px] text-fg-subtle">{sub}</span>}
      </span>
    </div>
  );
}

function ModuleCard({ title, icon, href, children }: { title: string; icon: React.ReactNode; href: string; children: React.ReactNode }) {
  const t = useT();
  return (
    <Card>
      <CardHeader icon={icon} title={title} action={<ShellLink href={href} className="text-xs font-medium text-accent-text hover:underline">{t("reviews.open", { name: title })}</ShellLink>} />
      <div className="divide-y divide-hairline">{children}</div>
    </Card>
  );
}

export function ReviewsView() {
  const t = useT();
  const locale = useLocale();
  const today = useToday();
  const weekStartsOn = useStore((s) => s.settings.weekStartsOn);
  const budget = useStore((s) => s.budget);
  const invoices = useStore((s) => s.invoices);
  const tasks = useStore((s) => s.tasks);
  const habits = useStore((s) => s.habits);
  const diary = useStore((s) => s.diary);
  const health = useStore((s) => s.health);
  const timeEntries = useStore((s) => s.timeEntries);
  const focus = useFocus((s) => s.log);
  const netWorth = useNetWorth();
  const [kind, setKind] = useState<ReviewKind>("week");
  const [anchor, setAnchor] = useState(today);
  const [metric, setMetric] = useState<ReviewMetric>("spent");

  const period = useMemo(() => reviewPeriod(kind, anchor, weekStartsOn, today), [kind, anchor, weekStartsOn, today]);
  const prev = useMemo(() => previousPeriod(period, weekStartsOn), [period, weekStartsOn]);
  const [cur, last] = useMemo(() => {
    const data = { budget, invoices, tasks, habits, diary, health, timeEntries };
    return [summarize(data, period.days, focus), summarize(data, prev.days, focus)];
  }, [budget, invoices, tasks, habits, diary, health, timeEntries, focus, period, prev]);
  const points = netWorth.result?.points;
  const worth = points ? netWorthMove(points, period) : null;

  const isCurrent = period.days.at(-1) === today;
  const complete = period.days.at(-1) === period.to;
  const label = kind === "month" ? formatMonth(locale, period.from.slice(0, 7)) : `${formatShortDay(locale, period.from)} – ${formatShortDay(locale, period.to)}`;
  const total = kind === "week" ? 7 : Number(period.to.slice(8));
  const currency = cur.money.currency;
  // Net worth is kept in crowns; show it in the budget's currency when a rate is known, else label it as crowns.
  const rate = currency === BASE_CURRENCY ? 1 : netWorth.fx.rates[currency];
  const worthMoney = (n: number, signed = false) => (rate ? formatMoney(locale, n / rate, currency, signed) : formatMoney(locale, n, BASE_CURRENCY, signed));
  const money = (n: number, c = currency) => formatMoney(locale, n, c);
  const byCurrency = (m: Record<string, number>) => Object.entries(m).map(([c, n]) => money(n, c)).join(" · ") || "—";

  const weightChange = cur.health.weight && Math.round((cur.health.weight.last - cur.health.weight.first) * 10) / 10;
  const count = (n: number, key: "pages" | "workouts" | "sessions" | "checks") => plural(locale, n, [t(`reviews.${key}.one`, { count: n }), t(`reviews.${key}.few`, { count: n }), t(`reviews.${key}.many`, { count: n })]);
  const chart = cur.daily[metric].map((value, i) => ({
    day: period.days[i],
    current: value,
    previous: last.daily[metric][i] ?? null,
  }));

  const periodSwitch = () => <Segmented<ReviewKind> label={t("reviews.kind")} value={kind} onChange={(k) => { setKind(k); setAnchor(today); }} options={[{ value: "week", label: t("reviews.week") }, { value: "month", label: t("reviews.month") }]} />;

  return (
    <Page title={t("nav.reviews")} subtitle={t("reviews.subtitle")} wide actions={<div className="max-sm:hidden">{periodSwitch()}</div>}>
      <Stagger className="flex flex-col gap-6" data-testid="reviews-view">
        <Card strong className="overflow-hidden">
          <div className="mb-4 flex justify-center sm:hidden">{periodSwitch()}</div>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="icon" aria-label={t("reviews.prev")} onClick={() => setAnchor(shiftAnchor(period, -1))}><CaretLeft /></Button>
            <div className="min-w-0 flex-1 text-center">
              <p className="text-xs font-medium text-fg-muted">{t(kind === "week" ? "reviews.weekTitle" : "reviews.monthTitle")}</p>
              <AnimatePresence mode="wait" initial={false}>
                <motion.h2 key={period.from + kind} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.18 }} className="truncate text-[22px] font-semibold tracking-tight max-sm:text-lg" data-testid="review-period">
                  {label}
                </motion.h2>
              </AnimatePresence>
              <p className="text-xs text-fg-subtle">{complete ? t(kind === "week" ? "reviews.vsWeek" : "reviews.vsMonth") : t("reviews.vsPartial", { day: period.days.length, total })}</p>
            </div>
            <Button variant="ghost" size="icon" aria-label={t("reviews.next")} disabled={isCurrent} onClick={() => setAnchor(shiftAnchor(period, 1) > today ? today : shiftAnchor(period, 1))}><CaretRight /></Button>
          </div>
          {!isCurrent && (
            <div className="mt-2 flex justify-center">
              <Button variant="ghost" size="sm" onClick={() => setAnchor(today)}>{t("reviews.current")}</Button>
            </div>
          )}
          <ul className="mt-4 grid grid-cols-2 gap-2 border-t border-hairline pt-4 sm:grid-cols-3 xl:grid-cols-6" aria-label={t("reviews.metrics")}>
            {REVIEW_METRICS.map((m) => {
              const Icon = METRIC_ICON[m];
              const value = headline(cur, m);
              return (
                <li key={m}>
                  <button type="button" aria-pressed={metric === m} onClick={() => setMetric(m)} data-testid={`review-metric-${m}`}
                    className={cn("h-full w-full rounded-xl border p-3 text-left transition hover:bg-fill focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none", metric === m ? "border-accent bg-accent/8" : "border-hairline")}>
                    <Stat className="[&_.module-tile]:max-sm:size-7 [&>div:first-child>p:first-child]:max-sm:line-clamp-2 [&>div:first-child>p:first-child]:max-sm:whitespace-normal" icon={<Icon weight="duotone" />} label={t(`reviews.metric.${m}`)} value={value === null ? "—" : <span className={cn(m === "time" && "whitespace-nowrap text-xl max-sm:text-lg")}><AnimatedNumber value={value} format={(n) => formatMetric(m, m === "mood" || m === "sleep" ? Math.round(n * 10) / 10 : Math.round(n), locale, t, currency)} /></span>} sub={<Delta metric={m} current={value} previous={headline(last, m)} currency={currency} />} />
                  </button>
                </li>
              );
            })}
          </ul>
        </Card>

        <Card>
          <CardHeader icon={<ChartBar />} title={`${t("reviews.trend")} · ${t(`reviews.metric.${metric}`)}`} />
          <div className="h-56 max-sm:h-48" data-testid="review-chart">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chart} margin={{ top: 8, right: 4, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} stroke="var(--hairline)" />
                <XAxis dataKey="day" tick={AXIS_TICK} tickLine={false} axisLine={false} interval={kind === "week" ? 0 : "preserveStartEnd"} tickFormatter={(d: string) => (kind === "week" ? formatWeekday(locale, d, "short") : String(Number(d.slice(8))))} />
                <YAxis tick={AXIS_TICK} tickLine={false} axisLine={false} width={48} domain={metric === "mood" ? [0, 5] : [0, "auto"]} tickFormatter={(v: number) => new Intl.NumberFormat(localeTag(locale), { notation: "compact", maximumFractionDigits: 1 }).format(v)} />
                <Tooltip content={<ChartTooltip formatLabel={(d) => formatDayMonth(locale, d)} formatValue={(v) => formatMetric(metric, v, locale, t, currency)} />} cursor={{ fill: "var(--fill)" }} />
                <Bar dataKey="current" name={t("reviews.thisPeriod")} fill="var(--accent)" radius={[6, 6, 0, 0]} maxBarSize={36} />
                <Line dataKey="previous" name={t("reviews.lastPeriod")} stroke="var(--fg-subtle)" strokeDasharray="4 4" strokeWidth={1.75} dot={false} connectNulls type="monotone" />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-fg-muted">
            <span className="flex items-center gap-1.5"><span className="size-2 rounded-sm bg-accent" />{t("reviews.thisPeriod")}</span>
            <span className="flex items-center gap-1.5"><span className="h-0 w-3 border-t-2 border-dashed border-fg-subtle" />{t("reviews.lastPeriod")}</span>
            <span className="ml-auto text-fg-subtle max-sm:hidden">{t("reviews.trendHint")}</span>
          </div>
        </Card>

        <div className="grid gap-6 lg:grid-cols-2">
          <ModuleCard title={t("reviews.money")} icon={<Wallet />} href="/budget">
            <Row label={t("reviews.income")} value={money(cur.money.income)} sub={t("reviews.was", { value: money(last.money.income) })} />
            <Row label={t("reviews.metric.spent")} value={money(cur.money.spent)} sub={t("reviews.was", { value: money(last.money.spent) })} />
            <Row label={t("reviews.net")} value={<span className={cn(cur.money.net < 0 && "text-danger")}>{money(cur.money.net)}</span>} />
            {cur.money.top.length > 0 && (
              <div className="py-2">
                <p className="mb-2 text-xs text-fg-muted">{t("reviews.topCategories")}</p>
                <ul className="space-y-1.5">
                  {cur.money.top.map((c) => (
                    <li key={c.id} className="text-sm">
                      <div className="flex justify-between gap-2"><span className="truncate">{c.name}</span><span className="tabular text-fg-muted">{money(c.total)}</span></div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-fill"><motion.div className="h-full rounded-full" style={{ background: c.color }} initial={{ width: 0 }} animate={{ width: `${(c.total / cur.money.top[0].total) * 100}%` }} transition={{ duration: 0.5 }} /></div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <Row label={rate ? t("reviews.netWorth") : `${t("reviews.netWorth")} · ${BASE_CURRENCY}`} value={worth ? worthMoney(worth.end) : "—"} sub={worth ? worthMoney(worth.end - worth.start, true) : t("reviews.netWorthNone")} />
            <Row label={`${t("reviews.invoices")} · ${t("reviews.issued")}`} value={byCurrency(cur.invoices.issuedBy)} sub={last.invoices.issued ? t("reviews.was", { value: byCurrency(last.invoices.issuedBy) }) : undefined} />
            <Row label={`${t("reviews.invoices")} · ${t("reviews.paid")}`} value={byCurrency(cur.invoices.paidBy)} sub={cur.invoices.overdue ? t("reviews.overdue", { count: cur.invoices.overdue }) : undefined} />
          </ModuleCard>

          <ModuleCard title={t("reviews.health")} icon={<HeartPulse />} href="/health">
            <Row label={t("reviews.sleepAvg")} value={cur.health.sleep === null ? "—" : `${formatNumber(locale, cur.health.sleep)} h`} sub={last.health.sleep === null ? undefined : t("reviews.was", { value: `${formatNumber(locale, last.health.sleep)} h` })} />
            <Row label={t("reviews.active")} value={duration(t, cur.health.active)} sub={count(cur.health.workouts, "workouts")} />
            <Row label={t("reviews.weight")} value={cur.health.weight ? `${formatNumber(locale, cur.health.weight.last)} kg` : "—"} sub={weightChange ? `${weightChange > 0 ? "+" : "−"}${formatNumber(locale, Math.abs(weightChange))} kg` : undefined} />
          </ModuleCard>

          <ModuleCard title={t("reviews.tasksHabits")} icon={<CheckSquareOffset />} href="/tasks">
            <Row label={t("reviews.metric.tasks")} value={cur.tasks.done} sub={t("reviews.created", { count: cur.tasks.created })} />
            {cur.tasks.titles.length > 0 && (
              <ul className="space-y-1 py-2 text-sm">
                {cur.tasks.titles.map((title, i) => <li key={i} className="flex gap-2 truncate text-fg-muted"><span className="text-success">✓</span><span className="truncate">{title}</span></li>)}
              </ul>
            )}
            <Row label={t("reviews.metric.habits")} value={cur.habits.rate === null ? "—" : `${cur.habits.rate} %`} sub={count(cur.habits.checks, "checks")} />
            {cur.habits.best && <Row label={t("reviews.bestHabit")} value={<span className="inline-flex items-center gap-1.5"><HabitIcon value={cur.habits.best.emoji} className="size-4" />{cur.habits.best.name}</span>} sub={`${cur.habits.best.rate} %`} />}
          </ModuleCard>

          <ModuleCard title={t("reviews.moodTime")} icon={<Smiley />} href="/journal">
            <div className="py-2">
              <div className="flex items-baseline justify-between"><span className="text-sm text-fg-muted">{t("reviews.metric.mood")}</span><span className="text-[11.5px] text-fg-subtle">{count(cur.mood.written, "pages")}</span></div>
              <div className="mt-2 flex gap-1" aria-hidden>
                {cur.daily.mood.map((m, i) => <span key={i} title={period.days[i]} className={cn("h-6 flex-1 rounded-md", m === null ? "bg-fill" : ["", "bg-danger", "bg-warning", "bg-fg-subtle", "bg-accent", "bg-success"][m])} style={m === null ? undefined : { opacity: 0.35 + m * 0.13 }} />)}
              </div>
            </div>
            <Row label={t("reviews.tracked")} value={duration(t, cur.time.tracked)} sub={t("reviews.billable", { duration: duration(t, cur.time.billable) })} />
            <Row label={t("reviews.focus")} value={duration(t, cur.time.focus)} sub={count(cur.time.sessions, "sessions")} />
          </ModuleCard>
        </div>

        <WellbeingCard today={today} period={period.days} />

        <Reflection key={`${kind}-${period.from}`} period={period} summary={cur} title={t(kind === "week" ? "reviews.weekTitle" : "reviews.monthTitle")} currency={currency} />
      </Stagger>
    </Page>
  );
}

function Reflection({ period, summary, title, currency }: { period: ReviewPeriod; summary: ReviewSummary; title: string; currency: string }) {
  const t = useT();
  const locale = useLocale();
  const diary = useStore((s) => s.diary);
  const savedOn = savedReflection(diary, period);
  const day = savedOn ?? period.days.at(-1)!;
  const entry = diary.find((e) => e.date === day);
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [mood, setMood] = useState<Mood | null>(entry?.mood ?? (summary.mood.average ? (Math.round(summary.mood.average) as Mood) : null));
  const prompt = REFLECTION_PROMPTS[step];
  const last = step === REFLECTION_PROMPTS.length - 1;

  const chips = [
    summary.tasks.done > 0 && t("reviews.chip.tasks", { count: summary.tasks.done }),
    ...summary.tasks.titles.slice(0, 2).map((title) => t("reviews.chip.task", { title })),
    summary.habits.best && t("reviews.chip.habit", { name: summary.habits.best.name, rate: summary.habits.best.rate }),
    summary.health.sleep !== null && t("reviews.chip.sleep", { hours: formatNumber(locale, summary.health.sleep) }),
    summary.money.spent > 0 && t("reviews.chip.spent", { amount: formatMoney(locale, summary.money.spent, currency) }),
    summary.time.tracked > 0 && t("reviews.chip.time", { duration: duration(t, summary.time.tracked) }),
  ].filter((c): c is string => !!c);

  const save = () => {
    const sections = REFLECTION_PROMPTS.map((p) => ({ heading: t(`reviews.prompt.${p}`), text: answers[p] ?? "" }));
    if (!mood || !sections.some((s) => s.text.trim())) return toast.error(t("reviews.needAnswer"));
    const text = mergeReflection(entry?.text ?? "", reflectionBlock(title, period, sections), period);
    if (text.length > MAX_DIARY_TEXT) return toast.error(t("reviews.tooLong"));
    useStore.getState().saveDiaryEntry({ date: day, mood, text });
    toast.success(t("reviews.saved"));
  };

  return (
    <Card data-testid="review-reflection">
      <CardHeader icon={<BookOpen />} title={t("reviews.reflect")} action={<span className="text-xs text-fg-subtle">{t("reviews.reflectHint")}</span>} />
      <div className="flex items-center gap-1.5" role="group" aria-label={t("reviews.step", { n: step + 1, total: REFLECTION_PROMPTS.length })}>
        {REFLECTION_PROMPTS.map((p, i) => (
          <button key={p} type="button" aria-label={t("reviews.goTo", { n: i + 1 })} aria-current={i === step ? "step" : undefined} onClick={() => setStep(i)}
            className={cn("h-1.5 flex-1 rounded-full transition-colors", i === step ? "bg-accent" : answers[p]?.trim() ? "bg-accent/45" : "bg-fill-strong")} />
        ))}
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={prompt} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} transition={{ duration: 0.18 }} className="mt-4">
          <p className="text-[11.5px] font-medium text-fg-subtle">{t("reviews.step", { n: step + 1, total: REFLECTION_PROMPTS.length })}</p>
          <label htmlFor={`review-${prompt}`} className="mt-0.5 block text-lg font-semibold tracking-tight">{t(`reviews.prompt.${prompt}`)}</label>
          <Textarea id={`review-${prompt}`} rows={4} className="mt-3" value={answers[prompt] ?? ""} onChange={(e) => setAnswers((a) => ({ ...a, [prompt]: e.target.value }))} />
          {chips.length > 0 && step < 2 && (
            <div className="mt-3">
              <p className="mb-1.5 text-[11.5px] text-fg-subtle">{t("reviews.suggest")}</p>
              <div className="flex flex-wrap gap-1.5">
                {chips.map((chip) => (
                  <button key={chip} type="button" onClick={() => setAnswers((a) => ({ ...a, [prompt]: a[prompt]?.trim() ? `${a[prompt].trimEnd()}\n${chip}` : chip }))}
                    className="max-w-full truncate rounded-full border border-hairline px-2.5 py-1 text-xs text-fg-muted transition-colors hover:border-accent hover:text-fg">
                    + {chip}
                  </button>
                ))}
              </div>
            </div>
          )}
        </motion.div>
      </AnimatePresence>
      {last && (
        <div className="mt-4 border-t border-hairline pt-4">
          <p className="mb-2 text-sm font-medium">{t("reviews.rate")}</p>
          <MoodPicker value={mood} onChange={setMood} />
        </div>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {savedOn && <p className="mr-auto text-xs text-fg-subtle" data-testid="review-saved">{t("reviews.savedOn", { date: formatDayMonth(locale, savedOn) })} <ShellLink href="/journal" className="font-medium text-accent-text hover:underline">{t("reviews.openJournal")}</ShellLink></p>}
        <div className="ml-auto flex gap-2">
          {step > 0 && <Button variant="ghost" onClick={() => setStep(step - 1)}>{t("reviews.back")}</Button>}
          {last ? <Button variant="primary" onClick={save}>{t("reviews.save")}</Button> : <Button variant="primary" onClick={() => setStep(step + 1)}>{t("reviews.nextStep")}</Button>}
        </div>
      </div>
    </Card>
  );
}
