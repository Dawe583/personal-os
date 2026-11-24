"use client";

import type { ReactNode } from "react";
import { WifiSlash } from "@/components/icons";
import { Button, Card } from "@/components/ui/primitives";
import { FocusPill, FocusPillSpacer } from "@/features/focus/FocusPill";
import { downloadDeviceBackup } from "@/lib/backup-device";
import { useOnline } from "@/lib/hooks";
import { useT } from "@/lib/i18n";
import { saveWorkspace, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { BackupAgent, BackupNudge } from "./BackupNudge";
import { CustomizeNav, NavUsageAgent } from "./CustomizeNav";
import { Dock } from "./Dock";
import { Sidebar } from "./Sidebar";
import { ReminderAgent } from "./ReminderAgent";

function OfflineStatus() {
  const online = useOnline();
  const t = useT();
  return (
    <div role="status" className="mx-auto flex max-w-[1180px] justify-end px-4 sm:px-6 lg:px-8">
      {!online && (
        <span className="glass mt-[max(0.75rem,env(safe-area-inset-top))] inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium text-fg-muted">
          <WifiSlash aria-hidden className="size-3.5 text-warning" />
          {t("shell.offline")}
        </span>
      )}
    </div>
  );
}

function Skeleton() {
  return (
    <div className="mx-auto w-full max-w-[1180px] animate-pulse px-4 pt-8 sm:px-6 lg:px-8" aria-hidden>
      <div className="h-4 w-32 rounded-full bg-fill-strong" />
      <div className="mt-3 h-9 w-56 rounded-full bg-fill-strong" />
      <div className="mt-8 grid gap-4 lg:grid-cols-3">
        <div className="glass h-56 rounded-(--radius-card) lg:col-span-2" />
        <div className="glass h-56 rounded-(--radius-card)" />
        <div className="glass h-44 rounded-(--radius-card)" />
        <div className="glass h-44 rounded-(--radius-card) lg:col-span-2" />
      </div>
    </div>
  );
}

function StorageIssue() {
  const t = useT();
  const status = useStore((s) => s.saveStatus);
  const recovery = useStore((s) => s.recovery);
  const failed = status === "error" || status === "conflict" || status === "readError";
  if (!failed && !recovery) return null;
  return (
    <div className="mx-auto max-w-[1180px] space-y-2 px-4 pt-4 sm:px-6 lg:px-8">
      {failed && (
        <div className="glass flex flex-wrap items-center gap-2 rounded-xl px-3 py-2">
          <p className="min-w-40 flex-1 text-sm" role="alert">{t(`storage.${status}`)}</p>
          {status !== "conflict" && (
            <Button size="sm" onClick={() => status === "readError" ? void useStore.getState().hydrate() : void saveWorkspace()}>
              {t("storage.retry")}
            </Button>
          )}
          {status !== "readError" && <Button size="sm" onClick={() => downloadDeviceBackup()}>{t("storage.backup")}</Button>}
        </div>
      )}
      {recovery && (
        <div className="glass flex flex-wrap items-center gap-2 rounded-xl px-3 py-2">
          <p className="min-w-40 flex-1 text-sm" role="status">{t("storage.recovery")}</p>
          <Button size="sm" onClick={() => downloadDeviceBackup(recovery)}>{t("storage.backup")}</Button>
        </div>
      )}
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const t = useT();
  const hydrated = useStore((s) => s.hydrated);
  const needsWorkspaceChoice = useStore((s) => s.needsWorkspaceChoice);
  const collapsed = useStore((s) => s.settings.sidebarCollapsed);
  return (
    <div className={cn(hydrated && "workspace-frame", collapsed && "workspace-frame-collapsed")}>
      {hydrated && <Sidebar />}
      <main
        id="main"
        className={cn(
          "pb-safe-dock min-h-dvh transition-[padding] duration-200 lg:pb-10",
          hydrated && (collapsed ? "lg:pl-[68px]" : "lg:pl-(--sidebar-w)"),
        )}
      >
        <StorageIssue />
        {hydrated && <BackupNudge />}
        {hydrated && <OfflineStatus />}
        {hydrated ? children : needsWorkspaceChoice ? (
          <div className="mx-auto max-w-lg px-4 pt-16 sm:pt-28">
            <Card strong>
              <h1 className="text-xl font-semibold">{t("onboarding.title")}</h1>
              <p className="mt-2 text-sm text-fg-muted">{t("onboarding.description")}</p>
              <div className="mt-5 flex flex-wrap gap-2">
                <Button variant="primary" onClick={() => useStore.getState().startWorkspace(false)}>{t("onboarding.empty")}</Button>
                <Button onClick={() => useStore.getState().startWorkspace(true)}>{t("onboarding.sample")}</Button>
              </div>
            </Card>
          </div>
        ) : <Skeleton />}
        {hydrated && <FocusPillSpacer />}
      </main>
      {hydrated && <FocusPill />}
      {hydrated && <ReminderAgent />}
      {hydrated && <BackupAgent />}
      {hydrated && <Dock />}
      {hydrated && <CustomizeNav />}
      {hydrated && <NavUsageAgent />}
    </div>
  );
}
