import { describe, expect, it } from "vitest";
import { autoBackupDue, autoBackupName, backupAgeDays, backupDays, recordBackup, shouldNudge, staleAutoBackups } from "./auto-backup";

const at = (iso: string) => new Date(iso).getTime();
const DAY = 86_400_000;

describe("automatic backups", () => {
  it("names one file per local day", () => {
    expect(autoBackupName(new Date(2026, 10, 24, 23, 59))).toBe("personal-os-auto-2026-11-24.json");
  });

  it("is due after a day, when never run, or when the clock went backwards", () => {
    const now = at("2026-11-24T12:00:00");
    expect(autoBackupDue(undefined, now)).toBe(true);
    expect(autoBackupDue(now - DAY + 1, now)).toBe(false);
    expect(autoBackupDue(now - DAY, now)).toBe(true);
    expect(autoBackupDue(now + DAY, now)).toBe(true);
  });

  it("prunes only its own files beyond the newest seven", () => {
    const own = Array.from({ length: 9 }, (_, i) => `personal-os-auto-2026-11-${String(10 + i).padStart(2, "0")}.json`);
    const names = ["notes.txt", "personal-os-backup-2026-11-01.json", "personal-os-auto-latest.json", ...own.slice().reverse()];
    expect(staleAutoBackups(names)).toEqual([own[1], own[0]]);
    expect(staleAutoBackups(own.slice(0, 3))).toEqual([]);
  });
});

describe("backup reminder", () => {
  const now = at("2026-11-24T09:00:00");

  it("counts calendar days, not 24-hour periods", () => {
    expect(backupAgeDays(undefined, now)).toBeUndefined();
    expect(backupAgeDays(at("2026-11-24T00:01:00"), now)).toBe(0);
    expect(backupAgeDays(at("2026-11-23T23:59:00"), now)).toBe(1);
    expect(backupAgeDays(at("2026-11-14T12:00:00"), now)).toBe(10);
  });

  it("waits a week after the last backup, or after first use when there is none", () => {
    expect(shouldNudge({ lastAt: at("2026-11-18T12:00:00"), firstSeenAt: 0, now })).toBe(false);
    expect(shouldNudge({ lastAt: at("2026-11-17T12:00:00"), firstSeenAt: 0, now })).toBe(true);
    expect(shouldNudge({ firstSeenAt: at("2026-11-20T12:00:00"), now })).toBe(false);
    expect(shouldNudge({ firstSeenAt: at("2026-11-01T12:00:00"), now })).toBe(true);
  });

  it("stays quiet while snoozed", () => {
    const old = { lastAt: at("2026-11-01T12:00:00"), firstSeenAt: 0, now };
    expect(shouldNudge({ ...old, snoozedUntil: now + 1 })).toBe(false);
    expect(shouldNudge({ ...old, snoozedUntil: now })).toBe(true);
  });

  it("keeps two weeks of history and marks the days with a backup", () => {
    const history = recordBackup(recordBackup([now - 20 * DAY, now - 3 * DAY], now - DAY), now);
    expect(history).toEqual([now - 3 * DAY, now - DAY, now]);
    const days = backupDays(history, now);
    expect(days).toHaveLength(14);
    expect(days.at(-1)).toEqual({ day: "2026-11-24", done: true });
    expect(days.filter((d) => d.done).map((d) => d.day)).toEqual(["2026-11-21", "2026-11-23", "2026-11-24"]);
  });
});
