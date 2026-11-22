"use client";

import { useEffect } from "react";
import { checkDailyReminder, refreshReminders, REMINDERS_KEY, useReminders } from "@/lib/reminders-device";
import { parsePushState, pushSnapshot, stopPush } from "@/lib/web-push/device";

export function ReminderAgent() {
  useEffect(() => {
    const check = () => { void checkDailyReminder().catch(() => {}); };
    const cleanupPush = () => {
      if (parsePushState(pushSnapshot())?.status === "stopping") void stopPush().catch(() => {});
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === REMINDERS_KEY || event.key === null) refreshReminders();
    };
    refreshReminders();
    const unsubscribe = useReminders.subscribe(check);
    check();
    cleanupPush();
    const interval = setInterval(check, 60_000);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("storage", onStorage);
    window.addEventListener("online", cleanupPush);
    return () => {
      unsubscribe();
      clearInterval(interval);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("online", cleanupPush);
    };
  }, []);
  return null;
}
