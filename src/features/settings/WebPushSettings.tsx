"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { CheckCircle, Lock, Moon, PaperPlaneTilt, WarningCircle } from "@/components/icons";
import { Switch } from "@/components/ui/overlays";
import { Badge, Button, Segmented } from "@/components/ui/primitives";
import { TimeInput } from "@/components/ui/date-fields";
import { inClockRange } from "@/lib/dates";
import { useT } from "@/lib/i18n";
import type { MessageKey } from "@/lib/locales/en";
import { pushDigests, useReminders } from "@/lib/reminders-device";
import { useStore } from "@/lib/store";
import { useSync } from "@/lib/sync/client";
import { cn } from "@/lib/utils";
import {
  fetchPushStatus, parsePushPrefs, parsePushState, pushClientStatus, pushConfigured, pushPrefsSnapshot, pushSnapshot, pushSupported,
  pushWorkerReady, savePushFromClick, savePushPrefs, sendTestPush, stopPush, subscribePushState, syncPushPrefs, type PushStatus,
} from "@/lib/web-push/device";

type Message = "reminders.pushFailed" | "reminders.pushRemovalPending" | "reminders.pushTestSent" | "reminders.pushTestLater" | "reminders.pushTestFailed";

function useWorkerRegistration(enabled: boolean) {
  const [registration, setRegistration] = useState<ServiceWorkerRegistration | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let mounted = true;
    let active: ServiceWorker | null = null;
    const refresh = () => {
      void navigator.serviceWorker.ready.then((worker) => {
        if (!mounted) return;
        active?.removeEventListener("statechange", refresh);
        active = worker.active;
        if (active?.state === "activating") active.addEventListener("statechange", refresh);
        setRegistration(pushWorkerReady(worker) ? worker : null);
      });
    };
    refresh();
    navigator.serviceWorker.addEventListener("controllerchange", refresh);
    return () => {
      mounted = false;
      active?.removeEventListener("statechange", refresh);
      navigator.serviceWorker.removeEventListener("controllerchange", refresh);
    };
  }, [enabled]);
  return registration;
}

function StatusItem({ ok, label }: { ok: boolean | null; label: string }) {
  const t = useT();
  return (
    <li className="flex items-center gap-2 text-[13px]">
      {ok ? <CheckCircle weight="fill" className="size-4 shrink-0 text-success" aria-hidden />
        : <WarningCircle weight={ok === null ? "regular" : "fill"} className={cn("size-4 shrink-0", ok === null ? "text-fg-subtle" : "text-warning")} aria-hidden />}
      <span className="min-w-0 flex-1">{label}</span>
      <span className={cn("shrink-0 text-xs", ok ? "text-fg-muted" : ok === null ? "text-fg-subtle" : "text-warning")}>
        {t(ok ? "reminders.statusReady" : ok === null ? "reminders.statusUnknown" : "reminders.statusMissing")}
      </span>
    </li>
  );
}

function SetupStatus({ supported, signedIn }: { supported: boolean; signedIn: boolean }) {
  const t = useT();
  const [server, setServer] = useState<PushStatus | null | undefined>(undefined);
  useEffect(() => {
    let mounted = true;
    const load = () => { void fetchPushStatus().then((status) => { if (mounted) setServer(status); }); };
    load();
    window.addEventListener("online", load);
    return () => { mounted = false; window.removeEventListener("online", load); };
  }, []);
  const known = (value: boolean | undefined) => value ?? null;
  const items: [boolean | null, MessageKey][] = [
    [pushClientStatus.publicKey, "reminders.statusPublicKey"],
    [known(server?.vapid), "reminders.statusVapid"],
    [known(server?.scheduler), "reminders.statusScheduler"],
    [pushClientStatus.sync && known(server?.database), "reminders.statusDatabase"],
    [known(server?.pilot), "reminders.statusPilot"],
    [pushClientStatus.worker && supported, "reminders.statusBrowser"],
    [signedIn, "reminders.statusSignedIn"],
  ];
  return (
    <details className="group rounded-xl border border-hairline bg-fill/60 px-3 py-2.5" open={!pushConfigured || undefined}>
      <summary className="cursor-pointer text-[13px] font-medium select-none">{t("reminders.statusTitle")}</summary>
      <ul className="mt-2.5 flex flex-col gap-2" aria-label={t("reminders.statusTitle")}>
        {items.map(([ok, label]) => <StatusItem key={label} ok={ok} label={t(label)} />)}
      </ul>
      <p className="mt-2.5 text-xs text-fg-subtle">{t(server === null ? "reminders.statusOffline" : "reminders.statusHint")}</p>
    </details>
  );
}

export function WebPushSettings({ onPermissionChange }: { onPermissionChange: (permission: NotificationPermission) => void }) {
  const t = useT();
  const localTime = useReminders((state) => state.time);
  const signedIn = useSync((state) => !!state.email);
  const hydrated = useStore((state) => state.hydrated);
  const saved = parsePushState(useSyncExternalStore(subscribePushState, pushSnapshot, () => null));
  const prefs = parsePushPrefs(useSyncExternalStore(subscribePushState, pushPrefsSnapshot, () => null));
  const [supported] = useState(pushSupported);
  const registration = useWorkerRegistration(supported && pushConfigured);
  const [time, setTime] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const timeValue = time ?? saved?.time ?? localTime;
  const ready = pushConfigured && supported && signedIn;
  const active = saved?.status === "active" && saved.expiresAt > now;

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(interval);
  }, []);

  const sync = () => { if (navigator.onLine) void syncPushPrefs(pushDigests()).catch(() => {}); };
  const enable = () => {
    if (!registration || !timeValue) return;
    setBusy(true);
    setMessage(null);
    // Subscribing must start inside this click handler for Safari.
    void savePushFromClick(registration, timeValue)
      .then(() => { setTime(null); sync(); }, () => setMessage("reminders.pushFailed"))
      .finally(() => {
        onPermissionChange(Notification.permission);
        setBusy(false);
      });
  };
  const disable = () => {
    setBusy(true);
    setMessage(null);
    void stopPush()
      .then((removed) => { if (!removed) setMessage("reminders.pushRemovalPending"); }, () => setMessage("reminders.pushRemovalPending"))
      .finally(() => setBusy(false));
  };
  const test = () => {
    setBusy(true);
    setMessage(null);
    void sendTestPush()
      .then((result) => setMessage(result === "sent" ? "reminders.pushTestSent" : result === "tryLater" ? "reminders.pushTestLater" : "reminders.pushTestFailed"))
      .finally(() => setBusy(false));
  };
  const updatePrefs = (patch: Parameters<typeof savePushPrefs>[0]) => { savePushPrefs(patch); sync(); };

  const savedStatus = saved?.status === "stopping" ? "reminders.pushRemovalPending"
    : saved?.status === "pending" ? "reminders.pushUnconfirmed"
    : !saved ? null
    : saved.expiresAt <= now ? "reminders.pushExpired"
    : saved.startsAt > now ? "reminders.pushStartsTomorrow" : "reminders.pushActive";
  const badge: MessageKey = !saved ? "reminders.pushOff" : active ? "reminders.pushOn"
    : saved.status === "stopping" ? "reminders.pushStopping" : saved.status === "pending" ? "reminders.pushPending" : "reminders.pushExpiredBadge";
  const quiet = prefs.quietStart !== null && prefs.quietEnd !== null;
  const silenced = quiet && timeValue && inClockRange(prefs.quietStart!, prefs.quietEnd!, timeValue);
  const digest = hydrated ? pushDigests()[0] : undefined;
  const preview = prefs.privatePayload || !digest ? t("reminders.pushPreviewPrivate")
    : t("reminders.pushPreviewCounts", { tasks: digest.tasks, habits: digest.habits, meetings: digest.meetings });

  return (
    <section className="mt-5 flex flex-col gap-4 border-t border-hairline pt-5" aria-labelledby="closed-reminders-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 id="closed-reminders-title" className="text-[14.5px] font-medium">{t("reminders.pushTitle")}</h3>
            <Badge color={active ? "var(--success)" : saved ? "var(--warning)" : undefined} data-testid="push-badge">{t(badge)}</Badge>
          </div>
          <p className="mt-1 text-[13px] text-fg-muted">{t("reminders.pushHint")}</p>
        </div>
        <Switch
          aria-label={t("reminders.pushToggle")}
          checked={!!saved && saved.status !== "stopping"}
          disabled={!ready || busy || saved?.status === "stopping" || (!saved && !registration)}
          onCheckedChange={(checked) => { if (checked) enable(); else disable(); }}
        />
      </div>

      {!supported ? <p className="text-[13px] text-fg-muted">{t("reminders.pushUnsupported")}</p>
        : pushConfigured && !signedIn ? <p className="text-[13px] text-fg-muted">{t("reminders.pushSignIn")}</p>
        : pushConfigured && !registration ? <p className="text-[13px] text-fg-muted">{t("reminders.pushWorkerWaiting")}</p> : null}

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-2 rounded-xl border border-hairline p-3">
          <span className="text-xs font-medium text-fg-muted">{t("reminders.pushTime")}</span>
          <div className="flex flex-wrap items-center gap-2">
            <TimeInput aria-label={t("reminders.pushTime")} value={timeValue} className="w-32" disabled={!ready} onChange={setTime} />
            {saved && time !== null && time !== saved.time && (
              <Button size="sm" variant="primary" disabled={!registration || busy || saved.status === "stopping"} onClick={enable}>{t("reminders.pushSave")}</Button>
            )}
            {saved && saved.expiresAt <= now && time === null && (
              <Button size="sm" disabled={!registration || busy} onClick={enable}>{t("reminders.pushRenew")}</Button>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-2 rounded-xl border border-hairline p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-medium text-fg-muted"><Moon className="size-3.5" aria-hidden />{t("reminders.quietHours")}</span>
            <Switch
              aria-label={t("reminders.quietHours")}
              checked={quiet}
              className="origin-right scale-[0.82]"
              onCheckedChange={(checked) => updatePrefs(checked ? { quietStart: "22:00", quietEnd: "07:00" } : { quietStart: null, quietEnd: null })}
            />
          </div>
          {quiet ? (
            <div className="flex flex-wrap items-center gap-2 text-[13px]">
              <TimeInput aria-label={t("reminders.quietFrom")} value={prefs.quietStart!} className="w-28"
                onChange={(value) => { if (value !== prefs.quietEnd) updatePrefs({ quietStart: value }); }} />
              <span className="text-fg-subtle" aria-hidden>–</span>
              <TimeInput aria-label={t("reminders.quietTo")} value={prefs.quietEnd!} className="w-28"
                onChange={(value) => { if (value !== prefs.quietStart) updatePrefs({ quietEnd: value }); }} />
            </div>
          ) : <p className="text-[13px] text-fg-subtle">{t("reminders.quietOff")}</p>}
          {silenced && <p role="status" className="text-xs text-warning">{t("reminders.quietCovers")}</p>}
        </div>
      </div>

      <div className="flex flex-col gap-2.5 rounded-xl border border-hairline p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-xs font-medium text-fg-muted"><Lock className="size-3.5" aria-hidden />{t("reminders.payload")}</span>
          <Segmented
            label={t("reminders.payload")}
            value={prefs.privatePayload ? "private" : "counts"}
            onChange={(value) => updatePrefs({ privatePayload: value === "private" })}
            options={[{ value: "private", label: t("reminders.payloadPrivate") }, { value: "counts", label: t("reminders.payloadCounts") }]}
          />
        </div>
        <div className="rounded-lg bg-fill px-3 py-2" aria-live="polite">
          <p className="text-xs font-medium">Personal OS</p>
          <p className="text-[13px] text-fg-muted" data-testid="push-preview">{preview}</p>
        </div>
        <p className="text-xs text-fg-subtle">{t(prefs.privatePayload ? "reminders.payloadPrivateHint" : "reminders.payloadCountsHint")}</p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button disabled={!active || busy || !navigator.onLine} onClick={test}>
          <PaperPlaneTilt aria-hidden />{t("reminders.pushTest")}
        </Button>
        {!active && <span className="text-xs text-fg-subtle">{t("reminders.pushTestHint")}</span>}
      </div>

      {(message || savedStatus) && <p role="status" className="text-[13px] text-fg-muted">{t(message ?? savedStatus!)}</p>}

      <SetupStatus supported={supported} signedIn={signedIn} />
    </section>
  );
}
