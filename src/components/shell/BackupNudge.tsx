"use client";

import { DownloadSimple, ShieldCheck, Warning, X } from "@/components/icons";
import Link from "next/link";
import { useEffect } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/primitives";
import { shouldNudge } from "@/lib/auto-backup";
import { canBackupToFolder, keepStorage, reconnectAutoBackup, runAutoBackup } from "@/lib/auto-backup-device";
import { backupAgeLabel } from "@/lib/backup-age";
import { downloadDeviceBackup } from "@/lib/backup-device";
import { useBackupHealth } from "@/lib/backup-health";
import { useLocale, useT } from "@/lib/i18n";

const CHECK_EVERY_MS = 60 * 60 * 1000;

/** Asks for persistent storage and runs the daily folder backup while the app stays open. */
export function BackupAgent() {
  useEffect(() => {
    // Ask on the first interaction, not on load, so browsers that prompt (Firefox) don't greet first-time visitors with a dialog.
    void keepStorage(false).then((kept) => kept === false && window.addEventListener("pointerdown", () => void keepStorage(), { once: true }));
    const run = () => void runAutoBackup();
    run();
    const timer = setInterval(run, CHECK_EVERY_MS);
    const onVisible = () => document.visibilityState === "visible" && run();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
  return null;
}

/** "Last backup N days ago" where nothing backs up on its own, or a paused folder backup that needs a click. */
export function BackupNudge() {
  const t = useT();
  const locale = useLocale();
  const { lastAt, firstSeenAt, snoozedUntil, folder, needsPermission, snooze } = useBackupHealth();
  if (!needsPermission && !shouldNudge({ lastAt, firstSeenAt, snoozedUntil })) return null;
  const age = backupAgeLabel(locale, lastAt);
  return (
    <div className="mx-auto max-w-[1180px] px-4 pt-4 sm:px-6 lg:px-8">
      <section
        aria-label={t("backup.title")}
        className="glass fade-in flex flex-wrap items-center gap-3 rounded-2xl border border-warning/25 px-3.5 py-3"
      >
        <span aria-hidden className="icon-tile size-9 shrink-0 rounded-xl text-warning [&_svg]:size-[18px]">
          {needsPermission ? <Warning /> : <ShieldCheck />}
        </span>
        <div className="min-w-44 flex-1">
          <p className="text-sm font-semibold" role="status">
            {needsPermission ? t("backup.pausedTitle") : age ? t("backup.nudgeAge", { age }) : t("backup.nudgeNever")}
          </p>
          <p className="text-[13px] text-fg-muted">{needsPermission ? t("backup.paused", { folder: folder ?? "" }) : t("backup.nudgeHint")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {needsPermission ? (
            <Button size="sm" variant="primary" onClick={() => void reconnectAutoBackup().then((r) => r === "done" ? toast.success(t("backup.saved")) : r !== "off" && toast.error(t("backup.permission")))}>
              {t("backup.reconnect")}
            </Button>
          ) : (
            <>
              <Button size="sm" variant="primary" onClick={() => { downloadDeviceBackup(); toast.success(t("settings.exported")); }}>
                <DownloadSimple />
                {t("backup.download")}
              </Button>
              {canBackupToFolder() && (
                <Link href="/settings#backup" className="workspace-button inline-flex h-9 items-center rounded-lg px-3 text-[13px] font-medium text-fg-muted hover:bg-fill hover:text-fg">
                  {t("backup.setup")}
                </Link>
              )}
            </>
          )}
          <Button size="icon-sm" variant="ghost" aria-label={t("backup.later")} title={t("backup.later")} onClick={() => snooze()}>
            <X />
          </Button>
        </div>
      </section>
    </div>
  );
}
