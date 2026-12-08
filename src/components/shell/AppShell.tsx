"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck, CheckSquare, Notebook, SunHorizon, UploadSimple, Wallet, WifiSlash } from "@/components/icons";
import { Button, Card } from "@/components/ui/primitives";
import { FocusPill, FocusPillSpacer } from "@/features/focus/FocusPill";
import { downloadDeviceBackup } from "@/lib/backup-device";
import { useMediaQuery, useOnline } from "@/lib/hooks";
import { useT } from "@/lib/i18n";
import { saveWorkspace, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { BackupAgent, BackupNudge } from "./BackupNudge";
import { CustomizeNav, NavUsageAgent } from "./CustomizeNav";
import { Dock } from "./Dock";
import { Sidebar } from "./Sidebar";
import { ReminderAgent } from "./ReminderAgent";
import { Logo } from "./Logo";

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
  const t = useT();
  return (
    <div className="mx-auto w-full max-w-[1180px] px-4 pt-8 sm:px-6 lg:px-8" role="status">
      <span className="sr-only">{t("shell.opening")}</span>
      <div aria-hidden>
        <div className="shimmer h-4 w-32 rounded-full" />
        <div className="shimmer mt-3 h-9 w-56 rounded-full" />
        <div className="mt-8 grid gap-4 lg:grid-cols-3">
          <div className="glass shimmer h-56 rounded-(--radius-card) lg:col-span-2" />
          <div className="glass shimmer h-56 rounded-(--radius-card)" />
          <div className="glass shimmer h-44 rounded-(--radius-card)" />
          <div className="glass shimmer h-44 rounded-(--radius-card) lg:col-span-2" />
        </div>
      </div>
    </div>
  );
}

function OpeningExperience() {
  const t = useT();
  const hydrated = useStore((s) => s.hydrated);
  const needsWorkspaceChoice = useStore((s) => s.needsWorkspaceChoice);
  const saveReadError = useStore((s) => s.saveStatus === "readError");
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const [leaving, setLeaving] = useState(false);
  const [hidden, setHidden] = useState(false);
  const startedAt = useRef<number | undefined>(undefined);
  const ready = hydrated || needsWorkspaceChoice || saveReadError;

  useEffect(() => {
    startedAt.current ??= Date.now();
  }, []);

  useEffect(() => {
    if (!ready) return;
    startedAt.current ??= Date.now();
    const minimumVisible = reducedMotion ? 120 : 760;
    const exitDuration = reducedMotion ? 30 : 520;
    const wait = Math.max(0, minimumVisible - (Date.now() - startedAt.current));
    const leaveTimer = window.setTimeout(() => setLeaving(true), wait);
    const hideTimer = window.setTimeout(() => setHidden(true), wait + exitDuration);
    return () => {
      window.clearTimeout(leaveTimer);
      window.clearTimeout(hideTimer);
    };
  }, [ready, reducedMotion]);

  if (hidden) return null;
  return (
    <div className={cn("opening-experience", leaving && "opening-experience-leaving")} role="status" aria-label={t("shell.opening")}>
      <div className="opening-stage">
        <div className="opening-logo-scene" aria-hidden>
          <span className="opening-ring" />
          <span className="opening-ring opening-ring-late" />
          <span className="opening-logo-well"><Logo className="size-full rounded-[24%]" /></span>
          <span className="opening-orb opening-orb-today"><SunHorizon weight="duotone" /></span>
          <span className="opening-orb opening-orb-tasks"><CheckSquare weight="duotone" /></span>
          <span className="opening-orb opening-orb-notes"><Notebook weight="duotone" /></span>
          <span className="opening-orb opening-orb-money"><Wallet weight="duotone" /></span>
        </div>
        <p className="opening-title">Personal OS</p>
        <p className="opening-subtitle">{t("shell.opening")}</p>
        <span className="opening-progress" aria-hidden><span /></span>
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

function WorkspaceStart() {
  const t = useT();
  const router = useRouter();
  const [guide, setGuide] = useState<"freelancer" | "studio">("freelancer");
  return <div className="onboarding-shell px-4">
    <Card strong className="onboarding-card">
      <div className="onboarding-layout">
        <div className="min-w-0">
          <div className="mb-5 flex items-center gap-3">
            <Logo className="onboarding-logo size-11 shrink-0" />
            <div className="min-w-0">
              <p className="text-[15px] font-semibold tracking-tight">Personal OS</p>
              <p className="mt-0.5 text-xs font-medium text-fg-subtle">{t("shell.workspace")}</p>
            </div>
          </div>
          <h1 className="max-w-md text-[28px] leading-[1.08] font-semibold tracking-[-0.045em] sm:text-[36px]">{t("onboarding.title")}</h1>
          <p className="mt-3 max-w-md text-sm leading-relaxed text-fg-muted sm:text-[15px]">{t("onboarding.description")}</p>
          <fieldset className="mt-6 min-w-0">
            <legend className="mb-2 text-sm font-semibold">{t("onboarding.guide")}</legend>
            <div className="grid grid-cols-2 gap-2">
              {(["freelancer", "studio"] as const).map((option) => <label key={option} className="min-w-0 cursor-pointer">
                <input type="radio" name="work-guide" value={option} checked={guide === option} onChange={() => setGuide(option)} className="peer sr-only" />
                <span className="flex min-h-11 items-center justify-center rounded-[12px] border border-hairline bg-glass px-2 text-center text-sm font-medium shadow-[inset_0_1px_0_var(--specular)] transition-[border-color,background,color,box-shadow] peer-checked:border-accent peer-checked:bg-accent-soft peer-checked:text-accent-text peer-checked:shadow-[inset_0_1px_0_var(--specular),0_0_0_3px_var(--accent-soft)] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent">
                  {t(`onboarding.${option}`)}
                </span>
              </label>)}
            </div>
            <p className="mt-2.5 min-h-10 text-sm leading-relaxed text-fg-muted" aria-live="polite">{t(`onboarding.${guide}Hint`)}</p>
          </fieldset>
          <ul className="mt-5 grid gap-1.5 text-sm text-fg-muted">
            {(["trustDevice", "trustOffline", "trustSync"] as const).map((key) => (
              <li key={key} className="flex items-center gap-2"><ShieldCheck aria-hidden className="size-4 shrink-0 text-success" /><span>{t(`onboarding.${key}`)}</span></li>
            ))}
          </ul>
          <div className="mt-5 border-t border-hairline pt-4">
            <p className="text-sm leading-relaxed text-fg-muted">{t("onboarding.demoHint")}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button className="min-h-11" variant="primary" onPress={() => useStore.getState().startWorkspace(true)}>{t("onboarding.sample")}</Button>
              <Button className="min-h-11" onPress={() => useStore.getState().startWorkspace(false)}>{t("onboarding.empty")}</Button>
            </div>
            <Button className="mt-2 min-h-11" variant="ghost" onPress={() => {
              useStore.getState().startWorkspace(false);
              router.push("/settings#workspace-data");
            }}><UploadSimple aria-hidden />{t("onboarding.import")}</Button>
          </div>
        </div>
        <div className="onboarding-visual" aria-hidden>
          <div className="onboarding-preview">
            <div className="preview-sidebar">
              <span />
              <i />
              <i />
              <i />
            </div>
            <div className="preview-main">
              <div className="preview-heading"><span /><b /></div>
              <div className="preview-hero">
                <div className="preview-ring"><span>14%</span></div>
                <div className="preview-lines"><i /><i /><i /></div>
              </div>
              <div className="preview-cards"><span /><span /><span /></div>
            </div>
            <div className="preview-capture">+</div>
          </div>
        </div>
      </div>
    </Card>
  </div>;
}

export function AppShell({ children }: { children: ReactNode }) {
  const t = useT();
  const hydrated = useStore((s) => s.hydrated);
  const needsWorkspaceChoice = useStore((s) => s.needsWorkspaceChoice);
  const collapsed = useStore((s) => s.settings.sidebarCollapsed);
  return (
    <div className={cn(hydrated && "workspace-frame", collapsed && "workspace-frame-collapsed")}>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:z-[60] focus:[inset-inline-start:max(1rem,env(safe-area-inset-left))] focus:top-[max(1rem,env(safe-area-inset-top))] focus:rounded-xl focus:bg-bg-elevated focus:px-4 focus:py-3 focus:text-sm focus:font-semibold" onClick={(event) => {
        const main = document.getElementById("main");
        if (!main) return;
        event.preventDefault();
        main.scrollIntoView({ block: "start" });
        main.focus({ preventScroll: true });
      }}>{t("shell.skipToContent")}</a>
      {hydrated && <Sidebar />}
      <main
        id="main"
        tabIndex={-1}
        className={cn(
          "pb-safe-dock min-h-dvh outline-none transition-[padding] duration-200 lg:pb-10",
          hydrated && (collapsed ? "lg:pl-[68px]" : "lg:pl-(--sidebar-w)"),
        )}
      >
        <StorageIssue />
        {hydrated && <BackupNudge />}
        {hydrated && <OfflineStatus />}
        {hydrated ? children : needsWorkspaceChoice ? <WorkspaceStart /> : <Skeleton />}
        {hydrated && <FocusPillSpacer />}
      </main>
      {hydrated && <FocusPill />}
      {hydrated && <ReminderAgent />}
      {hydrated && <BackupAgent />}
      {hydrated && <Dock />}
      {hydrated && <CustomizeNav />}
      {hydrated && <NavUsageAgent />}
      <OpeningExperience />
    </div>
  );
}
