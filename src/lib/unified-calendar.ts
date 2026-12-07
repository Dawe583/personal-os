import { addDays, addMonthsClamped, dayKey, diffDays, isScheduled } from "./dates";
import { sourceProgress } from "./goalProgress";
import type { Budget, DayKey, GoalSource, Habit, ID, Task } from "./types";

/** One row in the unified calendar, regardless of which module owns the source record. */
export const UNIFIED_EVENT_KINDS = ["task", "meeting", "habit", "invoice", "subscription", "document", "goal", "feed"] as const;
export type UnifiedEventKind = (typeof UNIFIED_EVENT_KINDS)[number];

export interface UnifiedCalendarEvent {
  /** Stable within a rendered range; recurring habits/charges include their occurrence day. */
  id: string;
  sourceId: ID;
  kind: UnifiedEventKind;
  date: DayKey;
  /** Local `HH:MM` when the source is timed. */
  time?: string;
  title: string;
  detail?: string;
  href: string;
  done?: boolean;
  cancelled?: boolean;
  amount?: number;
  currency?: string;
  /** Subscribed-calendar color; internal kinds use their module color. */
  color?: string;
}

export interface UnifiedCalendarInput {
  tasks: Task[];
  meetings: { id: ID; title: string; startsAt: string; minutes: number; status: string }[];
  habits: Habit[];
  invoices: { id: ID; number: string; client: string; due: DayKey; amount: number; currency: string; paidOn?: DayKey }[];
  subscriptions: { id: ID; name: string; amount: number; currency: string; cycle: "weekly" | "monthly" | "quarterly" | "yearly"; next: DayKey; cancelled?: boolean }[];
  documents: { id: ID; title: string; kind: string; expires?: DayKey }[];
  goals: { id: ID; title: string; due?: DayKey; unit: string; target: number; current?: number; source?: GoalSource }[];
}

const SUBSCRIPTION_MONTHS = { monthly: 1, quarterly: 3, yearly: 12 } as const;

function subscriptionChargeAt(anchor: DayKey, cycle: UnifiedCalendarInput["subscriptions"][number]["cycle"], n: number): DayKey {
  return cycle === "weekly" ? addDays(anchor, 7 * n) : addMonthsClamped(anchor, SUBSCRIPTION_MONTHS[cycle] * n);
}

/** Every occurrence of an active subscription inside the inclusive day range. */
export function subscriptionChargeDays(subscription: UnifiedCalendarInput["subscriptions"][number], from: DayKey, to: DayKey): DayKey[] {
  if (subscription.cancelled || from > to) return [];
  let n = 0;
  if (subscription.next < from) {
    const days = diffDays(from, subscription.next);
    n = subscription.cycle === "weekly" ? Math.ceil(days / 7) : Math.floor(days / (31 * SUBSCRIPTION_MONTHS[subscription.cycle]));
    while (subscriptionChargeAt(subscription.next, subscription.cycle, n) < from) n++;
    while (n > 0 && subscriptionChargeAt(subscription.next, subscription.cycle, n - 1) >= from) n--;
  }
  const days: DayKey[] = [];
  for (let date = subscriptionChargeAt(subscription.next, subscription.cycle, n); date <= to && days.length < 1000; date = subscriptionChargeAt(subscription.next, subscription.cycle, ++n)) {
    if (date >= from) days.push(date);
  }
  return days;
}

const timed = (date: Date) => `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;

/** Resolve live source-linked goal progress before projecting it; unavailable sources stay incomplete rather than trusting stale manual progress. */
export function resolveUnifiedGoalProgress(goals: UnifiedCalendarInput["goals"], budget: Budget, netWorth: number | null, today: DayKey, fxRates?: Record<string, number>): UnifiedCalendarInput["goals"] {
  return goals.map((goal) => {
    if (!goal.source) return goal;
    const progress = sourceProgress(goal.source, { budget, netWorth, fxRates }, today);
    if (progress === null) {
      const unknown = { ...goal, unit: budget.currency };
      delete unknown.current;
      return unknown;
    }
    return { ...goal, current: progress, unit: budget.currency };
  });
}


/** All-day events first, then local time, module and title. */
export function compareUnifiedEvents(a: UnifiedCalendarEvent, b: UnifiedCalendarEvent): number {
  return a.date.localeCompare(b.date)
    || (a.time ? 1 : 0) - (b.time ? 1 : 0)
    || (a.time ?? "").localeCompare(b.time ?? "")
    || a.kind.localeCompare(b.kind)
    || a.title.localeCompare(b.title);
}

/** Inclusive, sorted projection of every scheduled/deadline-bearing record in `from…to`. */
export function unifiedCalendarEvents(input: UnifiedCalendarInput, from: DayKey, to: DayKey): UnifiedCalendarEvent[] {
  if (from > to) return [];
  const events: UnifiedCalendarEvent[] = [];

  for (const task of input.tasks) {
    if (!task.due || task.due < from || task.due > to) continue;
    events.push({
      id: `task:${task.id}`, sourceId: task.id, kind: "task", date: task.due, time: task.time,
      title: task.title, detail: task.note, href: "/tasks", done: task.status === "done",
    });
  }

  for (const meeting of input.meetings) {
    const start = new Date(meeting.startsAt);
    if (!Number.isFinite(start.getTime())) continue;
    const date = dayKey(start);
    if (date < from || date > to) continue;
    events.push({
      id: `meeting:${meeting.id}`, sourceId: meeting.id, kind: "meeting", date, time: timed(start),
      title: meeting.title, detail: `${meeting.minutes} min`, href: "/meet", done: meeting.status === "done", cancelled: meeting.status === "cancelled",
    });
  }

  for (const habit of input.habits) {
    if (habit.archived) continue;
    for (let date = from; date <= to; date = addDays(date, 1)) {
      if (!isScheduled(habit, date)) continue;
      events.push({
        id: `habit:${habit.id}:${date}`, sourceId: habit.id, kind: "habit", date,
        title: habit.name, href: "/habits", done: habit.log.includes(date),
      });
    }
  }

  for (const invoice of input.invoices) {
    if (invoice.due < from || invoice.due > to) continue;
    events.push({
      id: `invoice:${invoice.id}`, sourceId: invoice.id, kind: "invoice", date: invoice.due,
      title: invoice.client, detail: invoice.number, href: "/invoices", done: !!invoice.paidOn,
      amount: invoice.amount, currency: invoice.currency,
    });
  }

  for (const sub of input.subscriptions) {
    for (const date of subscriptionChargeDays(sub, from, to)) {
      events.push({
        id: `subscription:${sub.id}:${date}`, sourceId: sub.id, kind: "subscription", date,
        title: sub.name, href: "/subscriptions", amount: sub.amount, currency: sub.currency,
      });
    }
  }

  for (const doc of input.documents) {
    if (!doc.expires || doc.expires < from || doc.expires > to) continue;
    events.push({
      id: `document:${doc.id}`, sourceId: doc.id, kind: "document", date: doc.expires,
      title: doc.title, detail: doc.kind, href: "/documents",
    });
  }

  for (const goal of input.goals) {
    if (!goal.due || goal.due < from || goal.due > to) continue;
    events.push({
      id: `goal:${goal.id}`, sourceId: goal.id, kind: "goal", date: goal.due,
      title: goal.title, detail: goal.current === undefined ? undefined : `${goal.current}/${goal.target} ${goal.unit}`.trim(), href: `/goals?goal=${encodeURIComponent(goal.id)}`, done: (goal.current ?? 0) >= goal.target,
    });
  }

  return events.sort(compareUnifiedEvents);
}
