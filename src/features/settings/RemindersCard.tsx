"use client";

import { Bell } from "@/components/icons";

import { useState } from "react";
import { toast } from "sonner";
import { Button, Card, CardHeader } from "@/components/ui/primitives";
import { TimeInput } from "@/components/ui/date-fields";
import { useT } from "@/lib/i18n";
import { remindersSupported, saveReminderPreferences, showReminder, useReminders } from "@/lib/reminders-device";
import { useStore } from "@/lib/store";
import { pushConfigured } from "@/lib/web-push/device";
import { WebPushSettings } from "./WebPushSettings";

export function RemindersCard() {
  const t = useT();
  const prefs = useReminders();
  const [permission, setPermission] = useState(() => remindersSupported() ? Notification.permission : "unsupported");
  const [pending, setPending] = useState(false);
  const enable = async (enabled: boolean) => {
    setPending(true);
    try {
      if (!enabled) { saveReminderPreferences({ enabled: false }); return; }
      if (!remindersSupported()) {
        setPermission("unsupported");
        saveReminderPreferences({ enabled: false });
        return;
      }
      const result = await Notification.requestPermission();
      setPermission(result);
      saveReminderPreferences({ enabled: result === "granted" });
    } catch {
      toast.error(t("reminders.failed"));
    } finally {
      setPending(false);
    }
  };
  const test = async () => {
    setPending(true);
    try {
      if (!remindersSupported() || Notification.permission !== "granted") return;
      await showReminder(t("reminders.testBody"), useStore.getState().settings.locale);
      toast.success(t("reminders.testSent"));
    } catch {
      toast.error(t("reminders.failed"));
    } finally {
      setPending(false);
    }
  };
  return (
    <Card>
      <CardHeader icon={<Bell />} title={t("reminders.title")} />
      <p className="mb-4 text-[13px] text-fg-muted">{t("reminders.hint")}</p>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" role="switch" checked={prefs.enabled && permission === "granted"} disabled={pending || permission === "unsupported" || permission === "denied"} onChange={(event) => void enable(event.target.checked)} />
          {t("reminders.enabled")}
        </label>
        <label className="flex items-center gap-2 text-sm">
          {t("reminders.time")}
          <TimeInput aria-label={t("reminders.time")} value={prefs.time} className="w-32" onChange={(v) => {
            try { saveReminderPreferences({ time: v }); } catch { toast.error(t("reminders.failed")); }
          }} />
        </label>
        <Button disabled={pending || permission !== "granted"} onClick={() => void test()}>{t("reminders.test")}</Button>
      </div>
      {permission !== "granted" && <p role="status" className="mt-3 text-[13px] text-fg-muted">{t(permission === "unsupported" ? "reminders.unsupported" : permission === "denied" ? "reminders.denied" : "reminders.permission")}</p>}
      {pushConfigured && <WebPushSettings onPermissionChange={setPermission} />}
    </Card>
  );
}
