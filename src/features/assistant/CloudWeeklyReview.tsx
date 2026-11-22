"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Trophy } from "@/components/icons";
import { Button, Card, Field, Input, Textarea } from "@/components/ui/primitives";
import { askWeeklyReview, CLOUD_DRAFT_BODY_LIMIT, CLOUD_DRAFT_TITLE_LIMIT, CLOUD_MESSAGE_LIMIT, type WeeklyReviewDraft } from "@/lib/assistant-client";
import { useLocale, useT } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import type { Note } from "@/lib/types";

export function CloudWeeklyReview({ notes, access }: { notes: Note[]; access: string }) {
  const t = useT();
  const locale = useLocale();
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const [reflection, setReflection] = useState("");
  const [includeNotes, setIncludeNotes] = useState(false);
  const [draft, setDraft] = useState<WeeklyReviewDraft>();
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<"access" | "limit" | "failed">();
  const active = useRef<AbortController | null>(null);
  const approvedNotes = includeNotes ? notes : [];
  const canGenerate = !!access.trim() && (!!reflection.trim() || approvedNotes.length > 0);
  useEffect(() => () => active.current?.abort(), []);

  async function generate() {
    if (!canGenerate || active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setError(undefined);
    setSaved(false);
    try {
      const result = await askWeeklyReview(reflection.trim() || t("assistant.prompt.week.text"), locale, access.trim(), controller.signal, approvedNotes);
      if (!controller.signal.aborted) setDraft(result);
    } catch (error) {
      if (controller.signal.aborted) return;
      const code = error instanceof Error ? error.message : "";
      setError(code === "access" || code === "limit" ? code : "failed");
    } finally {
      active.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  function save() {
    if (!draft?.title.trim() || !draft.body.trim()) return;
    useStore.getState().addNote({ title: draft.title.trim(), body: draft.body.trim() });
    setDraft(undefined);
    setReflection("");
    setIncludeNotes(false);
    setSaved(true);
  }

  return (
    <>
      <Button className="self-start" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(!open)}>
        <Trophy />
        {t("assistant.weekly.open")}
      </Button>
      <div id={panelId} hidden={!open}>
        {open && (
          <Card className="space-y-3">
            {draft ? (
              <>
                <h2 className="text-sm font-semibold">{t("assistant.weekly.draft")}</h2>
                <p className="text-sm text-fg-muted">{t("assistant.weekly.editHint")}</p>
                <Field label={t("assistant.weekly.title")}>
                  <Input value={draft.title} maxLength={CLOUD_DRAFT_TITLE_LIMIT} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
                </Field>
                <Field label={t("assistant.weekly.body")}>
                  <Textarea rows={7} value={draft.body} maxLength={CLOUD_DRAFT_BODY_LIMIT} onChange={(e) => setDraft({ ...draft, body: e.target.value })} />
                </Field>
                <div className="flex flex-wrap gap-2">
                  <Button variant="primary" onClick={save} disabled={!draft.title.trim() || !draft.body.trim()}>{t("assistant.weekly.save")}</Button>
                  <Button variant="ghost" onClick={() => setDraft(undefined)}>{t("assistant.weekly.discard")}</Button>
                </div>
              </>
            ) : (
              <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void generate(); }}>
                <p className="text-sm text-fg-muted">{t("assistant.weekly.shareHint")}</p>
                <Field label={t("assistant.weekly.reflection")}>
                  <Textarea rows={4} maxLength={CLOUD_MESSAGE_LIMIT} value={reflection} disabled={busy} onChange={(e) => setReflection(e.target.value)} />
                </Field>
                {notes.length > 0 && (
                  <label className="flex items-start gap-2 text-sm">
                    <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-current" checked={includeNotes} disabled={busy} onChange={(e) => setIncludeNotes(e.target.checked)} />
                    {t("assistant.weekly.includeNotes", { count: notes.length })}
                  </label>
                )}
                {error && <p role="alert" className="text-sm text-danger">{t(`assistant.cloud.${error}`)}</p>}
                {saved && <p role="status" className="text-sm text-success">{t("assistant.weekly.saved")}</p>}
                <Button type="submit" variant="primary" disabled={!canGenerate || busy}>
                  {t(busy ? "assistant.thinking" : "assistant.weekly.generate")}
                </Button>
              </form>
            )}
          </Card>
        )}
      </div>
    </>
  );
}
