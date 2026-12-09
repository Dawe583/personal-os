"use client";

import { Cloud, Database, EyeSlash, Lock, ShieldCheck, WifiSlash } from "@/components/icons";
import { Card, CardHeader } from "@/components/ui/primitives";
import { AI_AREAS, useAiSettings, type AiArea } from "@/lib/ai/policy";
import { useT } from "@/lib/i18n";
import { syncConfigured, useSync } from "@/lib/sync/client";
import { cn } from "@/lib/utils";

function Row({ icon, label, value, ok, href }: { icon: React.ReactNode; label: string; value: string; ok: boolean; href?: string }) {
  const inner = <>
    <span className="text-fg-muted">{icon}</span>
    <div className="min-w-0 flex-1">
      <p className="text-sm font-medium wrap-anywhere">{label}</p>
    </div>
    <span className={cn("shrink-0 text-xs font-medium", ok ? "text-success" : "text-fg-subtle")}>{value}</span>
  </>;
  const cls = "flex items-center gap-3 rounded-xl bg-fill px-3 py-2.5";
  return <li>{href ? <a href={href} className={cn(cls, "transition-colors hover:bg-fill-strong")}>{inner}</a> : <div className={cls}>{inner}</div>}</li>;
}

/** Settings → Ochrana dat: the air-gapped promise made visible — what never leaves the device. */
export function DataProtectionCard() {
  const t = useT();
  const ai = useAiSettings();
  const sync = useSync();
  const cloudAreas = AI_AREAS.filter((area: AiArea) => ai.areas[area].includes("cloud"));
  const syncOn = syncConfigured && !!sync.email;
  return (
    <Card data-testid="data-protection-card">
      <CardHeader title={t("privacy.title")} icon={<ShieldCheck />} />
      <p className="text-sm leading-relaxed text-fg-muted">{t("privacy.hint")}</p>
      <ul className="mt-4 space-y-2">
        <Row icon={<Database />} label={t("privacy.workspace")} value={t("privacy.onDevice")} ok />
        <Row icon={<Lock />} label={t("privacy.backup")} value={t("privacy.encrypted")} ok />
        <Row icon={<Cloud />} label={t("privacy.sync")} value={syncOn ? t("privacy.syncOn") : t("privacy.syncOff")} ok={!syncOn} href="#sync-settings" />
        <Row icon={<EyeSlash />} label={t("privacy.ai")} value={cloudAreas.length ? t("privacy.aiCloud", { count: cloudAreas.length }) : t("privacy.aiLocal")} ok={!cloudAreas.length} href="#ai-settings" />
        <Row icon={<WifiSlash />} label={t("privacy.offline")} value={t("privacy.offlineReady")} ok />
      </ul>
    </Card>
  );
}
