import { backupAgeDays } from "./auto-backup";
import type { Locale } from "./types";

/** "today", "yesterday", "3 days ago" in the workspace language; undefined when there was never a backup. */
export function backupAgeLabel(locale: Locale, lastAt: number | undefined, now: number = Date.now()): string | undefined {
  const days = backupAgeDays(lastAt, now);
  return days === undefined ? undefined : new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(-days, "day");
}
