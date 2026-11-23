"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/primitives";
import { TimeInput } from "@/components/ui/date-fields";
import { useT } from "@/lib/i18n";
import { useReminders } from "@/lib/reminders-device";
import { useSync } from "@/lib/sync/client";
import { parsePushState, pushSnapshot, pushSupported, pushWorkerReady, savePushFromClick, stopPush, subscribePushState } from "@/lib/web-push/device";

export function WebPushSettings({ onPermissionChange }: { onPermissionChange: (permission: NotificationPermission) => void }) {
  const t = useT();
  const localTime = useReminders((state) => state.time);
  const signedIn = useSync((state) => !!state.email);
  const saved = parsePushState(useSyncExternalStore(subscribePushState, pushSnapshot, () => null));
  const [supported] = useState(pushSupported);
  const [registration, setRegistration] = useState<ServiceWorkerRegistration | null>(null);
  const [time, setTime] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<"reminders.pushFailed" | "reminders.pushRemovalPending" | null>(null);
  const timeValue = time ?? saved?.time ?? localTime;

  useEffect(() => {
    if (!supported) return;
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
  }, [supported]);

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(interval);
  }, []);

  const enable = () => {
    if (!registration || !timeValue) return;
    setBusy(true);
    setMessage(null);
    void savePushFromClick(registration, timeValue)
      .then(() => setTime(null), () => setMessage("reminders.pushFailed"))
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

  const savedStatus = saved?.status === "stopping" ? "reminders.pushRemovalPending"
    : saved?.status === "pending" ? "reminders.pushUnconfirmed"
    : !saved ? null
    : saved.expiresAt <= now ? "reminders.pushExpired"
    : saved.startsAt > now ? "reminders.pushStartsTomorrow" : "reminders.pushActive";

  return (
    <section className="mt-4 border-t border-border pt-4" aria-labelledby="closed-reminders-title">
      <h3 id="closed-reminders-title" className="text-sm font-medium">{t("reminders.pushTitle")}</h3>
      <p className="my-2 text-[13px] text-fg-muted">{t("reminders.pushHint")}</p>
      {!supported ? <p className="text-[13px] text-fg-muted">{t("reminders.pushUnsupported")}</p>
        : !signedIn ? <p className="text-[13px] text-fg-muted">{t("reminders.pushSignIn")}</p>
        : <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm">
            {t("reminders.pushTime")}
            <TimeInput aria-label={t("reminders.pushTime")} value={timeValue} className="w-32" onChange={setTime} />
          </label>
          <Button type="button" disabled={!registration || busy || !timeValue || saved?.status === "stopping"} onClick={enable}>
            {t(saved ? "reminders.pushSave" : "reminders.pushEnable")}
          </Button>
        </div>}
      {supported && signedIn && !registration && <p className="mt-2 text-[13px] text-fg-muted">{t("reminders.pushWorkerWaiting")}</p>}
      {saved && <Button type="button" variant="ghost" className="mt-2" disabled={busy} onClick={disable}>{t("reminders.pushDisable")}</Button>}
      {(message || savedStatus) && <p role="status" className="mt-2 text-[13px] text-fg-muted">{t(message ?? savedStatus!)}</p>}
    </section>
  );
}
