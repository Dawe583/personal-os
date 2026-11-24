import { addDays, dayKey, diffDays } from "./dates";
import type { DayKey } from "./types";

/** Rules for rolling automatic backups and the "last backup" reminder. Pure, so the device code stays thin. */

export const AUTO_BACKUP_PREFIX = "personal-os-auto-";
/** One encrypted copy per day; older ones are pruned past this many. */
export const AUTO_BACKUP_KEEP = 7;
export const AUTO_BACKUP_EVERY_MS = 24 * 60 * 60 * 1000;
export const NUDGE_AFTER_DAYS = 7;
export const NUDGE_SNOOZE_DAYS = 3;
/** Recent backup times kept for the Settings history strip. */
export const HISTORY_DAYS = 14;

const AUTO_NAME = /^personal-os-auto-\d{4}-\d{2}-\d{2}\.json$/;

export function autoBackupName(now: Date = new Date()): string {
  return `${AUTO_BACKUP_PREFIX}${dayKey(now)}.json`;
}

export function autoBackupDue(lastAutoAt: number | undefined, now: number = Date.now()): boolean {
  return lastAutoAt === undefined || now - lastAutoAt >= AUTO_BACKUP_EVERY_MS || lastAutoAt > now;
}

/** Automatic backup files beyond the newest `keep`; files the user put in the folder are never touched. */
export function staleAutoBackups(names: string[], keep: number = AUTO_BACKUP_KEEP): string[] {
  return names.filter((name) => AUTO_NAME.test(name)).sort().reverse().slice(keep);
}

/** Whole calendar days since the last backup, or undefined when there has never been one. */
export function backupAgeDays(lastAt: number | undefined, now: number = Date.now()): number | undefined {
  return lastAt === undefined ? undefined : Math.max(0, diffDays(dayKey(new Date(now)), dayKey(new Date(lastAt))));
}

export interface NudgeInput {
  lastAt?: number;
  /** When this device first ran Personal OS; a fresh install gets a grace period before the first reminder. */
  firstSeenAt: number;
  snoozedUntil?: number;
  now?: number;
}

export function shouldNudge({ lastAt, firstSeenAt, snoozedUntil, now = Date.now() }: NudgeInput): boolean {
  if (snoozedUntil !== undefined && now < snoozedUntil) return false;
  return (backupAgeDays(lastAt ?? firstSeenAt, now) ?? 0) >= NUDGE_AFTER_DAYS;
}

/** Adds a backup time to the history, newest last, dropping anything older than the strip shows. */
export function recordBackup(history: number[], at: number): number[] {
  const from = at - HISTORY_DAYS * AUTO_BACKUP_EVERY_MS;
  return [...history.filter((t) => t > from && t <= at), at];
}

/** For each of the last `days` calendar days ending today, whether a backup was made that day. */
export function backupDays(history: number[], now: number = Date.now(), days: number = HISTORY_DAYS): { day: DayKey; done: boolean }[] {
  const made = new Set(history.map((t) => dayKey(new Date(t))));
  const today = dayKey(new Date(now));
  return Array.from({ length: days }, (_, i) => {
    const day = addDays(today, i - days + 1);
    return { day, done: made.has(day) };
  });
}
