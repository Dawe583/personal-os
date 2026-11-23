import { isClockTime, isScheduled } from "./dates";
import { RENEWAL_NOTICE_DAYS, upcomingCharges } from "@/features/subscriptions/subscriptions";
import { dueToReachOut, upcomingBirthdays } from "./people";
import { needsAttention } from "./documents";
import { overdueInvoices } from "./invoices";
import { addDays } from "./dates";
import { ruleFor } from "./taxes/rules";
import { obligations } from "./taxes/calc";
import type { TaxYear } from "./taxes/types";
import { dueSubmissions, expiringProofs, submissionsOf, type PaperworkItem } from "./paperwork";
import type { MessageKey } from "./locales/en";
import type { Invoice, Doc, Contact, DayKey, Habit, Subscription, Task } from "./types";
import { assetExpiries, type Asset } from "./assets";
import { staleUnbilled, type RunningTimer, type TimeEntry } from "./time";
import { contractDeadlines, obligationsDue, type Contract } from "./contracts";
import { meetingsOn, type Meeting } from "./meetings";

export interface ReminderPreferences {
  enabled: boolean;
  time: string;
  lastNotified?: DayKey;
  /** Timed tasks already announced today, as `taskReminderKey`s. */
  notifiedTasks?: string[];
}

export const DEFAULT_REMINDERS: ReminderPreferences = { enabled: false, time: "09:00" };
export const validReminderTime = (time: string): boolean => isClockTime(time);

/** Days ahead an unfiled tax deadline is announced. */
export const TAX_NOTICE_DAYS = 14;

export function reminderContent(tasks: Task[], habits: Habit[], today: DayKey, subscriptions: Subscription[] = [], people: Contact[] = [], documents: Doc[] = [], invoices: Invoice[] = [], taxYears: TaxYear[] = [], paperwork: PaperworkItem[] = [], assets: Asset[] = [], timeEntries: TimeEntry[] = [], runningTimer?: RunningTimer, contracts: Contract[] = [], meetings: Meeting[] = []) {
  const due = tasks.filter((task) => task.status !== "done" && task.due && task.due <= today)
    .sort((a, b) => a.due!.localeCompare(b.due!) || a.order - b.order);
  const renewals = upcomingCharges(subscriptions, today, RENEWAL_NOTICE_DAYS);
  const pending = habits.filter((habit) => !habit.archived && isScheduled(habit, today) && !habit.log.includes(today));
  const reachOut = dueToReachOut(people, today);
  const birthdays = upcomingBirthdays(people, today, 0);
  const docs = needsAttention(documents, today);
  const unpaid = overdueInvoices(invoices, today);
  const horizon = addDays(today, TAX_NOTICE_DAYS);
  const dueTaxes: MessageKey[] = taxYears.flatMap((y) => {
    const rules = ruleFor(y.year);
    return rules ? obligations(rules, y, today).filter((o) => !o.filed && o.date >= today && o.date <= horizon && !o.monthly).map((o) => o.labelKey) : [];
  });
  const dueContracts = obligationsDue({ contracts, people }, today);
  // Renewal notices and term ends matter as much as obligation dates.
  const contractDeadlinesDue = contracts.flatMap((c) => contractDeadlines(c, today).filter((d) => d.kind !== "obligation"));
  const dueRecords = [
    ...dueSubmissions(submissionsOf(paperwork), today).filter((s) => !s.responseDue || s.responseDue <= horizon).map((s) => s.title),
    ...expiringProofs(paperwork, documents, today).map(({ status }) => status.item.label),
  ];
  const staleTime = staleUnbilled(timeEntries, today);
  const staleTimer = !!runningTimer && runningTimer.startedAt.slice(0, 10) < today;
  const byClient = new Map<string, number>();
  for (const e of staleTime) byClient.set(e.clientId ?? "", (byClient.get(e.clientId ?? "") ?? 0) + e.minutes);
  const timeTitles = [
    ...(staleTimer ? ["Timer"] : []),
    ...[...byClient.entries()].map(([client, minutes]) => `${client || "?"}: ${Math.round(minutes / 6) / 10} h`).slice(0, 3),
  ];
  return {
    taskCount: due.length,
    taskTitles: due.slice(0, 3).map((task) => task.title),
    habitCount: pending.length,
    habitTitles: pending.slice(0, 3).map((habit) => habit.name),
    renewalCount: renewals.length,
    renewalTitles: renewals.slice(0, 3).map(({ sub }) => sub.name),
    reachOutCount: reachOut.length,
    reachOutTitles: reachOut.slice(0, 3).map(({ contact }) => contact.name),
    birthdayCount: birthdays.length,
    birthdayTitles: birthdays.slice(0, 3).map(({ contact }) => contact.name),
    docCount: docs.length,
    docTitles: docs.slice(0, 3).map((d) => d.title),
    invoiceCount: unpaid.length,
    invoiceTitles: unpaid.slice(0, 3).map(({ invoice }) => `${invoice.number} ${invoice.client}`),
    taxCount: dueTaxes.length,
    taxTitles: dueTaxes.slice(0, 3),
    recordCount: dueRecords.length,
    recordTitles: dueRecords.slice(0, 3),
    assetCount: assetExpiries(assets, today).length,
    assetTitles: assetExpiries(assets, today).slice(0, 3).map((e) => e.asset.name),
    timeCount: staleTime.length + (staleTimer ? 1 : 0),
    timeTitles,
    contractCount: dueContracts.length + contractDeadlinesDue.length,
    contractTitles: [...dueContracts.map((e) => e.obligation.title), ...contractDeadlinesDue.map((d) => d.title)].slice(0, 3),
    meetingCount: meetingsOn(meetings, today).length,
    meetingTitles: meetingsOn(meetings, today).slice(0, 3).map((m) => m.title),
  };
}

/** Meetings starting within the next `ahead` minutes that were not announced yet — "call with Acme in 1 hour". */
export function dueMeetingReminders(prefs: ReminderPreferences, meetings: Meeting[] | undefined, now: Date, ahead = 60): Meeting[] {
  if (!prefs.enabled || !Number.isFinite(now.getTime())) return [];
  const t = now.getTime();
  return (meetings ?? [])
    .filter((m) => {
      if (m.status === "cancelled" || m.status === "done") return false;
      const start = Date.parse(m.startsAt);
      const inMinutes = (start - t) / 60_000;
      return inMinutes >= 0 && inMinutes <= ahead && !prefs.notifiedTasks?.includes(meetingReminderKey(m));
    })
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}

/** Changes when the meeting moves, so a moved meeting is announced again. */
export const meetingReminderKey = (meeting: Pick<Meeting, "id" | "startsAt">) => `meeting-${meeting.id}@${meeting.startsAt}`;

/** Changes when the task is moved to another day or time, so a moved task is announced again. */
export const taskReminderKey = (task: Pick<Task, "id" | "due" | "time">) => `${task.id}@${task.due}T${task.time}`;

/** Within this many minutes after its time a timed task is still announced; later ones are left to the daily reminder. */
export const TASK_REMINDER_GRACE = 60;

/** Open tasks due today whose time has just come and that were not announced yet. */
export function dueTaskReminders(prefs: ReminderPreferences, tasks: Task[], today: DayKey, now: Date): Task[] {
  if (!prefs.enabled || !Number.isFinite(now.getTime())) return [];
  const minutes = now.getHours() * 60 + now.getMinutes();
  return tasks
    .filter((task) => {
      if (task.status === "done" || task.due !== today || !isClockTime(task.time)) return false;
      const [hour, minute] = task.time.split(":").map(Number);
      const late = minutes - (hour * 60 + minute);
      return late >= 0 && late <= TASK_REMINDER_GRACE && !prefs.notifiedTasks?.includes(taskReminderKey(task));
    })
    .sort((a, b) => a.time!.localeCompare(b.time!));
}

export type ReminderContent = ReturnType<typeof reminderContent>;

export function isDailyReminderDue(prefs: ReminderPreferences, today: DayKey, now: Date, content: ReminderContent): boolean {
  if (!prefs.enabled || prefs.lastNotified === today || !validReminderTime(prefs.time) || !Number.isFinite(now.getTime())) return false;
  const [hour, minute] = prefs.time.split(":").map(Number);
  return now.getHours() * 60 + now.getMinutes() >= hour * 60 + minute && content.taskCount + content.habitCount + content.renewalCount + content.reachOutCount + content.birthdayCount + content.docCount + content.invoiceCount + content.taxCount + content.recordCount + content.assetCount + content.timeCount + content.contractCount > 0;
}
