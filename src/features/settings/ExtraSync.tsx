"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/primitives";
import { useT } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import {
  beginExtra, confirmExtraDeletes, downloadExtraAside, pauseExtra, previewExtra, resolveExtra, syncExtraNow, useExtraSync,
} from "@/lib/sync/extra-client";
import { EXTRA_KINDS, type Conflict } from "@/lib/sync/types";

function ExtraConflict({ conflict }: { conflict: Conflict }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const current = useStore((s) => (conflict.kind === "habit" ? s.habits : s.goals).find((item) => item.id === conflict.id));
  const choose = async (choice: "local" | "remote") => {
    setBusy(true);
    try { await resolveExtra(conflict.key, choice); } finally { setBusy(false); }
  };
  return (
    <li className="space-y-2 rounded-xl border border-warning/30 p-3">
      <p className="text-sm font-medium">
        {conflict.kind === "habit" ? t("sync.kind.habit") : t("sync.kind.goal")} · {conflict.fields.join(", ")}
      </p>
      <div className="grid min-w-0 gap-2 sm:grid-cols-2">
        {([[t("sync.thisDevice"), current], [t("sync.otherDevice"), conflict.remote]] as const).map(([heading, value]) => (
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

export function ExtraSync() {
  const t = useT();
  const { mode, preview, issue, syncing, pending, invalid, conflicts, heldDeletes, asides } = useExtraSync();
  const [busy, setBusy] = useState(false);
  const active = mode === "active";
  const act = async (task: () => Promise<unknown> | undefined) => {
    setBusy(true);
    try { await task(); } catch { toast.error(t("sync.error")); } finally { setBusy(false); }
  };
  const issueText = issue === "unavailable" ? t("sync.extra.unavailable")
    : issue === "changed" ? t("sync.extra.changed")
    : issue === "offline" ? t("sync.offline")
    : issue === "error" ? t("sync.error") : undefined;
  return (
    <section className="space-y-3 border-t border-hairline py-3.5" aria-label={t("sync.extra.title")} data-testid="sync-extra">
      <h3 className="text-sm font-semibold">{t("sync.extra.title")}</h3>
      <p className="text-[13px] text-fg-muted">{t("sync.extra.privacy")}</p>
      <p className="text-[13px] text-fg-muted" role="status">
        {issueText ?? (active
          ? (syncing ? t("sync.syncing") : pending ? t("sync.pending", { count: pending }) : t("sync.upToDate"))
          : mode === "different" ? t("sync.extra.different")
          : mode === "switching" ? t("sync.extra.switching")
          : mode === "review" ? t("sync.extra.review") : mode === "paused" ? t("sync.extra.paused") : t("sync.extra.off"))}
      </p>
      {invalid > 0 && <p className="text-[13px] text-warning">{t("sync.extra.invalid", { count: invalid })}</p>}
      {active ? (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={busy || syncing} onClick={() => void act(syncExtraNow)}>{t("sync.now")}</Button>
          <Button size="sm" disabled={busy} onClick={() => void act(pauseExtra)}>{t("sync.extra.pause")}</Button>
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
              {EXTRA_KINDS.map((kind) => (
                <tr key={kind} className="border-t border-hairline">
                  <th scope="row" className="py-1.5 text-left font-normal">{t(`sync.kind.${kind}`)}</th>
                  <td className="text-right tabular-nums">{preview.local[kind]}</td>
                  <td className="text-right tabular-nums">{preview.remote[kind]}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {preview.replacement && <p className="text-[13px] text-warning">{t("sync.extra.diff", preview.replacement)}</p>}
          {!preview.merge && <p className="text-[13px] text-warning">{t("sync.extra.noMerge")}</p>}
          <p className="text-[13px] text-fg-muted">{t("sync.extra.backup")}</p>
          <div className="flex flex-wrap gap-2">
            {preview.merge && <Button size="sm" variant="primary" disabled={busy} onClick={() => void act(() => beginExtra("merge"))}>{t("sync.merge")}</Button>}
            <Button size="sm" disabled={busy} onClick={() => void act(() => beginExtra("account"))}>{t("sync.useAccount")}</Button>
          </div>
        </>
      ) : (
        <Button size="sm" disabled={busy} onClick={() => void act(previewExtra)}>{t("sync.extra.preview")}</Button>
      )}
      {active && !!heldDeletes && (
        <div className="space-y-2">
          <p className="text-sm">{t("sync.held", { count: heldDeletes })}</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={busy} onClick={() => void act(() => confirmExtraDeletes(false))}>{t("sync.restoreDeleted")}</Button>
            <Button size="sm" variant="danger" disabled={busy} onClick={() => void act(() => confirmExtraDeletes(true))}>{t("sync.confirmDelete")}</Button>
          </div>
        </div>
      )}
      {active && conflicts.length > 0 && (
        <ul className="space-y-2" aria-label={t("sync.conflicts", { count: conflicts.length })}>
          {conflicts.map((conflict) => <ExtraConflict key={conflict.key} conflict={conflict} />)}
        </ul>
      )}
      {asides.map((count, index) => (
        <div key={index} className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[13px] text-fg-muted">{t("sync.extra.aside", { count })}</p>
          <Button size="sm" disabled={busy} onClick={() => void act(() => downloadExtraAside(index))}>{t("sync.extra.downloadAside")}</Button>
        </div>
      ))}
    </section>
  );
}
