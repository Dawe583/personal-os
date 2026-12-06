"use client";

import { BedIcon, BikeIcon, DumbbellIcon, FootprintsIcon, HeartPulse, Minus, PersonIcon, Plus, Pulse, ScaleIcon, Sparkle, Target, Trash, TrendDown, TrendUp, WavesIcon, type Icon } from "@/components/icons";
import { AnimatePresence, motion } from "motion/react";
import { ShellLink } from "@/components/shell/ShellLink";
import { useState } from "react";
import { Area, Bar, CartesianGrid, Cell, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import { Page } from "@/components/shell/Page";
import { ACTIVE_DOT, AXIS_TICK, ChartTooltip, TrendDot } from "@/components/ui/charts";
import { AnimatedNumber, Button, Card, CardHeader, Field, Input, ProgressBar, ProgressRing, Segmented, Stagger } from "@/components/ui/primitives";

import { CalendarPicker } from "@/components/ui/calendar-picker";
import { formatDue, formatNumber, formatShortDay } from "@/lib/format";
import { useToday } from "@/lib/hooks";
import { useLocale, useT } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import { MAX_WORKOUTS_PER_DAY, WORKOUT_KINDS, type DayKey, type Locale, type Workout, type WorkoutKind } from "@/lib/types";
import { cn } from "@/lib/utils";
import { activeMinutes, activeStreak, averageSleep, healthSeries, minutesByKind, sleepDebt, weightChange } from "./health";

const KIND_ICON: Record<WorkoutKind, Icon> = { run: FootprintsIcon, walk: PersonIcon, ride: BikeIcon, swim: WavesIcon, strength: DumbbellIcon, yoga: HeartPulse, other: Pulse };
const KIND_COLOR: Record<WorkoutKind, string> = { run: "var(--accent)", walk: "var(--success)", ride: "var(--warning)", swim: "#38bdf8", strength: "#a78bfa", yoga: "#f472b6", other: "var(--fg-subtle)" };
const SLEEP_PRESETS = [6, 7, 8, 9];
const MINUTE_PRESETS = [15, 30, 45, 60];
const RANGES = ["7", "30", "90"] as const;
type Metric = "sleep" | "weight" | "activity";

/** `7 h 30 min` from fractional hours. */
function hours(locale: Locale, h: number) {
  const whole = Math.floor(h);
  const min = Math.round((h - whole) * 60);
  return min ? `${whole} h ${min} min` : `${formatNumber(locale, whole)} h`;
}
const kg = (locale: Locale, n: number, sign = false) => `${formatNumber(locale, n, { maximumFractionDigits: 1, minimumFractionDigits: 1, ...(sign ? { signDisplay: "exceptZero" } : {}) })} kg`;

function Overview({ today, onPick }: { today: DayKey; onPick: (metric: Metric) => void }) {
  const t = useT();
  const locale = useLocale();
  const { days, goals } = useStore((s) => s.health);
  const lastNight = days.find((d) => d.date === today)?.sleep ?? null;
  const avg = averageSleep(days, today);
  const debt = sleepDebt(days, today, goals.sleep);
  const minutes = activeMinutes(days, today);
  const streak = activeStreak(days, today);
  const weight = weightChange(days, today);
  const toGoal = weight && goals.weight !== undefined ? Math.round((weight.latest - goals.weight) * 10) / 10 : null;
  const tile = "health-metric";

  return (
    <Stagger className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4" data-testid="health-overview">
      <Card className={`${tile} col-span-2 sm:col-span-1`} role="button" tabIndex={0} onClick={() => onPick("sleep")} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onPick("sleep")}>
        <ProgressRing value={(lastNight ?? 0) / goals.sleep} size={76} stroke={7} color="#818cf8" label={t("health.sleep")}>
          <BedIcon className="size-6 text-[#818cf8]" />
        </ProgressRing>
        <div className="min-w-0">
          <p className="text-xs font-medium text-fg-muted">{t("health.lastNight")}</p>
          <p className="metric-value tabular font-semibold">{lastNight === null ? "—" : hours(locale, lastNight)}</p>
          <p className="truncate text-xs text-fg-subtle">{avg === null ? t("health.goalOf", { goal: hours(locale, goals.sleep) }) : t("health.avg7", { value: hours(locale, avg) })}</p>
          <p className={cn("truncate text-xs", debt > 0 ? "text-warning" : "text-success")}>{debt > 0 ? t("health.debt", { value: hours(locale, debt) }) : t("health.noDebt")}</p>
        </div>
      </Card>
      <Card className={tile} role="button" tabIndex={0} onClick={() => onPick("activity")} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onPick("activity")}>
        <ProgressRing value={goals.activeMinutes ? minutes / goals.activeMinutes : 0} size={76} stroke={7} color="var(--success)" label={t("health.activity")}>
          <Pulse className="size-6 text-success" />
        </ProgressRing>
        <div className="min-w-0">
          <p className="text-xs font-medium text-fg-muted">{t("health.week")}</p>
          <p className="metric-value tabular font-semibold"><AnimatedNumber value={minutes} /> min</p>
          <p className="truncate text-xs text-fg-subtle">{t("health.goalOf", { goal: `${goals.activeMinutes} min` })}</p>
          {streak > 0 && <p className="truncate text-xs text-accent-text">{t("health.streak", { count: String(streak) })}</p>}
        </div>
      </Card>
      <Card className={tile} role="button" tabIndex={0} onClick={() => onPick("weight")} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onPick("weight")}>
        <div className="glass-soft grid size-[76px] shrink-0 place-items-center rounded-full text-warning"><ScaleIcon className="size-7" /></div>
        <div className="min-w-0">
          <p className="text-xs font-medium text-fg-muted">{t("health.weight")}</p>
          <p className="metric-value tabular font-semibold">{weight ? kg(locale, weight.latest) : "—"}</p>
          {!weight && <p className="text-xs text-fg-subtle">{t("health.noWeight")}</p>}
          {weight?.change != null && (
            <p className={cn("flex items-center gap-1 text-xs", weight.change <= 0 ? "text-success" : "text-warning")}>
              {weight.change <= 0 ? <TrendDown className="size-3.5" /> : <TrendUp className="size-3.5" />}
              {t("health.change30", { value: kg(locale, weight.change, true) })}
            </p>
          )}
          {toGoal !== null && toGoal !== 0 && <p className="truncate text-xs text-fg-subtle">{t("health.toGoal", { value: kg(locale, Math.abs(toGoal)) })}</p>}
        </div>
      </Card>
    </Stagger>
  );
}

function WeightField({ date, value }: { date: DayKey; value?: number }) {
  const t = useT();
  const [draft, setDraft] = useState(value === undefined ? "" : String(value));
  const [saved, setSaved] = useState(value);
  // Next preserves this route while importing on a sibling screen. Reflect external
  // changes without remounting the focused field on every manual keystroke.
  if (saved !== value) {
    setSaved(value);
    setDraft(value === undefined ? "" : String(value));
  }
  const commit = (text: string) => {
    const n = Number(text.replace(",", "."));
    if (!text.trim()) useStore.getState().logHealth(date, { weight: null });
    else if (Number.isFinite(n) && n >= 20 && n <= 500) useStore.getState().logHealth(date, { weight: Math.round(n * 10) / 10 });
  };
  const step = (delta: number) => {
    const base = Number(draft.replace(",", ".")) || value || 70;
    const next = String(Math.round((base + delta) * 10) / 10);
    setDraft(next);
    commit(next);
  };
  return (
    <div className="flex items-center gap-2">
      <div className="health-weight-stepper">
        <Button type="button" size="icon" variant="ghost" aria-label={t("health.lighter")} onClick={() => step(-0.1)}><Minus /></Button>
        <Input inputMode="decimal" aria-label={t("health.weightLabel")} value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={(e) => commit(e.target.value)} onKeyDown={(e) => e.key === "Enter" && commit(e.currentTarget.value)} className="health-weight-input tabular w-24 text-center text-lg font-semibold" placeholder="—" />
        <Button type="button" size="icon" variant="ghost" aria-label={t("health.heavier")} onClick={() => step(0.1)}><Plus /></Button>
      </div>
      <span className="text-sm text-fg-muted">{t("health.kg")}</span>
    </div>
  );
}

function DayLog({ date, setDate, today }: { date: DayKey; setDate: (d: DayKey) => void; today: DayKey }) {
  const t = useT();
  const locale = useLocale();
  const day = useStore((s) => s.health.days.find((d) => d.date === date));
  const goal = useStore((s) => s.health.goals.sleep);
  const [kind, setKind] = useState<WorkoutKind>("run");
  const [minutes, setMinutes] = useState(30);
  const sleep = day?.sleep;
  const { logHealth, addWorkout } = useStore.getState();

  const remove = (w: Workout) => {
    useStore.getState().removeWorkout(date, w.id);
    toast(t("health.removed"), { action: { label: t("common.undo"), onClick: () => useStore.getState().restoreWorkout(date, w) } });
  };

  return (
    <Card data-testid="health-log">
      <CardHeader title={`${t("health.log")} · ${formatDue(locale, date, today)}`} icon={<HeartPulse />} action={<CalendarPicker aria-label={t("health.date")} value={date} max={today} onChange={(v) => v && setDate(v)} className="w-40" />} />
      <div className="space-y-6">
        <section>
          <div className="mb-2 flex items-baseline justify-between">
            <p className="flex items-center gap-1.5 text-sm font-medium"><BedIcon className="size-4 text-[#818cf8]" />{t("health.sleep")}</p>
            <p className={cn("tabular text-xl font-semibold", sleep === undefined ? "text-fg-subtle" : sleep >= goal ? "text-success" : "text-fg")}>{sleep === undefined ? "—" : hours(locale, sleep)}</p>
          </div>
          <input
            type="range"
            min={0}
            max={24}
            step={0.25}
            aria-label={t("health.sleptHours")}
            value={sleep ?? goal}
            onChange={(e) => logHealth(date, { sleep: Number(e.target.value) })}
            className={cn("health-sleep-slider w-full", sleep === undefined && "opacity-50")}
            style={{ backgroundImage: `linear-gradient(90deg, #818cf8 ${((sleep ?? goal) / 24) * 100}%, var(--fill-strong) ${((sleep ?? goal) / 24) * 100}%)` }}
          />
          <div className="mt-2 flex flex-wrap gap-1.5">
            {SLEEP_PRESETS.map((h) => (
              <button key={h} type="button" onClick={() => logHealth(date, { sleep: h })} className={cn("rounded-full border px-3 py-1 text-xs transition-colors", sleep === h ? "border-[#818cf8] bg-[#818cf8]/15 text-fg" : "border-separator text-fg-muted hover:text-fg")}>{h} h</button>
            ))}
            {sleep !== undefined && <button type="button" onClick={() => logHealth(date, { sleep: null })} className="rounded-full px-3 py-1 text-xs text-fg-subtle hover:text-danger">{t("health.clear")}</button>}
          </div>
        </section>

        <section>
          <p className="mb-2 flex items-center gap-1.5 text-sm font-medium"><ScaleIcon className="size-4 text-warning" />{t("health.weight")}</p>
          <WeightField key={date} date={date} value={day?.weight} />
        </section>

        <section>
          <p className="mb-2 flex items-center gap-1.5 text-sm font-medium"><Pulse className="size-4 text-success" />{t("health.workouts")}</p>
          <div role="radiogroup" aria-label={t("health.kind")} className="grid grid-cols-4 gap-1.5 sm:grid-cols-7">
            {WORKOUT_KINDS.map((k) => {
              const KindIcon = KIND_ICON[k];
              return (
                <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)} className={cn("flex flex-col items-center gap-1 rounded-xl border px-1 py-2 text-[11px] transition-all", kind === k ? "scale-[1.03] border-transparent text-fg shadow-sm" : "border-separator text-fg-muted hover:text-fg")} style={kind === k ? { background: `color-mix(in oklab, ${KIND_COLOR[k]} 18%, transparent)` } : undefined}>
                  <KindIcon className="size-5" style={{ color: KIND_COLOR[k] }} />
                  {t(`health.kind.${k}`)}
                </button>
              );
            })}
          </div>
          <div className="mt-3 flex flex-wrap items-end gap-2">
            {MINUTE_PRESETS.map((m) => (
              <button key={m} type="button" onClick={() => setMinutes(m)} className={cn("rounded-full border px-3 py-1 text-xs transition-colors", minutes === m ? "border-accent bg-accent/12 text-fg" : "border-separator text-fg-muted hover:text-fg")}>{m} min</button>
            ))}
            <Field label={t("health.minutes")} className="w-24">
              <Input type="number" min={1} max={1440} value={minutes} onChange={(e) => setMinutes(Math.max(0, Math.min(1440, Number(e.target.value) || 0)))} />
            </Field>
            <Button type="button" variant="primary" disabled={minutes < 1 || (day?.workouts.length ?? 0) >= MAX_WORKOUTS_PER_DAY} onClick={() => addWorkout(date, { kind, minutes })}><Plus />{t("health.addWorkout")}</Button>
          </div>
          <ul className="mt-3 space-y-1.5" data-testid="health-workouts">
            <AnimatePresence initial={false}>
              {day?.workouts.map((w) => {
                const KindIcon = KIND_ICON[w.kind];
                return (
                  <motion.li key={w.id} layout initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 12 }} className="group flex items-center gap-3 rounded-xl bg-fill px-3 py-2">
                    <KindIcon className="size-4" style={{ color: KIND_COLOR[w.kind] }} />
                    <span className="flex-1 text-sm">{t(`health.kind.${w.kind}`)}</span>
                    <span className="tabular text-sm font-medium">{w.minutes} min</span>
                    <Button size="icon" variant="ghost" aria-label={t("common.delete")} onClick={() => remove(w)} className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100"><Trash /></Button>
                  </motion.li>
                );
              })}
            </AnimatePresence>
          </ul>
          {!day?.workouts.length && <p className="mt-2 text-xs text-fg-subtle">{t("health.noWorkouts")}</p>}
        </section>
      </div>
    </Card>
  );
}

function Trends({ metric, setMetric, today, date, setDate }: { metric: Metric; setMetric: (m: Metric) => void; today: DayKey; date: DayKey; setDate: (d: DayKey) => void }) {
  const t = useT();
  const locale = useLocale();
  const { days, goals } = useStore((s) => s.health);
  const [range, setRange] = useState<(typeof RANGES)[number]>("30");
  const n = Number(range);
  const series = healthSeries(days, today, n);
  const kinds = minutesByKind(days, today, n);
  const topKind = kinds[0]?.minutes ?? 0;
  const color = metric === "sleep" ? "#818cf8" : metric === "weight" ? "var(--warning)" : "var(--success)";
  const tick = (d: string) => formatShortDay(locale, d);
  const pick = (state: { activeLabel?: string | number } | null) => state?.activeLabel && setDate(String(state.activeLabel));

  return (
    <Card>
      <CardHeader
        title={t("health.trends")}
        action={
          <div className="flex flex-wrap gap-2">
            <Segmented label={t("health.metric")} value={metric} onChange={setMetric} options={[{ value: "sleep", label: t("health.sleep") }, { value: "weight", label: t("health.weight") }, { value: "activity", label: t("health.activity") }]} />
            <Segmented label={t("health.range")} value={range} onChange={setRange} options={RANGES.map((r) => ({ value: r, label: `${r}d`, title: t("health.days", { count: r }) }))} />
          </div>
        }
      />
      <div className="h-64" data-testid="health-chart">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={series} margin={{ top: 8, right: 8, bottom: 0, left: -18 }} onClick={pick} className="cursor-pointer">
            <defs>
              <linearGradient id="health-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor={color} stopOpacity={0.9} />
                <stop offset="1" stopColor={color} stopOpacity={0.25} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke="var(--hairline)" />
            <XAxis dataKey="date" axisLine={false} tickLine={false} tick={AXIS_TICK} tickFormatter={tick} minTickGap={24} />
            <YAxis axisLine={false} tickLine={false} tick={AXIS_TICK} domain={metric === "weight" ? ["dataMin - 1", "dataMax + 1"] : [0, "auto"]} allowDecimals={metric !== "activity"} />
            <Tooltip
              cursor={{ fill: "var(--fill)", radius: 8 }}
              animationDuration={160}
              content={<ChartTooltip formatLabel={(d) => formatDue(locale, d, today)} formatValue={(v, key) => (key === "sleep" ? hours(locale, v) : key === "minutes" ? `${v} min` : kg(locale, v))} />}
            />
            {metric === "sleep" && (
              <>
                <ReferenceLine y={goals.sleep} stroke="#818cf8" strokeDasharray="3 5" strokeOpacity={0.7} label={{ value: t("health.goal"), position: "insideTopRight", fill: "var(--fg-subtle)", fontSize: 11 }} />
                <Bar dataKey="sleep" name={t("health.sleep")} fill="url(#health-fill)" radius={[6, 6, 2, 2]} maxBarSize={22}>
                  {series.map((p) => <Cell key={p.date} fillOpacity={p.date === date ? 1 : p.sleep !== null && p.sleep < goals.sleep ? 0.5 : 0.8} />)}
                </Bar>
              </>
            )}
            {metric === "activity" && (
              <Bar dataKey="minutes" name={t("health.minutes")} fill="url(#health-fill)" radius={[6, 6, 2, 2]} maxBarSize={22}>
                {series.map((p) => <Cell key={p.date} fillOpacity={p.date === date ? 1 : 0.7} />)}
              </Bar>
            )}
            {metric === "weight" && (
              <>
                {goals.weight !== undefined && <ReferenceLine y={goals.weight} stroke="var(--success)" strokeDasharray="3 5" ifOverflow="extendDomain" label={{ value: t("health.goal"), position: "insideTopRight", fill: "var(--fg-subtle)", fontSize: 11 }} />}
                <Area type="monotone" dataKey="trend" name={t("health.trend")} stroke="var(--warning)" strokeWidth={2} fill="url(#health-fill)" fillOpacity={0.25} connectNulls dot={false} activeDot={{ ...ACTIVE_DOT, fill: "var(--warning)" }} />
                <Line type="monotone" dataKey="weight" name={t("health.weight")} stroke="var(--fg-muted)" strokeWidth={0} connectNulls={false} dot={<TrendDot color="var(--warning)" />} activeDot={{ ...ACTIVE_DOT, fill: "var(--warning)" }} />
              </>
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-2 text-xs text-fg-subtle">{t("health.chartHint")}</p>
      {kinds.length > 0 && (
        <div className="mt-5 space-y-2.5">
          <p className="text-xs font-medium text-fg-muted">{t("health.byKind")}</p>
          {kinds.map(({ kind, minutes }) => {
            const KindIcon = KIND_ICON[kind];
            return (
              <div key={kind} className="flex items-center gap-3 text-sm">
                <KindIcon className="size-4 shrink-0" style={{ color: KIND_COLOR[kind] }} />
                <span className="w-24 shrink-0">{t(`health.kind.${kind}`)}</span>
                <ProgressBar label={t(`health.kind.${kind}`)} value={minutes / topKind} color={KIND_COLOR[kind]} />
                <span className="tabular w-16 shrink-0 text-right text-fg-muted">{minutes} min</span>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}

function Goals() {
  const t = useT();
  const goals = useStore((s) => s.health.goals);
  const set = useStore.getState().setHealthGoals;
  const num = (v: string) => Number(v.replace(",", "."));
  return (
    <Card>
      <CardHeader title={t("health.goals")} icon={<Target />} />
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={t("health.goalSleep")}>
          <Input type="number" min={1} max={24} step={0.5} defaultValue={goals.sleep} onBlur={(e) => num(e.target.value) > 0 && num(e.target.value) <= 24 && set({ sleep: num(e.target.value) })} />
        </Field>
        <Field label={t("health.goalMinutes")}>
          <Input type="number" min={0} max={10080} step={10} defaultValue={goals.activeMinutes} onBlur={(e) => Number.isInteger(num(e.target.value)) && num(e.target.value) >= 0 && set({ activeMinutes: num(e.target.value) })} />
        </Field>
        <Field label={t("health.goalWeight")}>
          <Input inputMode="decimal" defaultValue={goals.weight ?? ""} onBlur={(e) => (e.target.value.trim() ? num(e.target.value) >= 20 && num(e.target.value) <= 500 && set({ weight: Math.round(num(e.target.value) * 10) / 10 }) : set({ weight: undefined }))} />
        </Field>
      </div>
    </Card>
  );
}

export function HealthView() {
  const t = useT();
  const today = useToday();
  const [picked, setPicked] = useState<DayKey | null>(null);
  const [metric, setMetric] = useState<Metric>("sleep");
  const date = picked ?? today;
  const setDate = (d: DayKey) => setPicked(d > today ? today : d);
  return (
    <Page title={t("nav.health")} subtitle={t("health.subtitle")} actions={<><ShellLink href="/health/correlations" className="flex items-center gap-1.5 rounded-xl border border-hairline bg-bg-elevated px-4 py-2.5 text-sm font-medium transition-colors hover:bg-fill"><Sparkle className="size-4" />{t("insights.open")}</ShellLink><ShellLink href="/health/import" className="rounded-xl border border-hairline bg-bg-elevated px-4 py-2.5 text-sm font-medium transition-colors hover:bg-fill">{t("healthImport.title")}</ShellLink></>}>
      <Overview today={today} onPick={setMetric} />
      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <DayLog date={date} setDate={setDate} today={today} />
        <div className="space-y-6">
          <Trends metric={metric} setMetric={setMetric} today={today} date={date} setDate={setDate} />
          <Goals />
        </div>
      </div>
    </Page>
  );
}
