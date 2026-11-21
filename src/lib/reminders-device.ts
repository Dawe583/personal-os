"use client";

import { create } from "zustand";
import { dayKey } from "./dates";
import { translate } from "./i18n";
import { DEFAULT_REMINDERS, isDailyReminderDue, reminderContent, validReminderTime, type ReminderContent, type ReminderPreferences } from "./reminders";
import { useStore } from "./store";
import type { Locale } from "./types";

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
  return parts.join("\n");
}

export async function showReminder(body: string, locale: Locale): Promise<void> {
  const title = translate(locale, "reminders.title");
  const options = { body, tag: "personal-os-daily", data: { url: "/" } };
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
    const prefs = readPreferences();
    const content = reminderContent(workspace.tasks, workspace.habits, today);
    if (!isDailyReminderDue(prefs, today, now, content)) return;
    const next = { ...prefs, lastNotified: today };
    localStorage.setItem(REMINDERS_KEY, JSON.stringify(next));
    useReminders.setState(next, true);
    await showReminder(reminderBody(content, workspace.settings.locale), workspace.settings.locale);
  });
}
