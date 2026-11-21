import { payeeKey } from "@/features/budget/budget";
import { addDays, addMonthsClamped, diffDays } from "@/lib/dates";
import type { BillingCycle, DayKey, Subscription, Transaction } from "@/lib/types";

export const BILLING_CYCLES: BillingCycle[] = ["weekly", "monthly", "quarterly", "yearly"];
export const MAX_SUBSCRIPTIONS = 200;
/** Renewals this many days ahead are in the daily reminder. */
export const RENEWAL_NOTICE_DAYS = 3;

const MONTHS: Record<Exclude<BillingCycle, "weekly">, number> = { monthly: 1, quarterly: 3, yearly: 12 };
const PER_MONTH: Record<BillingCycle, number> = { weekly: 52 / 12, monthly: 1, quarterly: 1 / 3, yearly: 1 / 12 };

/** The `n`-th charge after `anchor`, counted from the anchor so the 31st stays the 31st after a short month. */
export function chargeAt(anchor: DayKey, cycle: BillingCycle, n: number): DayKey {
  return cycle === "weekly" ? addDays(anchor, 7 * n) : addMonthsClamped(anchor, MONTHS[cycle] * n);
}

/** Index of the first charge on or after `day`, for a `day` after the anchor. */
function indexFrom(sub: Pick<Subscription, "next" | "cycle">, day: DayKey): number {
  const days = diffDays(day, sub.next);
  let n = sub.cycle === "weekly" ? Math.ceil(days / 7) : Math.floor(days / (31 * MONTHS[sub.cycle]));
  while (chargeAt(sub.next, sub.cycle, n) < day) n++;
  while (chargeAt(sub.next, sub.cycle, n - 1) >= day) n--;
  return n;
}

/** The first charge on or after `today`; nothing is charged before the anchor. */
export function nextCharge(sub: Pick<Subscription, "next" | "cycle">, today: DayKey): DayKey {
  if (sub.next >= today) return sub.next;
  return chargeAt(sub.next, sub.cycle, indexFrom(sub, today));
}

/** The latest charge on or before `today`, if one has happened since the anchor. */
export function lastCharge(sub: Pick<Subscription, "next" | "cycle">, today: DayKey): DayKey | undefined {
  if (sub.next > today) return undefined;
  return chargeAt(sub.next, sub.cycle, indexFrom(sub, addDays(today, 1)) - 1);
}

export const monthlyCost = (sub: Pick<Subscription, "amount" | "cycle">) => sub.amount * PER_MONTH[sub.cycle];

export interface CostTotal {
  currency: string;
  monthly: number;
  yearly: number;
  count: number;
}

/** What the active subscriptions cost per month and per year, one line per currency, the largest first. */
export function costTotals(subs: Subscription[]): CostTotal[] {
  const totals = new Map<string, CostTotal>();
  for (const sub of subs) {
    if (sub.cancelled) continue;
    const total = totals.get(sub.currency) ?? { currency: sub.currency, monthly: 0, yearly: 0, count: 0 };
    total.monthly += monthlyCost(sub);
    total.count++;
    totals.set(sub.currency, total);
  }
  return [...totals.values()]
    .map((t) => ({ ...t, monthly: Math.round(t.monthly * 100) / 100, yearly: Math.round(t.monthly * 1200) / 100 }))
    .sort((a, b) => b.monthly - a.monthly);
}

/** Active subscriptions charging within `days` days from `today`, soonest first. */
export function upcomingCharges(subs: Subscription[], today: DayKey, days: number): { sub: Subscription; date: DayKey }[] {
  const end = addDays(today, days);
  return subs
    .filter((sub) => !sub.cancelled)
    .map((sub) => ({ sub, date: nextCharge(sub, today) }))
    .filter(({ date }) => date <= end)
    .sort((a, b) => a.date.localeCompare(b.date) || a.sub.name.localeCompare(b.sub.name));
}

/** The budget transaction a charge books; `isBooked` finds it again so a charge is booked once. */
export function chargeTransaction(sub: Subscription, date: DayKey, createdAt: string): Omit<Transaction, "id"> {
  return { date, amount: -sub.amount, description: sub.name, ...(sub.categoryId ? { categoryId: sub.categoryId } : {}), subscriptionId: sub.id, createdAt };
}

/** Days a bank may post a charge before or after its renewal date. */
const BANK_POSTING_DAYS = 3;

export function isBooked(sub: Subscription, date: DayKey, transactions: Transaction[]): boolean {
  const payee = payeeKey(sub.name);
  return transactions.some((t) =>
    t.subscriptionId
      ? t.subscriptionId === sub.id && t.date === date
      // A bank-imported charge has no link, so it is matched by amount, payee and a few days' posting delay.
      : t.amount === -sub.amount && !!payee && payeeKey(t.description).includes(payee) && Math.abs(diffDays(t.date, date)) <= BANK_POSTING_DAYS,
  );
}
