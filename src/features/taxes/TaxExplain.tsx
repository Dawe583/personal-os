"use client";

import { useEffect, useRef, useState } from "react";
import { Sparkle, WifiSlash } from "@/components/icons";
import { Button, Card, CardHeader, Field, Input, Textarea } from "@/components/ui/primitives";
import { askTaxExplain, isAssistantConfigured } from "@/lib/assistant-client";
import { TAX_EXPLAIN_TEXT_LIMIT, taxExplainPayload } from "@/lib/taxes/explain";
import type { Obligation } from "@/lib/taxes/calc";
import type { RegimeResult, TaxYear } from "@/lib/taxes/types";
import { useLocale, useT } from "@/lib/i18n";
import { useStore } from "@/lib/store";

type Availability = "checking" | "ready" | "offline" | "notConfigured";

/** Optional cloud explanation of one computed year. A draft the user edits and confirms; the numbers stay local. */
export function TaxExplain({ taxYear, incomeMinor, expensesMinor, results, obligations }: {
  taxYear: TaxYear; incomeMinor: number; expensesMinor: number; results: RegimeResult[]; obligations: Obligation[];
}) {
  const t = useT();
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const [availability, setAvailability] = useState<Availability>("checking");
  const [access, setAccess] = useState("");
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<"access" | "limit" | "failed">();
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);

  function toggle() {
    const next = !open;
    setOpen(next);
    if (!next) return;
    setSaved(false);
    if (typeof navigator !== "undefined" && !navigator.onLine) { setAvailability("offline"); return; }
    setAvailability("checking");
    void isAssistantConfigured(AbortSignal.timeout(4000)).then((ok) => setAvailability(ok ? "ready" : "notConfigured"));
  }

  async function generate() {
    if (!access.trim() || active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setError(undefined);
    setSaved(false);
    try {
      const text = await askTaxExplain(taxExplainPayload({ taxYear, locale, incomeMinor, expensesMinor, results, obligations }), access.trim(), controller.signal);
      if (!controller.signal.aborted) setDraft(text);
    } catch (failure) {
      if (controller.signal.aborted) return;
      const code = failure instanceof Error ? failure.message : "";
      setError(code === "access" || code === "limit" ? code : "failed");
    } finally {
      active.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  function save() {
    if (!draft.trim()) return;
    useStore.getState().addNote({ title: t("tax.explain.noteTitle", { year: taxYear.year }), body: draft.trim() });
    setDraft("");
    setSaved(true);
  }

  return <>
    <Button className="self-start" aria-expanded={open} onPress={toggle}><Sparkle />{t("tax.explain.open")}</Button>
    {open && <Card>
      <CardHeader title={t("tax.explain.title")} icon={<Sparkle />} action={<Button size="sm" variant="glass" onPress={toggle}>{t("common.close")}</Button>} />
      {availability === "checking" && <p className="text-sm text-fg-muted">{t("assistant.thinking")}</p>}
      {availability === "offline" && <p role="status" className="text-sm text-fg-muted"><WifiSlash className="mr-1 inline size-4" />{t("tax.explain.offline")}</p>}
      {availability === "notConfigured" && <p role="status" className="text-sm text-fg-muted">{t("tax.explain.notConfigured")}</p>}
      {availability === "ready" && (draft ? <>
        <p className="text-sm font-medium">{t("tax.explain.draftLabel")}</p>
        <p className="mt-1 text-sm text-fg-muted">{t("tax.explain.editHint")}</p>
        <Field className="mt-3" label={t("tax.explain.draft")}>
          <Textarea rows={8} value={draft} maxLength={TAX_EXPLAIN_TEXT_LIMIT} onChange={(e) => setDraft(e.target.value)} />
        </Field>
        <p className="mt-2 text-xs text-fg-subtle">{t("tax.notAdvice")}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="primary" disabled={!draft.trim()} onPress={save}>{t("tax.explain.save")}</Button>
          <Button variant="glass" onPress={() => setDraft("")}>{t("tax.explain.discard")}</Button>
        </div>
      </> : <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void generate(); }}>
        <p className="text-sm text-fg-muted">{t("tax.explain.shareHint")}</p>
        <Field label={t("assistant.cloud.token")}>
          <Input type="password" autoComplete="off" maxLength={128} value={access} disabled={busy} onChange={(e) => setAccess(e.target.value)} />
        </Field>
        {error && <p role="alert" className="text-sm text-danger">{t(`assistant.cloud.${error}`)}</p>}
        {saved && <p role="status" className="text-sm text-success">{t("tax.explain.saved")}</p>}
        <Button type="submit" variant="primary" disabled={!access.trim() || busy}>{t(busy ? "assistant.thinking" : "tax.explain.generate")}</Button>
      </form>)}
    </Card>}
  </>;
}
