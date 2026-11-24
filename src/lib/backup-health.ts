"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { NUDGE_SNOOZE_DAYS, recordBackup } from "./auto-backup";

export const BACKUP_HEALTH_KEY = "personal-os:backup-health:v1";

interface Saved {
  /** Last backup of any kind: a download, an encrypted export, or an automatic copy. */
  lastAt?: number;
  /** Last automatic copy written to the backup folder. */
  autoAt?: number;
  firstSeenAt: number;
  snoozedUntil?: number;
  history: number[];
}

interface BackupHealth extends Saved {
  /** Name of the folder automatic backups go to; undefined when they are off. */
  folder?: string;
  /** The browser forgot the folder permission; it can only be granted again from a click. */
  needsPermission: boolean;
  /** Whether the browser promised not to evict this site's storage; undefined until checked or where unsupported. */
  persisted?: boolean;
  marked: (at: number, auto?: boolean) => void;
  snooze: (now?: number) => void;
}

const time = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value > 0 ? value : undefined);

function sanitize(value: unknown): Partial<Saved> {
  if (typeof value !== "object" || value === null) return {};
  const v = value as Record<string, unknown>;
  return {
    lastAt: time(v.lastAt),
    autoAt: time(v.autoAt),
    firstSeenAt: time(v.firstSeenAt) ?? Date.now(),
    snoozedUntil: time(v.snoozedUntil),
    history: Array.isArray(v.history) ? v.history.filter((t): t is number => time(t) !== undefined).slice(-60) : [],
  };
}

export const useBackupHealth = create<BackupHealth>()(
  persist(
    (set) => ({
      firstSeenAt: Date.now(),
      history: [],
      needsPermission: false,
      marked: (at, auto) => set((s) => ({ lastAt: at, history: recordBackup(s.history, at), snoozedUntil: undefined, ...(auto ? { autoAt: at, needsPermission: false } : {}) })),
      snooze: (now = Date.now()) => set({ snoozedUntil: now + NUDGE_SNOOZE_DAYS * 86_400_000 }),
    }),
    {
      name: BACKUP_HEALTH_KEY,
      partialize: ({ lastAt, autoAt, firstSeenAt, snoozedUntil, history }): Saved => ({ lastAt, autoAt, firstSeenAt, snoozedUntil, history }),
      merge: (persisted, current) => ({ ...current, ...sanitize(persisted) }),
    },
  ),
);

export const markBackup = (auto = false) => useBackupHealth.getState().marked(Date.now(), auto);
