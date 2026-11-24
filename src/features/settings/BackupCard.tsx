"use client";

import { ArrowsClockwise, Check, FolderPlus, HardDrives, ShieldCheck, Trash, Warning } from "@/components/icons";
import { useState } from "react";
import { toast } from "sonner";
import { Button, Card, CardHeader } from "@/components/ui/primitives";
import { backupDays, AUTO_BACKUP_KEEP, NUDGE_AFTER_DAYS } from "@/lib/auto-backup";
import { canBackupToFolder, disableAutoBackup, enableAutoBackup, keepStorage, pickBackupFolder, reconnectAutoBackup, runAutoBackup, type AutoBackupResult } from "@/lib/auto-backup-device";
import { backupAgeLabel } from "@/lib/backup-age";
import { useBackupHealth } from "@/lib/backup-health";
import { useLocale, useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { PasswordDialog } from "./PasswordDialog";

type Folder = NonNullable<Awaited<ReturnType<typeof pickBackupFolder>>>;

function HistoryStrip({ history, locale }: { history: number[]; locale: string }) {
  const days = backupDays(history);
  const format = new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", month: "short" });
  return (
    <ol className="flex items-end gap-1" aria-label={`${days.filter((d) => d.done).length} / ${days.length}`}>
      {days.map(({ day, done }, i) => {
        const label = format.format(new Date(`${day}T12:00:00`));
        return (
          <li
            key={day}
            title={label}
            aria-label={label}
            data-done={done || undefined}
            className={cn(
              "h-7 w-2.5 rounded-full transition-[background,transform] duration-300 hover:scale-y-110 sm:w-3",
              done ? "bg-accent shadow-[0_0_0_1px_var(--accent)]" : "bg-fill-strong",
              i === days.length - 1 && "ring-2 ring-accent/30 ring-offset-1 ring-offset-transparent",
            )}
          />
        );
      })}
    </ol>
  );
}

export function BackupCard() {
  const t = useT();
  const locale = useLocale();
  const { lastAt, history, folder, needsPermission, persisted } = useBackupHealth();
  const [picked, setPicked] = useState<Folder | null>(null);
  const [busy, setBusy] = useState(false);
  const supported = canBackupToFolder();
  const age = backupAgeLabel(locale, lastAt);

  const report = (result: AutoBackupResult) => {
    if (result === "done") toast.success(t("backup.saved"));
    else if (result === "permission") toast.error(t("backup.permission"));
    else if (result === "failed") toast.error(t("backup.failed"));
  };
  const act = async (work: () => Promise<AutoBackupResult | void>) => {
    setBusy(true);
    try {
      const result = await work();
      if (result) report(result);
    } finally {
      setBusy(false);
    }
  };
  const choose = async () => {
    const next = await pickBackupFolder();
    if (next) setPicked(next);
  };

  return (
    <Card id="backup" className="scroll-mt-6">
      <CardHeader
        icon={<ShieldCheck />}
        title={t("backup.title")}
        action={folder && !needsPermission ? <span className="inline-flex items-center gap-1 rounded-full bg-success/12 px-2 py-0.5 font-medium text-success-ink"><Check aria-hidden />{t("backup.on")}</span> : undefined}
      />
      <div className="mb-4 flex flex-wrap items-end justify-between gap-4 rounded-2xl border border-hairline bg-fill/40 p-4">
        <div className="min-w-0">
          <p className="text-[12px] font-medium uppercase tracking-[0.08em] text-fg-subtle">{t("backup.last")}</p>
          <p className="mt-1 text-2xl font-semibold tracking-[-0.03em]" data-testid="backup-age">{age ?? t("backup.never")}</p>
        </div>
        <HistoryStrip history={history} locale={locale} />
      </div>

      <div className="flex flex-col gap-2.5 border-t border-hairline py-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
        <div className="min-w-0">
          <p className="text-[14.5px] font-medium">{t("backup.auto")}</p>
          <p className="mt-0.5 text-[13px] text-fg-muted" role="status">
            {!supported ? t("backup.unsupported", { n: NUDGE_AFTER_DAYS })
              : needsPermission ? t("backup.paused", { folder: folder ?? "" })
              : folder ? t("backup.onHint", { folder, n: AUTO_BACKUP_KEEP })
              : t("backup.offHint", { n: AUTO_BACKUP_KEEP })}
          </p>
        </div>
        {supported && (
          <div className="flex max-w-full shrink-0 flex-wrap gap-2">
            {needsPermission ? (
              <Button variant="primary" disabled={busy} onClick={() => void act(reconnectAutoBackup)}>
                <Warning />
                {t("backup.reconnect")}
              </Button>
            ) : folder ? (
              <Button disabled={busy} onClick={() => void act(() => runAutoBackup(true))}>
                <ArrowsClockwise className={cn(busy && "animate-spin")} />
                {t("backup.now")}
              </Button>
            ) : (
              <Button variant="primary" disabled={busy} onClick={() => void choose()}>
                <FolderPlus />
                {t("backup.choose")}
              </Button>
            )}
            {folder && (
              <>
                <Button variant="ghost" disabled={busy} onClick={() => void choose()}>{t("backup.change")}</Button>
                <Button variant="danger" disabled={busy} onClick={() => void act(async () => { await disableAutoBackup(); toast.success(t("backup.offDone")); })}>
                  <Trash />
                  {t("backup.off")}
                </Button>
              </>
            )}
          </div>
        )}
      </div>

      <div className="flex flex-col gap-2.5 border-t border-hairline pt-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
        <div className="min-w-0">
          <p className="text-[14.5px] font-medium">{t("backup.storage")}</p>
          <p className="mt-0.5 text-[13px] text-fg-muted" data-testid="storage-persistence">
            {persisted === undefined ? t("backup.storageUnknown") : persisted ? t("backup.storageKept") : t("backup.storageBestEffort")}
          </p>
        </div>
        {persisted === false && (
          <Button disabled={busy} onClick={() => void act(async () => { if (!await keepStorage()) toast.message(t("backup.storageDenied")); })}>
            <HardDrives />
            {t("backup.storageKeep")}
          </Button>
        )}
        {persisted && <Check className="size-5 shrink-0 text-success" aria-hidden />}
      </div>

      <PasswordDialog
        open={picked !== null}
        onClose={() => setPicked(null)}
        title={t("backup.passwordTitle")}
        description={t("backup.passwordHint", { folder: picked?.name ?? "" })}
        confirmLabel={t("backup.passwordConfirm")}
        withRepeat
        onSubmit={async (password) => {
          if (!picked) return false;
          report(await enableAutoBackup(picked, password));
          setPicked(null);
          return true;
        }}
      />
    </Card>
  );
}
