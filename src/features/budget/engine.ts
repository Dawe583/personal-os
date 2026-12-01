import { chargeAt } from "@/features/subscriptions/subscriptions";
import { diffDays } from "@/lib/dates";
import type { FioStatement } from "@/lib/fio";
import type { BankAccount, BillingCycle, Budget, BudgetCategory, CategoryRule, DayKey, ID, Subscription, Transaction } from "@/lib/types";
import { monthOf, payeeKey, shiftMonth, suggestCategory } from "./budget";

export const MAX_ACCOUNTS = 20;
export const MAX_RULES = 200;

const round = (n: number) => Math.round(n * 100) / 100;
const fold = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();

/** The category of the first rule whose text appears in the description, ignoring case and accents. */
export function matchRule(rules: CategoryRule[], t: Pick<Transaction, "description" | "amount">): ID | undefined {
  const text = fold(t.description);
  return rules.find((r) => fold(r.match) && text.includes(fold(r.match)) && (!r.direction || (r.direction === "in") === t.amount > 0))?.categoryId;
}

/** A rule first, then the category the same payee got last time. */
export const categorize = (t: Pick<Transaction, "description" | "amount">, rules: CategoryRule[], history: Transaction[]) => matchRule(rules, t) ?? suggestCategory(t.description, history);

/** Uncategorized transactions a rule now files, as id → category. */
export function ruleMatches(transactions: Transaction[], rules: CategoryRule[]): Map<ID, ID> {
  const hits = new Map<ID, ID>();
  for (const t of transactions) {
    const id = !t.categoryId && matchRule(rules, t);
    if (id) hits.set(t.id, id);
  }
  return hits;
}

/** New movements of a Fio download, filed by rules and payee history; a movement already imported is skipped by its bank id. */
export function fioTransactions(statement: FioStatement, accountId: ID, existing: Transaction[], rules: CategoryRule[], createdAt: string): Omit<Transaction, "id">[] {
  const seen = new Set(existing.map((t) => t.bankRef).filter(Boolean));
  return statement.transactions
    .filter((t) => !seen.has(t.bankRef))
    .map((t) => {
      const categoryId = categorize(t, rules, existing);
      return { ...t, accountId, bankCurrency: statement.account.currency, createdAt, ...(categoryId ? { categoryId } : {}) };
    });
}

/** Money on the account before its first recorded movement, so its history adds up to the real balance. */
export const openingBalance = (account: Pick<BankAccount, "id" | "balance" | "balanceOn">, transactions: Pick<Transaction, "accountId" | "date" | "amount">[]) =>
  round(account.balance - transactions.reduce((sum, t) => sum + (t.accountId === account.id && t.date <= account.balanceOn ? t.amount : 0), 0));

/** The real balance today: the bank's figure plus anything recorded on the account after it. */
export const currentBalance = (account: Pick<BankAccount, "id" | "balance" | "balanceOn">, transactions: Pick<Transaction, "accountId" | "date" | "amount">[]) =>
  round(account.balance + transactions.reduce((sum, t) => sum + (t.accountId === account.id && t.date > account.balanceOn ? t.amount : 0), 0));

export interface RecurringSuggestion {
  key: string;
  name: string;
  amount: number;
  cycle: BillingCycle;
  next: DayKey;
  count: number;
  categoryId?: ID;
}

const CYCLE_DAYS: [BillingCycle, number, number][] = [
  ["weekly", 6, 8],
  ["monthly", 26, 35],
  ["quarterly", 84, 98],
  ["yearly", 355, 375],
];

/** A short merchant name: `Nákup: SPOTIFY P1234, Stockholm` → `Spotify`. */
export function payeeName(description: string): string {
  const head = description.replace(/^(nákup|nakup|platba|purchase)\s*:\s*/i, "").split(/[,·]/)[0];
  const words = head.split(/\s+/).filter((w) => w && !/\d/.test(w));
  const name = (words.length ? words : [head.trim()]).slice(0, 3).join(" ");
  return name === name.toUpperCase() ? name.toLowerCase().replace(/(^|\s)\p{L}/gu, (c) => c.toUpperCase()) : name;
}

/**
 * Payments that repeat on a steady cycle with a steady amount and are not a subscription yet.
 * Three charges make a pattern, two for yearly; the last one must be recent enough that it is still running.
 */
export function detectRecurring(budget: Pick<Budget, "transactions" | "subscriptions" | "dismissedRecurring">, today: DayKey): RecurringSuggestion[] {
  const groups = new Map<string, Transaction[]>();
  for (const t of budget.transactions) {
    if (t.amount >= 0 || t.subscriptionId || t.assetId || t.expenseId) continue;
    const key = payeeKey(t.description);
    if (key) groups.set(key, [...(groups.get(key) ?? []), t]);
  }
  const subs = budget.subscriptions.filter((s) => !s.cancelled).map((s) => payeeKey(s.name)).filter(Boolean);
  const dismissed = new Set(budget.dismissedRecurring ?? []);
  const found: RecurringSuggestion[] = [];
  for (const [key, list] of groups) {
    if (dismissed.has(key) || subs.some((s) => key.includes(s) || s.includes(key))) continue;
    const sorted = [...list].sort((a, b) => a.date.localeCompare(b.date));
    const gaps = sorted.slice(1).map((t, i) => diffDays(t.date, sorted[i].date));
    const cycle = CYCLE_DAYS.find(([c, lo, hi]) => sorted.length >= (c === "yearly" ? 2 : 3) && gaps.every((g) => g >= lo && g <= hi));
    if (!cycle) continue;
    const last = sorted[sorted.length - 1];
    const amount = -last.amount;
    if (sorted.some((t) => Math.abs(-t.amount - amount) > amount * 0.1)) continue;
    if (diffDays(today, last.date) > cycle[2] * 1.5) continue;
    let next = chargeAt(last.date, cycle[0], 1);
    while (next < today) next = chargeAt(next, cycle[0], 1);
    found.push({ key, name: payeeName(last.description), amount, cycle: cycle[0], next, count: sorted.length, ...(last.categoryId ? { categoryId: last.categoryId } : {}) });
  }
  return found.sort((a, b) => b.amount - a.amount);
}

export const suggestionToSubscription = (s: RecurringSuggestion, currency: string): Omit<Subscription, "id" | "createdAt"> => ({
  name: s.name, amount: s.amount, currency, cycle: s.cycle, next: s.next, ...(s.categoryId ? { categoryId: s.categoryId } : {}),
});

export interface Envelope {
  category: BudgetCategory;
  /** Left over from earlier months; overspending does not roll over, it comes out of Ready to assign. */
  carried: number;
  assigned: number;
  /** Spent this month, positive. */
  spent: number;
  available: number;
}

export interface EnvelopeMonth {
  month: string;
  /** Money in that has no envelope yet; negative when more was assigned than there is. */
  ready: number;
  /** Money in this month, opening balances included in the first month. */
  income: number;
  assigned: number;
  envelopes: Envelope[];
}

/**
 * YNAB-style envelopes: income and opening balances fill Ready to assign, assigning moves money into an expense
 * category, spending takes it out, and what is left rolls into the next month.
 */
export function envelopeMonth(budget: Budget, month: string): EnvelopeMonth {
  const expense = budget.categories.filter((c) => !c.income);
  const ids = new Set(expense.map((c) => c.id));
  const assignedIn = new Map<string, number>();
  for (const a of budget.allocations ?? []) if (ids.has(a.categoryId)) assignedIn.set(`${a.month}|${a.categoryId}`, (assignedIn.get(`${a.month}|${a.categoryId}`) ?? 0) + a.amount);
  const income = new Map<string, number>();
  const spent = new Map<string, number>();
  /** Spending outside any envelope (uncategorized) comes straight out of Ready to assign. */
  const loose = new Map<string, number>();
  const add = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v);
  for (const t of budget.transactions) {
    const m = monthOf(t.date);
    if (t.categoryId && ids.has(t.categoryId)) add(spent, `${m}|${t.categoryId}`, -t.amount);
    else if (t.amount > 0) add(income, m, t.amount);
    else add(loose, m, -t.amount);
  }
  const months = [...(budget.allocations ?? []).map((a) => a.month), ...budget.transactions.map((t) => monthOf(t.date))].filter((m) => m <= month).sort();
  const first = months[0] ?? month;
  const opening = (budget.accounts ?? []).reduce((sum, a) => sum + openingBalance(a, budget.transactions), 0);
  add(income, first, opening);
  let ready = 0;
  const carry = new Map<ID, number>();
  let result: EnvelopeMonth = { month, ready: 0, income: 0, assigned: 0, envelopes: [] };
  for (let m = first; m <= month; m = shiftMonth(m, 1)) {
    let assignedTotal = 0;
    let overspent = 0;
    const envelopes = expense.map((category) => {
      const carried = carry.get(category.id) ?? 0;
      const assigned = round(assignedIn.get(`${m}|${category.id}`) ?? 0);
      const out = round(spent.get(`${m}|${category.id}`) ?? 0);
      const available = round(carried + assigned - out);
      assignedTotal += assigned;
      if (available < 0) overspent -= available;
      carry.set(category.id, Math.max(0, available));
      return { category, carried, assigned, spent: out, available };
    });
    ready = round(ready + (income.get(m) ?? 0) - assignedTotal - (loose.get(m) ?? 0));
    result = { month: m, ready, income: round(income.get(m) ?? 0), assigned: round(assignedTotal), envelopes };
    // Overspending is covered by next month's Ready to assign, as in YNAB.
    ready = round(ready - overspent);
  }
  return result;
}

/** What to assign to fill an envelope to its monthly target, or last month's amount when it has none. */
export function quickAssign(budget: Budget, month: string): { categoryId: ID; amount: number }[] {
  const now = envelopeMonth(budget, month);
  const prev = envelopeMonth(budget, shiftMonth(month, -1));
  return now.envelopes.flatMap(({ category, assigned, carried }) => {
    const target = category.limit ?? prev.envelopes.find((e) => e.category.id === category.id)?.assigned ?? 0;
    const amount = round(target - carried - assigned);
    return amount > 0 ? [{ categoryId: category.id, amount: round(assigned + amount) }] : [];
  });
}
