"use client";

import { useRef, useState } from "react";
import { Button, Textarea } from "@/components/ui/primitives";
import { ArrowSquareOut, Check, ShieldCheck, Sparkle, Trash, WarningCircle } from "@/components/icons";
import { styleLint, templateDraft, type Draft } from "@/lib/ai/draft";
import { exampleInput, modelDraft } from "@/lib/ai/run";
import { TASK_AREA } from "@/lib/ai/policy";
import { useLocale, useT } from "@/lib/i18n";
import { addVoiceSample, type VoiceKind } from "@/lib/voice";
import { useStore } from "@/lib/store";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

/**
 * Wherever a client message is drafted: template first, an optional rewrite by
 * the provider the AI policy allows, warnings on style, and "save the
 * correction as a voice sample". Every outcome (approved / edited / discarded)
 * is recorded as an AI eval example.
 */
export function DraftPanel({ kind, context, subject }: { kind: VoiceKind; context: Record<string, string>; subject?: string }) {
  const t = useT();
  const locale = useLocale();
  const profile = useStore((s) => s.voice[0]);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Draft>();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [cloudHint, setCloudHint] = useState<"failed" | "access" | "limit" | "unavailable" | "noToken" | "blocked">();
  const [prevText, setPrevText] = useState<string>();
  /** One outcome per generated draft; resets when a new draft is made. */
  const recorded = useRef(false);
  /** Overwrites never silently drop manual edits: the replaced text stays one click away. */
  const overwrite = (next: string) => { if (text && text !== next) setPrevText(text); setText(next); };

  const lint = () => (profile ? styleLint(text, profile, kind) : []);
  const warnings = lint();

  const record = (outcome: "approved" | "edited" | "rejected", providerOverride?: string) => {
    if (recorded.current || !draft) return;
    recorded.current = true;
    useStore.getState().recordAiExample({
      task: kind,
      area: TASK_AREA[kind],
      provider: providerOverride ?? draft.provider,
      model: providerOverride ?? draft.provider,
      input: exampleInput({ kind, locale, context, voice: profile }),
      output: draft.text,
      outcome,
      ...(outcome === "edited" ? { final: text } : {}),
    });
  };

  const make = async (model: boolean) => {
    setBusy(true);
    setCloudHint(undefined);
    try {
      if (model) {
        const next = await modelDraft({ kind, locale, context, voice: profile }, AbortSignal.timeout(60_000));
        recorded.current = false;
        overwrite(next.text);
        setDraft(next);
      } else {
        const next = templateDraft({ kind, locale, context, voice: profile });
        recorded.current = false;
        overwrite(next.text);
        setDraft(next);
      }
    } catch (error) {
      const code = error instanceof Error ? error.message : "";
      setCloudHint(["access", "limit", "noToken", "unavailable", "blocked"].includes(code) ? code as typeof cloudHint : "failed");
    } finally {
      setBusy(false);
    }
  };

  const saveExample = () => {
    if (!profile) return;
    useStore.getState().saveVoice(addVoiceSample(profile, { kind, text, source: "correction" }));
    record("edited");
    toast.success(t("voice.sampleSaved"));
  };

  /** Kept text that is byte-identical to the template counts as the template's outcome, not the model's. */
  const recordKept = () => {
    if (!draft) return;
    const isTemplate = draft.provider !== "template" && text === templateDraft({ kind, locale, context, voice: profile }).text;
    record(isTemplate || text === draft.text ? "approved" : "edited", isTemplate ? "template" : undefined);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      recordKept();
      toast.success(t("jobs.copied"));
    } catch { toast.error(t("jobs.copyFailed")); }
  };

  const mailto = () => {
    recordKept();
    // URLSearchParams encodes spaces as "+", which mail clients print literally — use percent encoding.
    const q = [subject ? `subject=${encodeURIComponent(subject)}` : "", `body=${encodeURIComponent(text)}`].filter(Boolean).join("&");
    window.open(`mailto:?${q}`, "_self");
  };

  const discard = () => {
    record("rejected");
    setDraft(undefined);
    setText("");
    setPrevText(undefined);
    setOpen(false);
  };

  if (!open) {
    return <Button variant="glass" size="sm" onPress={() => { setOpen(true); if (!draft) void make(false); }}><Sparkle />{t(`voice.draft.${kind}`)}</Button>;
  }

  return (
    <div className="mb-16 rounded-2xl border border-hairline bg-bg-elevated p-4 sm:mb-2" data-testid="draft-panel">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold">{t(`voice.draft.${kind}`)}</p>
        <span className={cn("inline-flex items-center gap-1 text-xs", draft?.provider === "cloud" ? "text-warning" : "text-success")} data-testid="draft-privacy">
          {draft?.provider === "cloud" ? <WarningCircle aria-hidden className="size-3.5" /> : <ShieldCheck aria-hidden className="size-3.5" />}
          {draft?.provider === "cloud" ? t("voice.provider.cloud") : draft?.provider === "lan" ? t("voice.provider.lan") : draft?.provider === "webgpu" ? t("voice.provider.webgpu") : t("voice.provider.template")}
        </span>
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
        <Button variant="ghost" size="sm" onPress={discard}><Trash />{t("voice.discard")}</Button>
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
