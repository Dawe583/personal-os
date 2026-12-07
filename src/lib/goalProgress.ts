import { monthOf } from "@/features/budget/budget";
import { currentBalance, envelopeMonth } from "@/features/budget/engine";
import type { Budget, DayKey, Goal, GoalSource } from "./types";

export interface GoalProgressContext {
  budget: Budget;
  /** Latest net worth in crowns, when the caller already computes it; null while unknown. */
  netWorth?: number | null;
  /** Latest crowns-per-unit FX rates used to denominate live financial sources in the Budget currency. */
  fxRates?: Record<string, number>;
}

function crownRate(currency: string, rates?: Record<string, number>): number | undefined {
  if (currency === "CZK") return 1;
  const rate = rates?.[currency];
  return rate !== undefined && rate > 0 ? rate : undefined;
}

/** Converts a financial amount into the Budget currency, or null when either side's rate is unavailable. */
export function convertToBudgetCurrency(amount: number, sourceCurrency: string, budgetCurrency: string, rates?: Record<string, number>): number | null {
  if (sourceCurrency === budgetCurrency) return amount;
  const source = crownRate(sourceCurrency, rates);
  const target = crownRate(budgetCurrency, rates);
  if (source === undefined || target === undefined) return null;
  // Supported Budget currencies use cents; cent rounding removes binary conversion noise without inventing precision.
  return Math.round(amount * source / target * 100) / 100;
}

function transactionCurrency(t: Budget["transactions"][number], accounts: Map<string, NonNullable<Budget["accounts"]>[number]>, budgetCurrency: string): string {
  return t.bankCurrency ?? (t.accountId ? accounts.get(t.accountId)?.currency : undefined) ?? budgetCurrency;
}

function accountsById(budget: Budget) {
  return new Map((budget.accounts ?? []).map((account) => [account.id, account]));
}

function categoryTransactions(categoryId: string, budget: Budget) {
  return budget.transactions.filter((t) => t.categoryId === categoryId);
}

/** Whether resolving one live goal needs latest FX rates beyond the Budget currency itself. */
export function goalNeedsFxRates(goal: Pick<Goal, "source">, budget: Budget): boolean {
  if (goal.source?.kind === "account") return (budget.accounts?.find((account) => account.id === goal.source?.refId)?.currency ?? budget.currency) !== budget.currency;
  if (goal.source?.kind !== "budgetCategory") return false;
  const category = budget.categories.find((c) => c.id === goal.source?.refId);
  if (!category?.income) return false;
  const accounts = accountsById(budget);
  return categoryTransactions(category.id, budget).some((t) => transactionCurrency(t, accounts, budget.currency) !== budget.currency);
}

/** Live progress of a source-linked goal in the Budget currency, or null while the source has nothing reliable to read. */
export function sourceProgress(source: GoalSource, ctx: GoalProgressContext, today: DayKey): number | null {
  let amount: number | null = null;
  let currency = ctx.budget.currency;
  if (source.kind === "netWorth") {
    amount = ctx.netWorth ?? null;
    currency = "CZK";
  } else if (source.kind === "account") {
    const account = ctx.budget.accounts?.find((a) => a.id === source.refId);
    amount = account ? currentBalance(account, ctx.budget.transactions) : null;
    currency = account?.currency ?? currency;
  } else {
    const category = ctx.budget.categories.find((c) => c.id === source.refId);
    if (!category) return null;
    if (category.income) {
      // Income categories have no envelope: their progress is everything booked to them so far.
      const accounts = accountsById(ctx.budget);
      let total = 0;
      for (const t of categoryTransactions(category.id, ctx.budget)) {
        const converted = convertToBudgetCurrency(t.amount, transactionCurrency(t, accounts, ctx.budget.currency), ctx.budget.currency, ctx.fxRates);
        if (converted === null) return null;
        total += converted;
      }
      amount = Math.round(total * 100) / 100;
    } else {
      // A savings goal mirrors the envelope it links to, exactly as Budget calculates it.
      amount = envelopeMonth(ctx.budget, monthOf(today)).envelopes.find((e) => e.category.id === category.id)?.available ?? 0;
    }
  }
  return amount === null ? null : convertToBudgetCurrency(amount, currency, ctx.budget.currency, ctx.fxRates);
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
