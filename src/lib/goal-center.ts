import { dayKey, diffDays, isScheduled, reviewWindow } from "./dates";
import { sourceProgress } from "./goalProgress";
import type { Budget, DayKey, Goal, Habit, Health, ID, Learning, Milestone, Task } from "./types";

export type GoalPaceStatus = "complete" | "overdue" | "behind" | "onTrack" | "ahead" | "unscheduled";
export type GoalAttentionKind = "overdueGoal" | "behindPace" | "dueSoon" | "missingSource" | "overdueTask" | "habitToday";
export type GoalAttentionSeverity = "high" | "medium" | "low";

export interface GoalAttention {
  kind: GoalAttentionKind;
  severity: GoalAttentionSeverity;
  href: string;
  task?: Task;
  habit?: Habit;
}

export interface GoalNextStep {
  kind: "task" | "habit" | "milestone" | "progress";
  id: ID;
  title: string;
  href: string;
}

export interface GoalPace {
  status: GoalPaceStatus;
  /** Linear progress expected by today when a deadline exists, in the goal's own unit. */
  expected?: number;
  /** Actual divided by expected linear progress; 1 means exactly on pace. */
  ratio?: number;
  daysLeft?: number;
  requiredPerDay?: number;
}

export interface GoalCenterItem {
  goal: Goal;
  /** Resolved live or manual progress; null while a live source cannot resolve. */
  current: number | null;
  progress: number | null;
  pace: GoalPace;
  milestones: { done: number; total: number; next?: Milestone };
  tasks: Task[];
  habits: Habit[];
  attention: GoalAttention[];
  nextStep?: GoalNextStep;
}

export interface GoalCenterMetrics {
  weight?: { current: number; target?: number; deltaToTarget?: number; measuredOn: DayKey };
  books: { finishedThisYear: number; yearlyTarget: number };
  reviewedCards7d: number;
  netWorth?: number | null;
  currency: string;
}

export interface GoalCenterInput {
  goals: Goal[];
  tasks: Task[];
  habits: Habit[];
  budget: Budget;
  health: Health;
  learning: Learning;
  /** Latest crowns-per-unit FX rates used to denominate live financial sources in the Budget currency. */
  fxRates?: Record<string, number>;
  netWorth?: number | null;
  today: DayKey;
}

export interface GoalCenter {
  items: GoalCenterItem[];
  metrics: GoalCenterMetrics;
  summary: { active: number; complete: number; attention: number; dueSoon: number; averageProgress: number | null };
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const goalHref = (goal: Goal) => `/goals?goal=${encodeURIComponent(goal.id)}`;
const taskHref = (task: Task) => `/tasks?task=${encodeURIComponent(task.id)}`;

function paceFor(goal: Goal, current: number | null, today: DayKey): GoalPace {
  if (current !== null && current >= goal.target) return { status: "complete" };
  if (!goal.due) return { status: "unscheduled" };
  const daysLeft = diffDays(goal.due, today);
  if (daysLeft < 0) return { status: "overdue", daysLeft };
  if (current === null) return { status: "unscheduled", daysLeft };
  const started = goal.createdAt ? new Date(goal.createdAt) : undefined;
  const startDay = started && !Number.isNaN(started.getTime()) ? dayKey(started) : today;
  const total = Math.max(1, diffDays(goal.due, startDay));
  const elapsed = Math.max(0, diffDays(today, startDay));
  const expected = goal.target * clamp01(elapsed / total);
  const ratio = expected > 0 ? current / expected : 1;
  const remaining = Math.max(0, goal.target - current);
  return {
    status: ratio < 0.85 ? "behind" : ratio > 1.1 ? "ahead" : "onTrack",
    expected,
    ratio,
    daysLeft,
    requiredPerDay: remaining / Math.max(1, daysLeft + 1),
  };
}

function sortTasks(a: Task, b: Task): number {
  const done = Number(a.status === "done") - Number(b.status === "done");
  if (done) return done;
  const due = (a.due ?? "9999-12-31").localeCompare(b.due ?? "9999-12-31");
  if (due) return due;
  return b.priority - a.priority || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);
}

function attentionRank(severity: GoalAttentionSeverity): number {
  return severity === "high" ? 3 : severity === "medium" ? 2 : 1;
}

function crownRate(currency: string, rates?: Record<string, number>): number | undefined {
  if (currency === "CZK") return 1;
  const rate = rates?.[currency];
  return rate !== undefined && rate > 0 ? rate : undefined;
}

function convertToBudgetCurrency(amount: number, sourceCurrency: string, budgetCurrency: string, rates?: Record<string, number>): number | null {
  if (sourceCurrency === budgetCurrency) return amount;
  const source = crownRate(sourceCurrency, rates);
  const target = crownRate(budgetCurrency, rates);
  return source !== undefined && target !== undefined ? amount * source / target : null;
}

function sourceCurrency(goal: Goal, budget: Budget): string {
  if (goal.source?.kind === "netWorth") return "CZK";
  if (goal.source?.kind === "account") return budget.accounts?.find((account) => account.id === goal.source?.refId)?.currency ?? budget.currency;
  return budget.currency;
}

function itemFor(goal: Goal, input: GoalCenterInput): GoalCenterItem {
  const live = goal.source ? sourceProgress(goal.source, { budget: input.budget, netWorth: input.netWorth }, input.today) : null;
  const converted = live === null || !goal.source ? live : convertToBudgetCurrency(live, sourceCurrency(goal, input.budget), input.budget.currency, input.fxRates);
  const current = goal.source ? converted : goal.current;
  const progress = current === null || goal.target <= 0 ? null : clamp01(current / goal.target);
  const pace = paceFor(goal, current, input.today);
  const tasks = input.tasks.filter((task) => task.goalId === goal.id).sort(sortTasks);
  const habits = input.habits.filter((habit) => habit.goalId === goal.id && !habit.archived);
  const milestonesDone = goal.milestones.filter((milestone) => milestone.done).length;
  const nextMilestone = goal.milestones.find((milestone) => !milestone.done);
  const attention: GoalAttention[] = [];

  if (pace.status === "overdue") attention.push({ kind: "overdueGoal", severity: "high", href: goalHref(goal) });
  else if (pace.status === "behind") attention.push({ kind: "behindPace", severity: "medium", href: goalHref(goal) });
  if (goal.due && pace.status !== "complete" && pace.status !== "overdue" && pace.daysLeft !== undefined && pace.daysLeft <= 14 && (progress ?? 0) < 0.75) {
    attention.push({ kind: "dueSoon", severity: "medium", href: goalHref(goal) });
  }
  if (goal.source && current === null) attention.push({ kind: "missingSource", severity: "high", href: goalHref(goal) });

  const overdueTask = tasks.find((task) => task.status !== "done" && task.due && task.due < input.today);
  if (overdueTask) attention.push({ kind: "overdueTask", severity: "high", href: taskHref(overdueTask), task: overdueTask });
  const habitToday = habits.find((habit) => isScheduled(habit, input.today) && !habit.log.includes(input.today));
  if (habitToday) attention.push({ kind: "habitToday", severity: "low", href: "/habits", habit: habitToday });

  const openTasks = tasks.filter((task) => task.status !== "done");
  const nextTask = overdueTask ?? openTasks.find((task) => task.due && task.due <= input.today) ?? openTasks[0];
  const nextStep: GoalNextStep | undefined = nextTask
    ? { kind: "task", id: nextTask.id, title: nextTask.title, href: taskHref(nextTask) }
    : habitToday
      ? { kind: "habit", id: habitToday.id, title: habitToday.name, href: "/habits" }
      : nextMilestone
        ? { kind: "milestone", id: nextMilestone.id, title: nextMilestone.title, href: goalHref(goal) }
        : pace.status !== "complete" && !goal.source
          ? { kind: "progress", id: goal.id, title: goal.title, href: goalHref(goal) }
          : undefined;

  return {
    goal,
    current,
    progress,
    pace,
    milestones: { done: milestonesDone, total: goal.milestones.length, next: nextMilestone },
    tasks,
    habits,
    attention,
    nextStep,
  };
}

function metricsFor(input: GoalCenterInput): GoalCenterMetrics {
  const weightDay = [...input.health.days]
    .filter((day) => typeof day.weight === "number" && day.date <= input.today)
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  const year = input.today.slice(0, 4);
  return {
    ...(weightDay?.weight !== undefined
      ? {
          weight: {
            current: weightDay.weight,
            ...(input.health.goals.weight !== undefined ? { target: input.health.goals.weight, deltaToTarget: Math.round((weightDay.weight - input.health.goals.weight) * 10) / 10 } : {}),
            measuredOn: weightDay.date,
          },
        }
      : {}),
    books: {
      finishedThisYear: input.learning.books.filter((book) => book.status === "done" && book.finishedOn?.startsWith(year)).length,
      yearlyTarget: input.learning.yearlyBooks,
    },
    reviewedCards7d: reviewWindow(input.today).reduce((sum, day) => sum + (input.learning.reviews[day] ?? 0), 0),
    netWorth: input.netWorth === null || input.netWorth === undefined ? input.netWorth : convertToBudgetCurrency(input.netWorth, "CZK", input.budget.currency, input.fxRates),
    currency: input.budget.currency,
  };
}

export function projectGoalCenter(input: GoalCenterInput): GoalCenter {
  const items = input.goals
    .map((goal) => itemFor(goal, input))
    .sort((a, b) => {
      const rank = (item: GoalCenterItem) => Math.max(0, ...item.attention.map((entry) => attentionRank(entry.severity)));
      const byAttention = rank(b) - rank(a);
      if (byAttention) return byAttention;
      const byDue = (a.goal.due ?? "9999-12-31").localeCompare(b.goal.due ?? "9999-12-31");
      return byDue || a.goal.createdAt.localeCompare(b.goal.createdAt) || a.goal.id.localeCompare(b.goal.id);
    });
  const activeItems = items.filter((item) => item.pace.status !== "complete");
  const progressed = items.map((item) => item.progress).filter((value): value is number => value !== null);
  return {
    items,
    metrics: metricsFor(input),
    summary: {
      active: activeItems.length,
      complete: items.length - activeItems.length,
      attention: items.reduce((sum, item) => sum + item.attention.length, 0),
      dueSoon: activeItems.filter((item) => item.pace.daysLeft !== undefined && item.pace.daysLeft >= 0 && item.pace.daysLeft <= 30).length,
      averageProgress: progressed.length ? progressed.reduce((sum, value) => sum + value, 0) / progressed.length : null,
    },
  };
}
