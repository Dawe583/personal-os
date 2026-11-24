"use client";

import { ArrowLeft, BedIcon, CheckSquare, Pulse, Smiley, Sparkle, Target, Timer, X, type Icon } from "@/components/icons";
import { AnimatePresence, motion } from "motion/react";
import { useMemo, useRef, useState } from "react";
import { CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from "recharts";
import { useFocus } from "@/features/focus/state";
import { Page } from "@/components/shell/Page";
import { ShellLink } from "@/components/shell/ShellLink";
import { AXIS_TICK } from "@/components/ui/charts";
import { Badge, Card, CardHeader, ProgressBar, Segmented, Stagger } from "@/components/ui/primitives";
import { correlations, dailyMetrics, MIN_DAYS, type Finding, type MetricId } from "@/lib/correlations";
import { addDays, lastNDays } from "@/lib/dates";
import { formatDue, formatNumber, formatShortDay } from "@/lib/format";
import { useToday } from "@/lib/hooks";
import { useLocale, useT } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import type { DayKey, Locale, Mood } from "@/lib/types";
import { cn } from "@/lib/utils";

const RANGES = ["30", "90", "180"] as const;
type Group = "all" | "high" | "low";
const ICON: Record<MetricId, Icon> = { sleep: BedIcon, exercise: Pulse, mood: Smiley, tasks: CheckSquare, habits: Target, focus: Timer };
const COLOR: Record<MetricId, string> = { sleep: "#818cf8", exercise: "var(--success)", mood: "#f472b6", tasks: "var(--accent)", habits: "var(--warning)", focus: "#38bdf8" };

type T = ReturnType<typeof useT>;

function format(locale: Locale, t: T, metric: MetricId, v: number) {
  const num = (n: number, d = 1) => formatNumber(locale, n, { maximumFractionDigits: d });
  if (metric === "sleep") return `${num(v)} h`;
  if (metric === "exercise" || metric === "focus") return `${Math.round(v)} min`;
  if (metric === "habits") return `${Math.round(v)} %`;
  if (metric === "mood") return Number.isInteger(v) ? t(`journal.mood.${v as Mood}`) : `${num(v)} / 5`;
  return num(v);
}

const label = (t: T, m: MetricId) => t(`insights.metric.${m}`);
const lower = (t: T, m: MetricId) => label(t, m).toLocaleLowerCase();

function badgeOf(t: T, f: Finding): { text: string; color: string } {
  if (f.state === "insufficient") return { text: t("insights.needsData"), color: "var(--fg-subtle)" };
  if (f.state === "flat") return { text: t("insights.flat"), color: "var(--fg-subtle)" };
  if (f.strength === "none") return { text: t("insights.strength.none"), color: "var(--fg-subtle)" };
  if (!f.confident) return { text: t("insights.unsure"), color: "var(--warning)" };
  return { text: t(`insights.strength.${f.strength}`), color: (f.r ?? 0) > 0 ? "var(--success)" : "var(--danger)" };
}

function headline(t: T, f: Finding) {
  const { x, y } = f.pair;
  if (f.state === "insufficient") return t("insights.headline.insufficient", { count: String(f.points.length), min: String(MIN_DAYS), x: lower(t, x), y: lower(t, y) });
  if (f.state === "flat") {
    const flatX = f.points.every((p) => p.x === f.points[0].x);
    return t("insights.headline.flat", { metric: label(t, flatX ? x : y) });
  }
  const direction = t((f.r ?? 0) > 0 ? "insights.more" : "insights.less", { x: lower(t, x), y: lower(t, y) });
  if (f.strength === "none") return t("insights.headline.none", { count: String(f.points.length), x: lower(t, x), y: lower(t, y) });
  if (!f.confident) return t("insights.headline.unsure", { direction, count: String(f.points.length) });
  return t("insights.headline.confident", { strength: t(`insights.strength.${f.strength}`), direction });
}

function PairTitle({ f }: { f: Finding }) {
  const t = useT();
  const X = ICON[f.pair.x];
  const Y = ICON[f.pair.y];
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
      <X aria-hidden weight="duotone" className="size-4 shrink-0" style={{ color: COLOR[f.pair.x] }} />
      <span>{label(t, f.pair.x)}</span>
      <span aria-hidden className="text-fg-subtle">→</span>
      <Y aria-hidden weight="duotone" className="size-4 shrink-0" style={{ color: COLOR[f.pair.y] }} />
      <span>{label(t, f.pair.y)}</span>
      {f.pair.lag > 0 && <span className="text-xs font-normal text-fg-subtle">({t("insights.nightAfter")})</span>}
    </span>
  );
}

/** A bar from the centre: left for a negative r, right for a positive one. */
function Meter({ f }: { f: Finding }) {
  const r = f.r ?? 0;
  const color = badgeOf(useT(), f).color;
  return (
    <div aria-hidden className="relative h-1.5 w-full overflow-hidden rounded-full bg-fill">
      <span className="absolute inset-y-0 left-1/2 w-px bg-hairline-strong" />
      <motion.span className="absolute inset-y-0 rounded-full" style={{ background: color, [r >= 0 ? "left" : "right"]: "50%" }} initial={{ width: 0 }} animate={{ width: `${Math.abs(r) * 50}%` }} transition={{ type: "spring", stiffness: 140, damping: 22 }} />
    </div>
  );
}

function FindingCard({ f, active, onPick }: { f: Finding; active: boolean; onPick: () => void }) {
  const t = useT();
  const badge = badgeOf(t, f);
  return (
    <Card
      role="button"
      tabIndex={0}
      aria-pressed={active}
      data-testid={`correlation-${f.pair.id}`}
      onClick={onPick}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onPick())}
      className={cn("lift flex cursor-pointer flex-col gap-3 p-4 transition-shadow", active && "border-hairline-strong ring-2 ring-(--accent)/40")}
    >
      <div className="flex items-start justify-between gap-2 text-sm font-semibold tracking-[-0.02em]">
        <PairTitle f={f} />
        <Badge color={badge.color} className="shrink-0">{badge.text}</Badge>
      </div>
      <p className="line-clamp-2 text-[13px] text-fg-muted">{headline(t, f)}</p>
      {f.state === "insufficient"
        ? <ProgressBar label={t("insights.daysPaired", { count: String(f.points.length) })} value={f.points.length / MIN_DAYS} color="var(--fg-subtle)" />
        : <Meter f={f} />}
    </Card>
  );
}

function DotTip({ active, payload, f }: { active?: boolean; payload?: readonly { payload?: { date: DayKey; x: number; y: number } }[]; f: Finding }) {
  const t = useT();
  const locale = useLocale();
  const p = payload?.[0]?.payload;
  if (!active || !p) return null;
  return (
    <div className="glass-strong min-w-32 rounded-xl px-3 py-2 text-xs">
      <p className="mb-1 font-medium text-fg-muted">{formatShortDay(locale, p.date)}</p>
      {([["x", p.x], ["y", p.y]] as const).map(([side, v]) => (
        <p key={side} className="tabular flex items-center gap-2 font-medium">
          <span className="size-2 rounded-full" style={{ background: COLOR[f.pair[side]] }} />
          <span className="text-fg-muted">{label(t, f.pair[side])}</span>
          <span className="ml-auto pl-3">{format(locale, t, f.pair[side], v)}</span>
        </p>
      ))}
    </div>
  );
}

function Detail({ f, day, setDay, metrics, today }: { f: Finding; day: DayKey | null; setDay: (d: DayKey | null) => void; metrics: Map<DayKey, Partial<Record<MetricId, number>>>; today: DayKey }) {
  const t = useT();
  const locale = useLocale();
  const [group, setGroup] = useState<Group>("all");
  const { x, y } = f.pair;
  const fx = (v: number) => format(locale, t, x, v);
  const fy = (v: number) => format(locale, t, y, v);
  const inGroup = new Set(group === "all" || !f.split ? f.points.map((p) => p.date) : f.split[group].days);
  const shown = f.points.filter((p) => inGroup.has(p.date)).sort((a, b) => b.date.localeCompare(a.date));
  const xs = f.points.map((p) => p.x);
  const [lo, hi] = [Math.min(...xs), Math.max(...xs)];
  const badge = badgeOf(t, f);
  const highLabel = f.split && (f.split.threshold === 0 ? t("insights.split.any", { x: lower(t, x) }) : t("insights.split.above", { x: lower(t, x), threshold: fx(f.split.threshold) }));

  return (
    <Card strong data-testid="correlation-detail" className="min-w-0">
      <CardHeader title={<PairTitle f={f} />} icon={<Sparkle weight="duotone" />} action={<Badge color={badge.color}>{badge.text}</Badge>} className="mb-3" />
      <p className="text-[17px] leading-snug font-semibold tracking-[-0.02em] text-fg" data-testid="correlation-headline">{headline(t, f)}</p>
      {f.state === "result" && f.r !== null && f.interval && (
        <p className="tabular mt-1.5 text-xs text-fg-subtle">
          {t("insights.stats", { r: formatNumber(locale, f.r, { minimumFractionDigits: 2 }), low: formatNumber(locale, f.interval[0], { minimumFractionDigits: 2 }), high: formatNumber(locale, f.interval[1], { minimumFractionDigits: 2 }), count: String(f.points.length) })}
        </p>
      )}
      {f.split && f.state === "result" && highLabel && (
        <p className="mt-3 rounded-xl bg-fill px-3 py-2 text-[13px] text-fg-muted">{t("insights.split", { high: highLabel, highValue: fy(f.split.high.mean), lowValue: fy(f.split.low.mean) })}</p>
      )}
      {f.state === "insufficient" && <p className="mt-3 rounded-xl bg-fill px-3 py-2 text-[13px] text-fg-muted">{t("insights.howToGet", { x: lower(t, x), y: lower(t, y) })}</p>}

      {f.points.length > 0 && (
        <>
          <div className="mt-4 h-64 sm:h-72 [&_*:focus:not(:focus-visible)]:outline-none" data-testid="correlation-chart">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 8, right: 12, bottom: 4, left: -12 }}>
                <CartesianGrid stroke="var(--hairline)" />
                <XAxis type="number" dataKey="x" name={label(t, x)} axisLine={false} tickLine={false} tick={AXIS_TICK} tickFormatter={fx} domain={["auto", "auto"]} minTickGap={16} />
                <YAxis type="number" dataKey="y" name={label(t, y)} axisLine={false} tickLine={false} tick={AXIS_TICK} tickFormatter={(v: number) => (y === "mood" ? String(v) : fy(v))} domain={["auto", "auto"]} width={56} allowDecimals={y !== "mood" && y !== "tasks"} />
                <Tooltip cursor={{ stroke: "var(--hairline-strong)", strokeDasharray: "3 4" }} animationDuration={160} content={<DotTip f={f} />} />
                {f.fit && lo < hi && <ReferenceLine segment={[{ x: lo, y: f.fit.slope * lo + f.fit.intercept }, { x: hi, y: f.fit.slope * hi + f.fit.intercept }]} stroke={badge.color} strokeWidth={2} strokeDasharray={f.confident ? undefined : "5 5"} ifOverflow="extendDomain" />}
                <Scatter data={f.points} fill={COLOR[x]} className="cursor-pointer" onClick={(p) => { const d = (p as { payload?: { date?: DayKey } }).payload?.date; if (d) setDay(d); }}>
                  {f.points.map((p) => <Cell key={p.date} fillOpacity={p.date === day ? 1 : inGroup.has(p.date) ? 0.7 : 0.15} stroke={p.date === day ? "var(--fg)" : "var(--bg-elevated)"} strokeWidth={p.date === day ? 2 : 1} />)}
                </Scatter>
              </ScatterChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-1 text-xs text-fg-subtle">{t("insights.chartHint")}</p>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-medium text-fg-muted">{t("insights.drill")}</p>
            {f.split && (
              <Segmented
                label={t("insights.drill")}
                value={group}
                onChange={setGroup}
                options={[
                  { value: "all", label: `${t("insights.drillAll")} · ${f.points.length}` },
                  { value: "high", label: `↑ ${f.split.high.days.length}`, title: `${highLabel} · ${f.split.high.days.length}` },
                  { value: "low", label: `↓ ${f.split.low.days.length}`, title: `${t("insights.split.rest")} · ${f.split.low.days.length}` },
                ]}
              />
            )}
          </div>
          <ul className="mt-2 grid max-h-72 grid-cols-1 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2" data-testid="correlation-days">
            {shown.map((p) => (
              <li key={p.date}>
                <button
                  type="button"
                  onClick={() => setDay(p.date === day ? null : p.date)}
                  aria-pressed={p.date === day}
                  className={cn("tabular flex w-full items-center gap-2 rounded-xl border border-hairline px-3 py-2 text-left text-xs transition-colors hover:bg-fill", p.date === day && "border-hairline-strong bg-fill")}
                >
                  <span className="w-16 shrink-0 font-medium text-fg">{formatShortDay(locale, p.date)}</span>
                  <span className="truncate text-fg-muted" style={{ color: COLOR[x] }}>{fx(p.x)}</span>
                  <span aria-hidden className="text-fg-subtle">→</span>
                  <span className="ml-auto truncate font-medium" style={{ color: COLOR[y] }}>{fy(p.y)}</span>
                </button>
              </li>
            ))}
            {!shown.length && <li className="text-xs text-fg-subtle">{t("insights.drillEmpty")}</li>}
          </ul>
        </>
      )}

      <AnimatePresence initial={false}>
        {day && (
          <motion.div key="day" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }} className="glass-soft mt-4 rounded-2xl border border-hairline p-4" data-testid="correlation-day">
            <div className="mb-3 flex items-center justify-between gap-2">
              <p className="text-sm font-semibold">{t("insights.day")} · {formatDue(locale, day, today)}</p>
              <button type="button" aria-label={t("insights.dayClose")} onClick={() => setDay(null)} className="grid size-8 place-items-center rounded-lg text-fg-muted hover:bg-fill"><X className="size-4" /></button>
            </div>
            <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {(Object.keys(ICON) as MetricId[]).map((m) => {
                const MetricIcon = ICON[m];
                const v = metrics.get(day)?.[m];
                return (
                  <div key={m} className={cn("rounded-xl bg-fill px-3 py-2", (m === x || m === y) && "ring-1 ring-hairline-strong")}>
                    <dt className="flex items-center gap-1.5 text-[11px] text-fg-muted"><MetricIcon aria-hidden className="size-3.5" style={{ color: COLOR[m] }} />{label(t, m)}</dt>
                    <dd className={cn("tabular mt-0.5 text-sm font-semibold", v === undefined && "font-normal text-fg-subtle")}>{v === undefined ? t("insights.notLogged") : format(locale, t, m, v)}</dd>
                  </div>
                );
              })}
            </dl>
            {f.pair.lag > 0 && (() => {
              const v = metrics.get(addDays(day, f.pair.lag))?.[y];
              return <p className="mt-2 text-xs text-fg-muted">{label(t, y)} {t("insights.nightAfter")}: <span className="tabular font-medium text-fg">{v === undefined ? t("insights.notLogged") : fy(v)}</span></p>;
            })()}
            <div className="mt-3 flex flex-wrap gap-2 text-xs">
              <ShellLink href="/journal" className="rounded-lg border border-hairline px-3 py-1.5 font-medium hover:bg-fill">{t("insights.openJournal")}</ShellLink>
              <ShellLink href="/health" className="rounded-lg border border-hairline px-3 py-1.5 font-medium hover:bg-fill">{t("insights.openHealth")}</ShellLink>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </Card>
  );
}

export function CorrelationsView() {
  const t = useT();
  const today = useToday();
  const health = useStore((s) => s.health.days);
  const diary = useStore((s) => s.diary);
  const tasks = useStore((s) => s.tasks);
  const habits = useStore((s) => s.habits);
  const focus = useFocus((s) => s.log);
  const [range, setRange] = useState<(typeof RANGES)[number]>("90");
  const [picked, setPicked] = useState<string | null>(null);
  const [day, setDay] = useState<DayKey | null>(null);
  const detail = useRef<HTMLDivElement>(null);
  const n = Number(range);

  const { findings, metrics } = useMemo(() => {
    const src = { health, diary, tasks, habits, focus };
    return { findings: correlations(src, today, n), metrics: new Map(dailyMetrics(src, lastNDays(n + 1, today)).map(({ date, ...m }) => [date, m])) };
  }, [health, diary, tasks, habits, focus, today, n]);
  const current = findings.find((f) => f.pair.id === picked) ?? findings[0];
  const ready = findings.filter((f) => f.state !== "insufficient").length;

  const pick = (id: string) => {
    setPicked(id);
    setDay(null);
    if (window.matchMedia("(max-width: 1023px)").matches) requestAnimationFrame(() => detail.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  return (
    <Page
      title={t("insights.title")}
      subtitle={t("insights.subtitle")}
      actions={
        <>
          <ShellLink href="/health" className="flex items-center gap-1.5 rounded-xl border border-hairline bg-bg-elevated px-4 py-2.5 text-sm font-medium transition-colors hover:bg-fill"><ArrowLeft className="size-4" />{t("insights.back")}</ShellLink>
          <Segmented label={t("insights.range")} value={range} onChange={(r) => { setRange(r); setDay(null); }} options={RANGES.map((r) => ({ value: r, label: `${r}d`, title: t("insights.days", { count: r }) }))} />
        </>
      }
    >
      <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-1" data-testid="correlation-summary">
        <p className="text-sm font-medium text-fg">{t("insights.summary", { ready: String(ready), total: String(findings.length) })}</p>
        <p className="text-xs text-fg-subtle">{t("insights.summaryHint", { min: String(MIN_DAYS) })}</p>
      </div>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
        <Stagger className="grid grid-cols-1 content-start gap-3 sm:grid-cols-2 lg:grid-cols-1 2xl:grid-cols-2" data-testid="correlation-list">
          {findings.map((f) => <FindingCard key={f.pair.id} f={f} active={f.pair.id === current.pair.id} onPick={() => pick(f.pair.id)} />)}
        </Stagger>
        <div ref={detail} className="scroll-mt-4 lg:sticky lg:top-6 lg:self-start">
          <Detail key={`${current.pair.id}-${range}`} f={current} day={day} setDay={setDay} metrics={metrics} today={today} />
          <p className="mt-3 px-1 text-xs text-fg-subtle">{t("insights.caveat")}</p>
        </div>
      </div>
    </Page>
  );
}
