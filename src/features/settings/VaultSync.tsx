"use client";

import { LockKey } from "@phosphor-icons/react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/primitives";
import { EncryptedBackupError } from "@/lib/backup-crypto";
import { useT } from "@/lib/i18n";
import type { Conflict } from "@/lib/sync/types";
import {
  beginVault, changeVaultPassphrase, checkVaultPassphrase, confirmVaultDeletes, downloadVaultAside, pauseVault, previewVault,
  resolveVault, syncVaultNow, unlockVault, useVaultKey, useVaultSync,
} from "@/lib/sync/vault-client";
import { PasswordDialog } from "./PasswordDialog";

const total = (counts: Record<string, number>) => Object.values(counts).reduce((a, b) => a + b, 0);

function VaultConflict({ conflict }: { conflict: Conflict }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const choose = async (choice: "local" | "remote") => {
    setBusy(true);
    try { await resolveVault(conflict.key, choice); } finally { setBusy(false); }
  };
  return (
    <li className="space-y-2 rounded-xl border border-warning/30 p-3">
      <p className="text-sm font-medium">{conflict.kind} · {conflict.fields.join(", ")}</p>
      <div className="grid min-w-0 gap-2 sm:grid-cols-2">
        {([[t("sync.thisDevice"), conflict.local], [t("sync.otherDevice"), conflict.remote]] as const).map(([heading, value]) => (
          <div key={heading} className="min-w-0 rounded-xl border border-hairline bg-fill px-3 py-2">
            <p className="text-xs font-medium text-fg-muted">{heading}</p>
            <pre className="max-h-52 overflow-auto whitespace-pre-wrap wrap-anywhere text-xs">{value ? JSON.stringify(value, null, 2) : t("sync.deletedThere")}</pre>
          </div>
        ))}
      </div>
      <p className="text-xs text-fg-muted">{t("sync.extra.chooseWhole")}</p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={busy} onClick={() => void choose("local")}>{t("sync.keepLocal")}</Button>
        <Button size="sm" disabled={busy} onClick={() => void choose("remote")}>{t("sync.keepRemote")}</Button>
      </div>
    </li>
  );
}

function Passphrase() {
  const t = useT();
  const { unlocked, hasKey } = useVaultKey();
  const [dialog, setDialog] = useState<"unlock" | "current" | "new">();
  const [currentPassphrase, setCurrentPassphrase] = useState("");
  const close = () => setDialog(undefined);
  const wrongAware = async (task: () => Promise<unknown>) => {
    try {
      await task();
      close();
      return true;
    } catch (error) {
      if (error instanceof EncryptedBackupError && error.reason === "password") return false;
      toast.error(t("sync.error"));
      close();
      return true;
    }
  };
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {unlocked ? (
          <>
            <span className="flex items-center gap-1.5 text-[13px] text-success"><LockKey className="size-4" />{t("sync.vault.encrypted")}</span>
            <Button size="sm" variant="ghost" onClick={() => setDialog("current")}>{t("sync.vault.changePassphrase")}</Button>
          </>
        ) : (
          <Button size="sm" variant="primary" disabled={hasKey === undefined} onClick={() => setDialog("unlock")}>
            <LockKey />{hasKey ? t("sync.vault.enterPassphrase") : t("sync.vault.setPassphrase")}
          </Button>
        )}
      </div>
      <PasswordDialog
        open={dialog === "unlock"}
        onClose={close}
        title={hasKey ? t("sync.vault.enterTitle") : t("sync.vault.setTitle")}
        description={t("sync.vault.passphraseHelp")}
        confirmLabel={hasKey ? t("sync.vault.enterPassphrase") : t("sync.vault.setPassphrase")}
        withRepeat={!hasKey}
        onSubmit={(passphrase) => wrongAware(() => unlockVault(passphrase))}
      />
      <PasswordDialog
        open={dialog === "current"}
        onClose={close}
        title={t("sync.vault.currentTitle")}
        confirmLabel={t("sync.vault.next")}
        onSubmit={async (passphrase) => {
          if (!await checkVaultPassphrase(passphrase)) return false;
          setCurrentPassphrase(passphrase);
          setDialog("new");
          return true;
        }}
      />
      <PasswordDialog
        open={dialog === "new"}
        onClose={() => { setCurrentPassphrase(""); close(); }}
        title={t("sync.vault.newTitle")}
        description={t("sync.vault.changeHelp")}
        confirmLabel={t("sync.vault.changePassphrase")}
        withRepeat
        onSubmit={(passphrase) => wrongAware(async () => {
          await changeVaultPassphrase(currentPassphrase, passphrase);
          setCurrentPassphrase("");
          toast.success(t("sync.vault.passphraseChanged"));
        })}
      />
    </>
  );
}

export function VaultSync() {
  const t = useT();
  const { mode, preview, issue, syncing, pending, invalid, conflicts, heldDeletes, asides } = useVaultSync();
  const unlocked = useVaultKey((s) => s.unlocked);
  const [busy, setBusy] = useState(false);
  const active = mode === "active";
  const act = async (task: () => Promise<unknown> | undefined) => {
    setBusy(true);
    try { await task(); } catch { toast.error(t("sync.error")); } finally { setBusy(false); }
  };
  const issueText = issue === "unavailable" ? t("sync.vault.unavailable")
    : issue === "locked" && !unlocked ? t("sync.vault.locked")
    : issue === "changed" ? t("sync.extra.changed")
    : issue === "offline" ? t("sync.offline")
    : issue === "error" ? t("sync.error") : undefined;
  return (
    <section className="space-y-3 border-t border-hairline py-3.5" aria-label={t("sync.vault.title")} data-testid="sync-vault">
      <h3 className="flex items-center gap-1.5 text-sm font-semibold"><LockKey className="size-4" />{t("sync.vault.title")}</h3>
      <p className="text-[13px] text-fg-muted">{t("sync.vault.privacy")}</p>
      <Passphrase />
      <p className="text-[13px] text-fg-muted" role="status">
        {issueText ?? (active
          ? (syncing ? t("sync.syncing") : pending ? t("sync.pending", { count: pending }) : t("sync.upToDate"))
          : mode === "different" ? t("sync.vault.different")
          : mode === "switching" ? t("sync.extra.switching")
          : mode === "review" ? t("sync.extra.review") : mode === "paused" ? t("sync.vault.paused")
          : unlocked === false ? t("sync.vault.locked") : t("sync.vault.off"))}
      </p>
      {invalid > 0 && <p className="text-[13px] text-warning">{t("sync.vault.invalid", { count: invalid })}</p>}
      {!unlocked ? null : active ? (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={busy || syncing} onClick={() => void act(syncVaultNow)}>{t("sync.now")}</Button>
          <Button size="sm" disabled={busy} onClick={() => void act(pauseVault)}>{t("sync.extra.pause")}</Button>
        </div>
      ) : preview ? (
        <>
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-fg-muted">
              <tr>
                <th scope="col">{t("settings.restoreWhat")}</th>
                <th scope="col" className="text-right">{t("sync.thisDevice")}</th>
                <th scope="col" className="text-right">{t("sync.account")}</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-t border-hairline">
                <th scope="row" className="py-1.5 text-left font-normal">{t("sync.vault.records")}</th>
                <td className="text-right tabular-nums">{total(preview.local)}</td>
                <td className="text-right tabular-nums">{total(preview.remote)}</td>
              </tr>
            </tbody>
          </table>
          {preview.replacement && <p className="text-[13px] text-warning">{t("sync.extra.diff", preview.replacement)}</p>}
          {!preview.merge && <p className="text-[13px] text-warning">{t("sync.extra.noMerge")}</p>}
          <p className="text-[13px] text-fg-muted">{t("sync.vault.backup")}</p>
          <div className="flex flex-wrap gap-2">
            {preview.merge && <Button size="sm" variant="primary" disabled={busy} onClick={() => void act(() => beginVault("merge"))}>{t("sync.merge")}</Button>}
            <Button size="sm" disabled={busy} onClick={() => void act(() => beginVault("account"))}>{t("sync.useAccount")}</Button>
          </div>
        </>
      ) : (
        <Button size="sm" disabled={busy} onClick={() => void act(previewVault)}>{t("sync.vault.preview")}</Button>
      )}
      {active && !!heldDeletes && (
        <div className="space-y-2">
          <p className="text-sm">{t("sync.held", { count: heldDeletes })}</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={busy} onClick={() => void act(() => confirmVaultDeletes(false))}>{t("sync.restoreDeleted")}</Button>
            <Button size="sm" variant="danger" disabled={busy} onClick={() => void act(() => confirmVaultDeletes(true))}>{t("sync.confirmDelete")}</Button>
          </div>
        </div>
      )}
      {active && conflicts.length > 0 && (
        <ul className="space-y-2" aria-label={t("sync.conflicts", { count: conflicts.length })}>
          {conflicts.map((conflict) => <VaultConflict key={conflict.key} conflict={conflict} />)}
        </ul>
      )}
      {asides.map((count, index) => (
        <div key={index} className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[13px] text-fg-muted">{t("sync.vault.aside", { count })}</p>
          <Button size="sm" disabled={busy} onClick={() => void act(() => downloadVaultAside(index))}>{t("sync.extra.downloadAside")}</Button>
        </div>
      ))}
    </section>
  );
}
