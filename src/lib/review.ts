import { addDays, completionRate, dayKey, diffDays, fromDayKey, isScheduled } from "./dates";
import { sessionsOn, type FocusHistory } from "./focus";
import type { AppData, DayKey, Mood } from "./types";

/** Pure rules of the weekly and monthly reviews: one period, its summary across modules and the reflection saved to the journal. */

export type ReviewKind = "week" | "month";

export interface ReviewPeriod {
  kind: ReviewKind;
  from: DayKey;
  /** Last day of the whole period. */
  to: DayKey;
  /** Days counted so far: the whole period once it has ended, otherwise up to today. */
  days: DayKey[];
}

const range = (from: DayKey, to: DayKey) => Array.from({ length: Math.max(0, diffDays(to, from) + 1) }, (_, i) => addDays(from, i));
const monthStart = (day: DayKey, by = 0) => {
  const d = fromDayKey(`${day.slice(0, 7)}-01`);
  return dayKey(new Date(d.getFullYear(), d.getMonth() + by, 1));
};

export function reviewPeriod(kind: ReviewKind, anchor: DayKey, weekStartsOn: 0 | 1, today: DayKey): ReviewPeriod {
  const from = kind === "week" ? addDays(anchor, -((fromDayKey(anchor).getDay() - weekStartsOn + 7) % 7)) : monthStart(anchor);
  const to = kind === "week" ? addDays(from, 6) : addDays(monthStart(anchor, 1), -1);
  return { kind, from, to, days: range(from, to < today ? to : today) };
}

/** A day inside the period `by` periods away. */
export const shiftAnchor = (period: ReviewPeriod, by: number) => (period.kind === "week" ? addDays(period.from, by * 7) : monthStart(period.from, by));

/** The period before, cut to as many days as this one has counted, so a week in progress compares like for like. */
export function previousPeriod(period: ReviewPeriod, weekStartsOn: 0 | 1): ReviewPeriod {
  const prev = reviewPeriod(period.kind, shiftAnchor(period, -1), weekStartsOn, period.from);
  const all = range(prev.from, prev.to);
  const complete = period.days.at(-1) === period.to;
  return { ...prev, days: complete ? all : all.slice(0, period.days.length) };
}

export interface ReviewSummary {
  money: { currency: string; income: number; spent: number; net: number; top: { id: string; name: string; color: string; total: number }[] };
  invoices: { issued: number; paid: number; issuedBy: Record<string, number>; paidBy: Record<string, number>; overdue: number };
  tasks: { done: number; created: number; titles: string[] };
  habits: { rate: number | null; checks: number; best?: { name: string; emoji: string; rate: number } };
  mood: { average: number | null; written: number };
  health: { sleep: number | null; active: number; workouts: number; weight: { first: number; last: number } | null };
  time: { tracked: number; billable: number; focus: number; sessions: number };
  /** One value per counted day for the trend chart; null where nothing was recorded. */
  daily: Record<ReviewMetric, (number | null)[]>;
}

export const REVIEW_METRICS = ["spent", "tasks", "habits", "mood", "sleep", "time"] as const;
export type ReviewMetric = (typeof REVIEW_METRICS)[number];

type ReviewData = Pick<AppData, "budget" | "invoices" | "tasks" | "habits" | "diary" | "health" | "timeEntries">;

const round1 = (n: number) => Math.round(n * 10) / 10;
const add = (to: Record<string, number>, key: string, n: number) => { to[key] = Math.round(((to[key] ?? 0) + n) * 100) / 100; };

export function summarize(data: ReviewData, days: DayKey[], focus: FocusHistory["log"]): ReviewSummary {
  const inPeriod = new Set(days);
  const has = (day: DayKey | undefined) => !!day && inPeriod.has(day);
  const last = days.at(-1) ?? "";
  const byDay = <T,>(f: (day: DayKey, i: number) => T) => days.map((d, i) => f(d, i));

  const transactions = data.budget.transactions.filter((t) => has(t.date));
  const incomeCategories = new Set(data.budget.categories.filter((c) => c.income).map((c) => c.id));
  let income = 0, spent = 0;
  const perCategory = new Map<string, number>();
  const spentOn = new Map<DayKey, number>();
  for (const t of transactions) {
    if (t.amount > 0) income += t.amount;
    else {
      spent -= t.amount;
      spentOn.set(t.date, (spentOn.get(t.date) ?? 0) - t.amount);
      if (t.categoryId && !incomeCategories.has(t.categoryId)) perCategory.set(t.categoryId, (perCategory.get(t.categoryId) ?? 0) - t.amount);
    }
  }
  const top = data.budget.categories.flatMap((c) => (perCategory.get(c.id) ? [{ id: c.id, name: c.name, color: c.color, total: Math.round(perCategory.get(c.id)! * 100) / 100 }] : []))
    .sort((a, b) => b.total - a.total).slice(0, 4);

  const issuedBy: Record<string, number> = {}, paidBy: Record<string, number> = {};
  let issued = 0, paid = 0;
  for (const inv of data.invoices) {
    if (has(inv.issued)) { issued++; add(issuedBy, inv.currency, inv.amount); }
    if (has(inv.paidOn)) { paid++; add(paidBy, inv.currency, inv.amount); }
  }
  const overdue = data.invoices.filter((inv) => inv.issued <= last && inv.due < last && (!inv.paidOn || inv.paidOn > last)).length;

  const completedOn = (t: AppData["tasks"][number]) => (t.status === "done" && t.completedAt ? dayKey(new Date(t.completedAt)) : undefined);
  const done = data.tasks.filter((t) => has(completedOn(t)));
  const created = data.tasks.filter((t) => has(dayKey(new Date(t.createdAt)))).length;

  const habits = data.habits.filter((h) => !h.archived);
  const scheduled = habits.some((h) => days.some((d) => isScheduled(h, d)));
  const ranked = habits.map((h) => ({ h, scheduled: days.some((d) => isScheduled(h, d)), rate: Math.round(completionRate([h], days) * 100) })).filter((x) => x.scheduled).sort((a, b) => b.rate - a.rate);
  const checks = habits.reduce((n, h) => n + h.log.filter(has).length, 0);

  const diary = new Map(data.diary.filter((e) => has(e.date)).map((e) => [e.date, e.mood as Mood]));
  const moods = [...diary.values()];

  const health = new Map(data.health.days.filter((d) => has(d.date)).map((d) => [d.date, d]));
  const sleeps = [...health.values()].flatMap((d) => (d.sleep === undefined ? [] : [d.sleep]));
  const weights = days.flatMap((d) => (health.get(d)?.weight === undefined ? [] : [health.get(d)!.weight!]));
  const workouts = [...health.values()].flatMap((d) => d.workouts);

  const entries = data.timeEntries.filter((e) => has(e.date));
  const trackedOn = new Map<DayKey, number>();
  for (const e of entries) trackedOn.set(e.date, (trackedOn.get(e.date) ?? 0) + e.minutes);
  const focusDays = days.map((d) => sessionsOn({ log: focus }, d));

  return {
    money: { currency: data.budget.currency, income: Math.round(income * 100) / 100, spent: Math.round(spent * 100) / 100, net: Math.round((income - spent) * 100) / 100, top },
    invoices: { issued, paid, issuedBy, paidBy, overdue },
    tasks: { done: done.length, created, titles: done.sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? "")).slice(0, 5).map((t) => t.title) },
    habits: { rate: scheduled ? Math.round(completionRate(habits, days) * 100) : null, checks, ...(ranked[0] ? { best: { name: ranked[0].h.name, emoji: ranked[0].h.emoji, rate: ranked[0].rate } } : {}) },
    mood: { average: moods.length ? round1(moods.reduce((a, b) => a + b, 0) / moods.length) : null, written: moods.length },
    health: {
      sleep: sleeps.length ? round1(sleeps.reduce((a, b) => a + b, 0) / sleeps.length) : null,
      active: workouts.reduce((n, w) => n + w.minutes, 0),
      workouts: workouts.length,
      weight: weights.length ? { first: weights[0], last: weights.at(-1)! } : null,
    },
    time: { tracked: entries.reduce((n, e) => n + e.minutes, 0), billable: entries.reduce((n, e) => n + (e.billable ? e.minutes : 0), 0), focus: focusDays.reduce((n, f) => n + f.minutes, 0), sessions: focusDays.reduce((n, f) => n + f.sessions, 0) },
    daily: {
      spent: byDay((d) => Math.round((spentOn.get(d) ?? 0) * 100) / 100),
      tasks: byDay((d) => done.filter((t) => completedOn(t) === d).length),
      habits: byDay((d) => (habits.some((h) => isScheduled(h, d)) ? Math.round(completionRate(habits, [d]) * 100) : null)),
      mood: byDay((d) => diary.get(d) ?? null),
      sleep: byDay((d) => health.get(d)?.sleep ?? null),
      time: byDay((d, i) => (trackedOn.get(d) ?? 0) + focusDays[i].minutes),
    },
  };
}

/** Headline number per metric, the one the review compares with the previous period. */
export function headline(s: ReviewSummary, metric: ReviewMetric): number | null {
  switch (metric) {
    case "spent": return s.money.spent;
    case "tasks": return s.tasks.done;
    case "habits": return s.habits.rate;
    case "mood": return s.mood.average;
    case "sleep": return s.health.sleep;
    case "time": return s.time.tracked + s.time.focus;
  }
}

/** Change against the previous period; the share is null when there is nothing to compare with. */
export function change(current: number | null, previous: number | null): { diff: number; share: number | null } | null {
  if (current === null || previous === null) return null;
  return { diff: Math.round((current - previous) * 100) / 100, share: previous ? (current - previous) / Math.abs(previous) : null };
}

/** Net worth on the day before the period and on its last counted day. */
export function netWorthMove(points: { date: DayKey; total: number }[], period: Pick<ReviewPeriod, "from" | "days">): { start: number; end: number } | null {
  const end = period.days.at(-1);
  if (!end) return null;
  const before = (day: DayKey) => points.reduce<{ date: DayKey; total: number } | undefined>((found, p) => (p.date <= day ? p : found), undefined);
  const last = before(end);
  if (!last) return null;
  return { start: before(addDays(period.from, -1))?.total ?? 0, end: last.total };
}

export const REFLECTION_PROMPTS = ["wins", "hard", "learned", "next"] as const;
export type ReflectionPrompt = (typeof REFLECTION_PROMPTS)[number];
export const REFLECTION_END = "———";

/** The journal block for one period. Its first line ends with the period dates, which is how a later save finds and replaces it. */
export function reflectionBlock(title: string, period: Pick<ReviewPeriod, "from" | "to">, sections: { heading: string; text: string }[]): string {
  const body = sections.filter((s) => s.text.trim()).map((s) => `${s.heading}\n${s.text.trim()}`);
  return [`${title} · ${period.from} – ${period.to}`, ...body, REFLECTION_END].join("\n\n");
}

/** Today's page with the period's block appended, or replacing the one saved earlier. */
export function mergeReflection(text: string, block: string, period: Pick<ReviewPeriod, "from" | "to">): string {
  const marker = ` · ${period.from} – ${period.to}`;
  const lines = text.split("\n");
  const start = lines.findIndex((l) => l.endsWith(marker));
  if (start >= 0) {
    const end = lines.indexOf(REFLECTION_END, start);
    if (end >= 0) return [...lines.slice(0, start), block, ...lines.slice(end + 1)].join("\n").trim();
  }
  return text.trim() ? `${text.trim()}\n\n${block}` : block;
}

/** Whether the journal already holds this period's reflection, and on which day. */
export function savedReflection(diary: AppData["diary"], period: Pick<ReviewPeriod, "from" | "to">): DayKey | undefined {
  const marker = ` · ${period.from} – ${period.to}`;
  return diary.find((e) => e.text.split("\n").some((l) => l.endsWith(marker)))?.date;
}
