"use client";

import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { ArrowsClockwise, Check, DownloadSimple, User, Warning, WifiSlash } from "@/components/icons";
import { Button, Card, CardHeader, Input } from "@/components/ui/primitives";
import { downloadDeviceBackup } from "@/lib/backup-device";
import { useT } from "@/lib/i18n";
import type { MessageKey } from "@/lib/locales/en";
import { useStore } from "@/lib/store";
import { beginSync, confirmDeletes, resolveConflict, restoreAside, sendSignInEmail, signOut, syncConfigured, syncNow, useSync, verifySignInCode } from "@/lib/sync/client";
import type { Resolution } from "@/lib/sync/engine";
import { useExtraSync } from "@/lib/sync/extra-client";
import { useVaultSync } from "@/lib/sync/vault-client";
import type { Conflict, LegacySyncKind, RecordData } from "@/lib/sync/types";
import { cn } from "@/lib/utils";
import { ExtraSync } from "./ExtraSync";
import { VaultSync } from "./VaultSync";

const KINDS: LegacySyncKind[] = ["project", "task", "note"];

function Line({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2.5 border-t border-hairline py-3.5 first:border-t-0 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <p className="text-[14.5px] font-medium">{label}</p>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

function SignIn() {
  const t = useT();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await sendSignInEmail(email.trim());
      setSent(true);
    } catch {
      toast.error(t("sync.sendFailed"));
    }
    setBusy(false);
  };
  const verify = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await verifySignInCode(email.trim(), code.trim());
    } catch {
      toast.error(t("sync.codeFailed"));
    }
    setBusy(false);
  };

  if (sent) {
    return (
      <form onSubmit={verify} className="space-y-3">
        <p className="text-[13px] text-fg-muted" role="status">{t("sync.sent", { email: email.trim() })}</p>
        <div className="flex flex-wrap gap-2">
          <Input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" placeholder={t("sync.code")} aria-label={t("sync.code")} className="w-40" />
          <Button type="submit" variant="primary" disabled={busy || code.trim().length < 6}>{t("sync.verify")}</Button>
          <Button variant="ghost" onClick={() => setSent(false)} disabled={busy}>{t("sync.otherEmail")}</Button>
        </div>
      </form>
    );
  }
  return (
    <form onSubmit={send} className="space-y-3">
      <p className="text-[13px] text-fg-muted">{t("sync.hint")}</p>
      <div className="flex flex-wrap gap-2">
        <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder={t("sync.email")} aria-label={t("sync.email")} className="min-w-0 flex-1 sm:w-64" />
        <Button type="submit" variant="primary" disabled={busy || !email.includes("@")}>{t("sync.send")}</Button>
      </div>
    </form>
  );
}

function Setup() {
  const t = useT();
  const preview = useSync((s) => s.preview);
  const [busy, setBusy] = useState(false);
  const start = async (mode: "merge" | "account") => {
    setBusy(true);
    await beginSync(mode);
    setBusy(false);
  };
  return (
    <div className="space-y-3" data-testid="sync-setup">
      <p className="text-[13px] text-fg-muted">{t("sync.setupHint")}</p>
      {preview ? (
        <div className="overflow-hidden rounded-xl border border-hairline">
          <table className="w-full text-[13px]">
            <thead className="bg-fill text-left text-[11px] tracking-[0.04em] text-fg-subtle uppercase">
              <tr>
                <th className="px-3.5 py-2 font-semibold">{t("settings.restoreWhat")}</th>
                <th className="px-3.5 py-2 text-right font-semibold">{t("sync.thisDevice")}</th>
                <th className="px-3.5 py-2 text-right font-semibold">{t("sync.account")}</th>
              </tr>
            </thead>
            <tbody>
              {KINDS.map((kind) => (
                <tr key={kind} className="border-t border-hairline">
                  <th scope="row" className="px-3.5 py-1.5 text-left font-normal">{t(`sync.kind.${kind}` as MessageKey)}</th>
                  <td className="px-3.5 py-1.5 text-right tabular-nums">{preview.local[kind]}</td>
                  <td className="px-3.5 py-1.5 text-right tabular-nums">{preview.remote[kind]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-[13px] text-fg-muted" role="status">{t("sync.counting")}</p>
      )}
      <p className="text-[13px] text-fg-muted">{t("sync.backupFirst")}</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" disabled={busy || !preview} onClick={() => void start("merge")}>{t("sync.merge")}</Button>
        <Button disabled={busy || !preview} onClick={() => void start("account")}>{t("sync.useAccount")}</Button>
        <Button variant="ghost" disabled={busy} onClick={() => void signOut()}>{t("sync.signOut")}</Button>
      </div>
    </div>
  );
}

function label(data: RecordData | null): string {
  return String(data?.title ?? data?.name ?? "");
}

function Version({ heading, data, field }: { heading: string; data: RecordData | null; field: string }) {
  const t = useT();
  // Against a deletion, show what the surviving copy holds.
  const value = !data ? undefined : field === "deleted" ? [label(data), data.body].filter((v) => typeof v === "string" && v).join("\n\n") : data[field];
  return (
    <div className="min-w-0 flex-1 rounded-xl border border-hairline bg-fill px-3 py-2">
      <p className="text-[11px] font-semibold tracking-[0.04em] text-fg-subtle uppercase">{heading}</p>
      {data === null ? (
        <p className="text-[13px] text-danger">{t("sync.deletedThere")}</p>
      ) : (
        <p className="text-[13px] whitespace-pre-wrap wrap-anywhere">{typeof value === "string" ? value : JSON.stringify(value ?? label(data))}</p>
      )}
    </div>
  );
}

function ConflictItem({ conflict }: { conflict: Conflict }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const choose = async (choice: Resolution) => {
    setBusy(true);
    await resolveConflict(conflict.key, choice, `(${t("sync.copySuffix")})`);
    setBusy(false);
  };
  const fields = conflict.fields.filter((f) => f !== "deleted");
  return (
    <li className="space-y-2 rounded-xl border border-warning/30 p-3" data-testid="sync-conflict">
      <p className="text-[13.5px] font-medium">
        {t(`sync.kind.${conflict.kind}` as MessageKey)}: {label(conflict.local ?? conflict.remote)}
        {fields.length > 0 && <span className="text-fg-muted"> · {fields.join(", ")}</span>}
      </p>
      {(fields.length ? fields : ["deleted"]).map((field) => (
        <div key={field} className="flex flex-col gap-2 sm:flex-row">
          <Version heading={t("sync.thisDevice")} data={conflict.local} field={field} />
          <Version heading={t("sync.otherDevice")} data={conflict.remote} field={field} />
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={busy} onClick={() => void choose("local")}>{t("sync.keepLocal")}</Button>
        <Button size="sm" disabled={busy} onClick={() => void choose("remote")}>{t("sync.keepRemote")}</Button>
        {conflict.local && conflict.remote && <Button size="sm" variant="primary" disabled={busy} onClick={() => void choose("both")}>{t("sync.keepBoth")}</Button>}
      </div>
    </li>
  );
}

function Status() {
  const t = useT();
  const { phase, pending, conflicts, heldDeletes, lastSyncedAt, email, aside } = useSync();
  const extraPending = useExtraSync((s) => s.pending) + useVaultSync((s) => s.pending);
  const locale = useStore((s) => s.settings.locale);
  const time = lastSyncedAt && new Date(lastSyncedAt).toLocaleString(locale === "cs" ? "cs-CZ" : "en-US", { dateStyle: "medium", timeStyle: "short" });
  const status: MessageKey = phase === "syncing" ? "sync.syncing" : phase === "offline" ? "sync.offline" : phase === "error" ? "sync.error" : pending ? "sync.pending" : "sync.upToDate";
  return (
    <>
      <Line label={t("sync.signedInAs", { email: email ?? "" })}>
        <div className="flex flex-wrap items-center gap-2">
          <p role="status" data-testid="sync-status" className={cn("flex items-center gap-1.5 text-sm", phase === "error" ? "text-danger" : "text-fg-muted")}>
            {phase === "offline" ? <WifiSlash className="size-4" /> : phase === "synced" && !pending ? <Check className="size-4 text-success" /> : <ArrowsClockwise className="size-4" />}
            {t(status, { count: pending })}
            {pending > 0 && (phase === "offline" || phase === "error") && <span> · {t("sync.pending", { count: pending })}</span>}
          </p>
          <Button size="sm" onClick={() => void syncNow()} disabled={phase === "syncing"}>{t("sync.now")}</Button>
        </div>
      </Line>
      {time && <p className="-mt-2 pb-2 text-[12.5px] text-fg-subtle">{t("sync.last", { time })}</p>}
      {heldDeletes ? (
        <div className="space-y-2 border-t border-hairline py-3.5" data-testid="sync-held">
          <p className="flex items-center gap-1.5 text-[13.5px]"><Warning className="size-4 text-warning" />{t("sync.held", { count: heldDeletes })}</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => void confirmDeletes(false)}>{t("sync.restoreDeleted")}</Button>
            <Button size="sm" variant="danger" onClick={() => void confirmDeletes(true)}>{t("sync.confirmDelete")}</Button>
          </div>
        </div>
      ) : null}
      {aside ? (
        <div className="space-y-2 border-t border-hairline py-3.5" data-testid="sync-aside">
          <p className="text-[13.5px]">{t("sync.aside", { count: aside })}</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => void restoreAside(true)}>{t("sync.asideRestore")}</Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                if (window.confirm(t("sync.asideDiscardConfirm", { count: aside }))) void restoreAside(false);
              }}
            >
              {t("sync.asideDiscard")}
            </Button>
          </div>
        </div>
      ) : null}
      {conflicts.length > 0 && (
        <div className="space-y-2 border-t border-hairline py-3.5">
          <p className="flex items-center gap-1.5 text-[13.5px] font-medium"><Warning className="size-4 text-warning" />{t("sync.conflicts", { count: conflicts.length })}</p>
          <ul className="space-y-2">{conflicts.map((c) => <ConflictItem key={c.key} conflict={c} />)}</ul>
        </div>
      )}
      <ExtraSync />
      <VaultSync />
      <Line label={t("sync.signOutLabel")}>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="ghost" onClick={() => downloadDeviceBackup()}><DownloadSimple />{t("settings.exportButton")}</Button>
          <Button
            size="sm"
            onClick={() => {
              if (pending + extraPending && !window.confirm(t("sync.signOutPending", { count: pending + extraPending }))) return;
              void signOut();
            }}
          >
            {t("sync.signOut")}
          </Button>
        </div>
      </Line>
    </>
  );
}

/** Optional: without a configured project or a sign-in, everything keeps working on this device alone. */
export function SyncCard() {
  const t = useT();
  const phase = useSync((s) => s.phase);
  if (!syncConfigured) return null;
  return (
    <Card id="sync-settings" className="scroll-mt-6" data-testid="sync-card">
      <CardHeader icon={<User />} title={t("sync.title")} />
      {phase === "loading" ? (
        <p className="text-[13px] text-fg-muted" role="status">{t("sync.loading")}</p>
      ) : phase === "signedOut" ? (
        <SignIn />
      ) : phase === "setup" ? (
        <Setup />
      ) : (
        <Status />
      )}
    </Card>
  );
}
