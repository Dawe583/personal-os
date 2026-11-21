"use client";

import { useEffect } from "react";
import { checkDailyReminder, refreshReminders, REMINDERS_KEY, useReminders } from "@/lib/reminders-device";

export function ReminderAgent() {
  useEffect(() => {
    const check = () => { void checkDailyReminder().catch(() => {}); };
    const onStorage = (event: StorageEvent) => {
      if (event.key === REMINDERS_KEY || event.key === null) refreshReminders();
    };
    refreshReminders();
    const unsubscribe = useReminders.subscribe(check);
    check();
    const interval = setInterval(check, 60_000);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("storage", onStorage);
    return () => {
      unsubscribe();
      clearInterval(interval);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  return null;
}
