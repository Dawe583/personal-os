import { monthOf } from "@/features/budget/budget";
import { currentBalance, envelopeMonth } from "@/features/budget/engine";
import type { Budget, DayKey, Goal, GoalSource } from "./types";

export interface GoalProgressContext {
  budget: Budget;
  /** Latest net worth in the budget currency, when the caller already computes it; null while unknown. */
  netWorth?: number | null;
}

/** Live progress of a source-linked goal, or null while the source has nothing to read (missing ref, unknown net worth). */
export function sourceProgress(source: GoalSource, ctx: GoalProgressContext, today: DayKey): number | null {
  if (source.kind === "netWorth") return ctx.netWorth ?? null;
  if (source.kind === "account") {
    const account = ctx.budget.accounts?.find((a) => a.id === source.refId);
    return account ? currentBalance(account, ctx.budget.transactions) : null;
  }
  const category = ctx.budget.categories.find((c) => c.id === source.refId);
  if (!category) return null;
  // Income categories have no envelope: their progress is everything booked to them so far.
  if (category.income) return ctx.budget.transactions.reduce((sum, t) => sum + (t.categoryId === category.id ? t.amount : 0), 0);
  // A savings category is the envelope itself: what is assigned and unspent, older months included.
  return envelopeMonth(ctx.budget, monthOf(today)).envelopes.find((e) => e.category.id === category.id)?.available ?? 0;
}

/** Monthly contributions still to make before `due`, the current partial month counting as one. */
export function monthsLeft(due: DayKey, today: DayKey): number {
  if (due <= today) return 1;
  let months = (Number(due.slice(0, 4)) - Number(today.slice(0, 4))) * 12 + (Number(due.slice(5, 7)) - Number(today.slice(5, 7)));
  if (Number(due.slice(8, 10)) > Number(today.slice(8, 10))) months += 1;
  return Math.max(1, months);
}

/** What to put aside each month to reach the target on time; null without a deadline. */
export function monthlyNeeded(goal: Pick<Goal, "target" | "due">, current: number, today: DayKey): number | null {
  if (!goal.due) return null;
  const left = goal.target - current;
  return left > 0 ? Math.ceil(left / monthsLeft(goal.due, today)) : 0;
}
