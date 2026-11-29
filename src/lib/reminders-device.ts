"use client";

import { create } from "zustand";
import { addDays, dayKey } from "./dates";
import { translate } from "./i18n";
import { DEFAULT_REMINDERS, dueMeetingReminders, dueTaskReminders, isDailyReminderDue, meetingReminderKey, reminderContent, taskReminderKey, validReminderTime, type ReminderContent, type ReminderPreferences } from "./reminders";
import { useStore } from "./store";
import type { Locale } from "./types";
import { pushDeliveredToday, pushOwnsDaily, type PushDigest } from "./web-push/device";

export const REMINDERS_KEY = "personal-os:reminders:v1";

function readPreferences(): ReminderPreferences {
  const raw = localStorage.getItem(REMINDERS_KEY);
  if (!raw) return { ...DEFAULT_REMINDERS };
  let value;
  try { value = JSON.parse(raw); } catch { return { ...DEFAULT_REMINDERS }; }
  return {
    enabled: value?.enabled === true,
    time: typeof value?.time === "string" && validReminderTime(value.time) ? value.time : DEFAULT_REMINDERS.time,
    lastNotified: typeof value?.lastNotified === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.lastNotified) ? value.lastNotified : undefined,
    ...(Array.isArray(value?.notifiedTasks) ? { notifiedTasks: value.notifiedTasks.filter((key: unknown) => typeof key === "string").slice(-200) } : {}),
  };
}

export const useReminders = create<ReminderPreferences>(() => ({ ...DEFAULT_REMINDERS }));

export function refreshReminders(): void {
  try {
    useReminders.setState(readPreferences(), true);
  } catch {
    useReminders.setState({ ...DEFAULT_REMINDERS }, true);
  }
}

export function saveReminderPreferences(patch: Partial<Pick<ReminderPreferences, "enabled" | "time">>): void {
  const next = { ...readPreferences(), ...patch };
  if (!validReminderTime(next.time)) return;
  localStorage.setItem(REMINDERS_KEY, JSON.stringify(next));
  useReminders.setState(next, true);
}

export function remindersSupported(): boolean {
  return typeof window !== "undefined" && window.isSecureContext && "Notification" in window && !!navigator.locks;
}

export function reminderBody(content: ReminderContent, locale: Locale): string {
  const parts: string[] = [];
  if (content.taskCount) parts.push(translate(locale, "reminders.tasks", { count: content.taskCount, titles: content.taskTitles.join(", ") }));
  if (content.habitCount) parts.push(translate(locale, "reminders.habits", { count: content.habitCount, titles: content.habitTitles.join(", ") }));
  if (content.renewalCount) parts.push(translate(locale, "reminders.renewals", { count: content.renewalCount, titles: content.renewalTitles.join(", ") }));
  if (content.birthdayCount) parts.push(translate(locale, "reminders.birthdays", { count: content.birthdayCount, titles: content.birthdayTitles.join(", ") }));
  if (content.invoiceCount) parts.push(translate(locale, "reminders.invoices", { count: content.invoiceCount, titles: content.invoiceTitles.join(", ") }));
  if (content.taxCount) parts.push(translate(locale, "reminders.taxes", { count: content.taxCount, titles: content.taxTitles.map((k) => translate(locale, k)).join(", ") }));
  if (content.docCount) parts.push(translate(locale, "reminders.documents", { count: content.docCount, titles: content.docTitles.join(", ") }));
  if (content.recordCount) parts.push(translate(locale, "reminders.records", { count: content.recordCount, titles: content.recordTitles.join(", ") }));
  if (content.assetCount) parts.push(translate(locale, "reminders.assets", { count: content.assetCount, titles: content.assetTitles.join(", ") }));
  if (content.timeCount) parts.push(translate(locale, "reminders.tracked", { count: content.timeCount, titles: content.timeTitles.join(", ") }));
  if (content.contractCount) parts.push(translate(locale, "reminders.contracts", { count: content.contractCount, titles: content.contractTitles.join(", ") }));
  if (content.meetingCount) parts.push(translate(locale, "reminders.meetings", { count: content.meetingCount, titles: content.meetingTitles.join(", ") }));
  if (content.reachOutCount) parts.push(translate(locale, "reminders.reachOut", { count: content.reachOutCount, titles: content.reachOutTitles.join(", ") }));
  return parts.join("\n");
}

export async function showReminder(body: string, locale: Locale, tag = "personal-os-daily"): Promise<void> {
  const title = translate(locale, "reminders.title");
  const options = { body, tag, data: { url: "/" } };
  if ("serviceWorker" in navigator) {
    const existing = await navigator.serviceWorker.getRegistration();
    if (existing) {
      const registration = await navigator.serviceWorker.ready;
      await registration.showNotification(title, options);
      return;
    }
  }
  const notification = new Notification(title, options);
  notification.onclick = () => { window.focus(); notification.close(); };
}

export async function checkDailyReminder(): Promise<void> {
  if (!remindersSupported() || Notification.permission !== "granted") return;
  await navigator.locks.request(REMINDERS_KEY, async () => {
    const workspace = useStore.getState();
    if (!workspace.hydrated) return;
    const now = new Date();
    const today = dayKey(now);
    const content = reminderContent(workspace.tasks, workspace.habits, today, workspace.budget.subscriptions, workspace.people, workspace.documents, workspace.invoices, workspace.taxYears, workspace.paperwork, workspace.assets, workspace.timeEntries, workspace.settings.runningTimer, workspace.contracts, workspace.meetings);
    const canDeliverDaily = isDailyReminderDue(readPreferences(), today, now, content)
      && !(await pushOwnsDaily(now.getTime())) && !(await pushDeliveredToday(today));
    const prefs = readPreferences();
    const daily = canDeliverDaily && isDailyReminderDue(prefs, today, now, content);
    const timed = dueTaskReminders(prefs, workspace.tasks, today, now);
    const meetings = dueMeetingReminders(prefs, workspace.meetings, now);
    if (!daily && timed.length === 0 && meetings.length === 0) return;
    const next: ReminderPreferences = { ...prefs, ...(daily ? { lastNotified: today } : {}) };
    // Meeting keys embed the UTC instant, task keys the local day — keep both forms of "today".
    const todayUtc = now.toISOString().slice(0, 10);
    if (timed.length || meetings.length) next.notifiedTasks = [...(prefs.notifiedTasks ?? []).filter((key) => key.includes(`@${today}`) || key.includes(`@${todayUtc}`)), ...timed.map(taskReminderKey), ...meetings.map(meetingReminderKey)];
    // Claimed before delivery, so another tab cannot announce the same reminder.
    localStorage.setItem(REMINDERS_KEY, JSON.stringify(next));
    useReminders.setState(next, true);
    const locale = workspace.settings.locale;
    if (timed.length) await showReminder(timed.map((task) => `${task.time} ${task.title}`).join("\n"), locale, `personal-os-task:${taskReminderKey(timed[0])}`);
    if (meetings.length) await showReminder(meetings.map((m) => { const d = new Date(m.startsAt); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")} ${m.title}`; }).join("\n"), locale, `personal-os-meeting:${meetingReminderKey(meetings[0])}`);
    if (daily) await showReminder(reminderBody(content, locale), locale);
  });
}

/** Today's and tomorrow's bare counts for an opted-in closed-app push; no titles leave the device. */
export function pushDigests(now = new Date()): PushDigest[] {
  const workspace = useStore.getState();
  if (!workspace.hydrated) return [];
  const today = dayKey(now);
  return [today, addDays(today, 1)].map((day) => {
    const content = reminderContent(workspace.tasks, workspace.habits, day, [], [], [], [], [], [], [], [], undefined, [], workspace.meetings);
    const cap = (count: number) => Math.min(count, 999);
    return { day, tasks: cap(content.taskCount), habits: cap(content.habitCount), meetings: cap(content.meetingCount) };
  });
}
