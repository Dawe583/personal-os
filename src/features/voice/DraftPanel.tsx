"use client";

import { useState } from "react";
import { Button, Textarea } from "@/components/ui/primitives";
import { ArrowSquareOut, Check, Sparkle, WarningCircle } from "@/components/icons";
import { cloudSamples, styleLint, templateDraft, type Draft } from "@/lib/ai/draft";
import { readVoiceCloudToken } from "./cloudToken";
import { askVoiceDraft, isAssistantConfigured } from "@/lib/assistant-client";
import { useLocale, useT } from "@/lib/i18n";
import { addVoiceSample, type VoiceKind } from "@/lib/voice";
import { useStore } from "@/lib/store";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

/**
 * Wherever a client message is drafted: template first, optional cloud rewrite,
 * warnings on style, and "save the correction as a voice sample".
 */
export function DraftPanel({ kind, context, subject }: { kind: VoiceKind; context: Record<string, string>; subject?: string }) {
  const t = useT();
  const locale = useLocale();
  const profile = useStore((s) => s.voice[0]);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Draft>();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [cloudHint, setCloudHint] = useState<"failed" | "access" | "limit" | "unavailable" | "noToken">();
  const [prevText, setPrevText] = useState<string>();
  /** Overwrites never silently drop manual edits: the replaced text stays one click away. */
  const overwrite = (next: string) => { if (text && text !== next) setPrevText(text); setText(next); };

  const lint = () => (profile ? styleLint(text, profile, kind) : []);
  const warnings = lint();

  const make = async (cloud: boolean) => {
    setBusy(true);
    setCloudHint(undefined);
    try {
      if (cloud) {
        const access = readVoiceCloudToken();
        if (!access) { setCloudHint("noToken"); return; }
        const ok = await isAssistantConfigured(AbortSignal.timeout(4000));
        if (!ok) { setCloudHint("unavailable"); return; }
        const body = await askVoiceDraft({
          kind,
          context,
          voice: profile ? {
            address: profile.address,
            length: profile.length,
            greeting: profile.greeting,
            signOff: profile.signOff,
            banned: profile.banned,
            samples: cloudSamples(profile, kind).map((s) => s.text),
          } : undefined,
        }, locale, access, AbortSignal.timeout(60_000));
        overwrite(body);
        setDraft({ text: body, provider: "cloud", warnings: profile ? styleLint(body, profile, kind) : [] });
      } else {
        const next = templateDraft({ kind, locale, context, voice: profile });
        overwrite(next.text);
        setDraft(next);
      }
    } catch (error) {
      const code = error instanceof Error ? error.message : "";
      setCloudHint(code === "access" || code === "limit" ? code : "failed");
    } finally {
      setBusy(false);
    }
  };

  const saveExample = () => {
    if (!profile) return;
    useStore.getState().saveVoice(addVoiceSample(profile, { kind, text, source: "correction" }));
    toast.success(t("voice.sampleSaved"));
  };

  const copy = async () => {
    try { await navigator.clipboard.writeText(text); toast.success(t("jobs.copied")); }
    catch { toast.error(t("jobs.copyFailed")); }
  };

  const mailto = () => {
    // URLSearchParams encodes spaces as "+", which mail clients print literally — use percent encoding.
    const q = [subject ? `subject=${encodeURIComponent(subject)}` : "", `body=${encodeURIComponent(text)}`].filter(Boolean).join("&");
    window.open(`mailto:?${q}`, "_self");
  };

  if (!open) {
    return <Button variant="glass" size="sm" onPress={() => { setOpen(true); if (!draft) void make(false); }}><Sparkle />{t(`voice.draft.${kind}`)}</Button>;
  }

  return (
    <div className="mb-16 rounded-2xl border border-hairline bg-bg-elevated p-4 sm:mb-2" data-testid="draft-panel">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold">{t(`voice.draft.${kind}`)}</p>
        <span className="text-xs text-fg-subtle">{draft?.provider === "cloud" ? t("voice.provider.cloud") : t("voice.provider.template")}</span>
      </div>
      <Textarea aria-label={t("voice.panelTitle")} rows={8} maxLength={8000} value={text} onChange={(e) => setText(e.target.value)} className="text-sm leading-relaxed" data-testid="draft-text" />
      {warnings.length > 0 && (
        <ul className="mt-3 space-y-1.5" data-testid="draft-warnings">
          {warnings.map((w, i) => (
            <li key={i} className={cn("flex items-start gap-2 rounded-lg bg-warning/10 px-3 py-1.5 text-xs text-warning")}>
              <WarningCircle className="mt-0.5 size-3.5 shrink-0" />{t(`voice.warn.${w.code}`, { detail: w.detail ?? "" })}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="glass" size="sm" onPress={copy}>{t("voice.copy")}</Button>
        <Button variant="glass" size="sm" onPress={mailto}><ArrowSquareOut />{t("voice.openMail")}</Button>
        <Button variant="ghost" size="sm" isDisabled={!profile || !text.trim() || text === draft?.text} onPress={saveExample}><Check />{t("voice.saveExample")}</Button>
        {prevText !== undefined && prevText !== text && <Button variant="ghost" size="sm" onPress={() => { const cur = text; setText(prevText); setPrevText(cur); }}>{t("voice.revert")}</Button>}
      </div>
      <div className="mt-4 border-t border-hairline pt-3">
        <Button variant="glass" size="sm" isDisabled={busy} onPress={() => void make(true)}><Sparkle />{t("voice.improve")}</Button>
        {cloudHint && <p className="mt-2 text-xs text-danger">{t(`voice.cloud.${cloudHint}`)}</p>}
        {!profile && <p className="mt-2 text-xs text-fg-subtle">{t("voice.noProfile")}</p>}
      </div>
    </div>
  );
}
