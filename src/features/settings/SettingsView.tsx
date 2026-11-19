"use client";

import { ArrowCounterClockwise, Check, Database, Desktop, DeviceMobile, DownloadSimple, Export, HardDrives, Moon, Palette, Sun, Translate, Trash, UploadSimple, User, WifiSlash } from "@phosphor-icons/react";
import { useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Page } from "@/components/shell/Page";
import { Dialog } from "@/components/ui/overlays";
import { Button, Card, CardHeader, Input, Segmented } from "@/components/ui/primitives";
import { ACCENTS } from "@/lib/accents";
import { dayKey } from "@/lib/dates";
import { isAppData } from "@/lib/domain";
import { useOnline } from "@/lib/hooks";
import { useT } from "@/lib/i18n";
import { promptInstall, useInstallState } from "@/lib/pwa";
import { snapshot, useStore } from "@/lib/store";
import type { AccentId, Locale, ThemeMode } from "@/lib/types";
import { cn } from "@/lib/utils";

function Row({ label, hint, children }: { label: ReactNode; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2.5 border-t border-hairline py-3.5 first:border-t-0 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <div className="min-w-0">
        <p className="text-[14.5px] font-medium">{label}</p>
        {hint && <p className="mt-0.5 text-[13px] text-fg-muted">{hint}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

export function SettingsView() {
  const t = useT();
  const settings = useStore((s) => s.settings);
  const { setSettings, replaceData, resetToSample, clearAll } = useStore.getState();
  const install = useInstallState();
  const online = useOnline();
  const fileRef = useRef<HTMLInputElement>(null);
  const [confirm, setConfirm] = useState<"sample" | "clear" | null>(null);

  const exportData = () => {
    const blob = new Blob([JSON.stringify({ app: "personal-os", version: 1, exportedAt: new Date().toISOString(), data: snapshot(useStore.getState()) }, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `personal-os-${dayKey()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const importData = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text());
      const data = parsed?.data ?? parsed;
      if (!isAppData(data)) throw new Error("shape");
      replaceData(data);
      toast.success(t("settings.imported"));
    } catch {
      toast.error(t("settings.importFailed"));
    }
  };

  return (
    <Page title={t("nav.settings")} subtitle={online ? t("settings.subtitle") : t("settings.offline")}>
      <div className="mx-auto flex max-w-3xl flex-col gap-4">
        <Card>
          <CardHeader icon={<Palette />} title={t("settings.appearance")} />
          <Row label={t("settings.theme")} hint={t("settings.themeHint")}>
            <Segmented<ThemeMode>
              label={t("settings.theme")}
              value={settings.theme}
              onChange={(theme) => setSettings({ theme })}
              options={[
                { value: "system", label: t("settings.theme.system"), icon: <Desktop /> },
                { value: "light", label: t("settings.theme.light"), icon: <Sun /> },
                { value: "dark", label: t("settings.theme.dark"), icon: <Moon /> },
              ]}
            />
          </Row>
          <Row label={t("settings.accent")}>
            <div role="radiogroup" aria-label={t("settings.accent")} className="flex gap-2.5">
              {(Object.keys(ACCENTS) as AccentId[]).map((id) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={settings.accent === id}
                  aria-label={t(`accent.${id}`)}
                  title={t(`accent.${id}`)}
                  onClick={() => setSettings({ accent: id })}
                  className="grid size-8 place-items-center rounded-full text-white transition-transform hover:scale-110"
                  style={{ background: ACCENTS[id].swatch }}
                >
                  {settings.accent === id && <Check className="size-4" weight="bold" />}
                </button>
              ))}
            </div>
          </Row>
        </Card>

        <Card>
          <CardHeader icon={<User />} title={t("settings.general")} />
          <Row label={t("settings.name")} hint={t("settings.nameHint")}>
            <Input value={settings.name} onChange={(e) => setSettings({ name: e.target.value })} placeholder={t("settings.namePlaceholder")} aria-label={t("settings.name")} className="sm:w-56" />
          </Row>
          <Row label={<span className="flex items-center gap-2"><Translate className="size-4 text-fg-muted" />{t("settings.language")}</span>}>
            <Segmented<Locale>
              label={t("settings.language")}
              value={settings.locale}
              onChange={(locale) => setSettings({ locale })}
              options={[
                { value: "cs", label: "Čeština" },
                { value: "en", label: "English" },
              ]}
            />
          </Row>
          <Row label={t("settings.weekStart")}>
            <Segmented<"0" | "1">
              label={t("settings.weekStart")}
              value={`${settings.weekStartsOn}`}
              onChange={(v) => setSettings({ weekStartsOn: Number(v) as 0 | 1 })}
              options={[
                { value: "1", label: t("settings.monday") },
                { value: "0", label: t("settings.sunday") },
              ]}
            />
          </Row>
        </Card>

        <Card>
          <CardHeader icon={<DeviceMobile />} title={t("settings.install")} />
          <Row
            label={install === "installed" ? t("settings.installed") : t("settings.installApp")}
            hint={install === "ios" ? <span className="inline-flex flex-wrap items-center gap-1">{t("settings.installIos")} <Export className="inline size-3.5" /></span> : install === "unavailable" ? t("settings.installUnavailable") : t("settings.installHint")}
          >
            {install === "available" && (
              <Button variant="primary" onClick={() => void promptInstall()}>
                <HardDrives />
                {t("settings.installButton")}
              </Button>
            )}
            {install === "installed" && <Check className="size-5 text-success" />}
          </Row>
          <Row label={t("settings.offlineTitle")} hint={t("settings.offlineHint")}>
            <WifiSlash className={cn("size-5", online ? "text-fg-subtle" : "text-warning")} />
          </Row>
        </Card>

        <Card>
          <CardHeader icon={<Database />} title={t("settings.data")} />
          <Row label={t("settings.export")} hint={t("settings.exportHint")}>
            <div className="flex gap-2">
              <Button onClick={exportData}>
                <DownloadSimple />
                {t("settings.exportButton")}
              </Button>
              <Button onClick={() => fileRef.current?.click()}>
                <UploadSimple />
                {t("settings.importButton")}
              </Button>
              <input
                ref={fileRef}
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void importData(file);
                  e.target.value = "";
                }}
              />
            </div>
          </Row>
          <Row label={t("settings.sample")} hint={t("settings.sampleHint")}>
            <Button onClick={() => setConfirm("sample")}>
              <ArrowCounterClockwise />
              {t("settings.sampleButton")}
            </Button>
          </Row>
          <Row label={t("settings.clear")} hint={t("settings.clearHint")}>
            <Button variant="danger" onClick={() => setConfirm("clear")} className="border border-danger/25">
              <Trash />
              {t("settings.clearButton")}
            </Button>
          </Row>
        </Card>

        <p className="px-1 text-center text-xs text-fg-subtle">Personal OS · {t("settings.about")}</p>
      </div>

      <Dialog open={confirm !== null} onOpenChange={(o) => !o && setConfirm(null)} title={confirm === "clear" ? t("settings.clearConfirm") : t("settings.sampleConfirm")} description={t("settings.confirmHint")}>
        <div className="flex justify-end gap-2">
          <Button onClick={() => setConfirm(null)}>{t("common.cancel")}</Button>
          <Button
            variant="primary"
            className={confirm === "clear" ? "bg-danger text-white shadow-none" : undefined}
            onClick={() => {
              if (confirm === "clear") clearAll();
              else resetToSample();
              setConfirm(null);
              toast.success(t("settings.done"));
            }}
          >
            {confirm === "clear" ? t("settings.clearButton") : t("settings.sampleButton")}
          </Button>
        </div>
      </Dialog>
    </Page>
  );
}
