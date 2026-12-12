"use client";

import { ArrowRight, Timer, Handshake, ReceiptText, Sparkle, User, X } from "@/components/icons";
import { ShellLink } from "@/components/shell/ShellLink";
import { Card, CardHeader, ProgressBar } from "@/components/ui/primitives";
import { useT } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import { useState } from "react";

const STEPS = [
  { key: "client", href: "/people", icon: <User /> },
  { key: "offer", href: "/offers", icon: <Handshake /> },
  { key: "time", href: "/time", icon: <Timer /> },
  { key: "invoice", href: "/invoices", icon: <ReceiptText /> },
] as const;

const DISMISS_KEY = "personal-os:first-steps-dismissed";

/** First-run value path: for an empty workspace, the four steps from first client to first invoice. */
export function FirstStepsCard() {
  const t = useT();
  const clients = useStore((s) => s.people.length);
  const offers = useStore((s) => s.offers.length);
  const timeEntries = useStore((s) => s.timeEntries.length);
  const invoices = useStore((s) => s.invoices.length);
  const jobs = useStore((s) => s.jobs.length);
  const [dismissed, setDismissed] = useState(() => typeof localStorage !== "undefined" && localStorage.getItem(DISMISS_KEY) === "1");
  const done = [clients > 0, offers > 0, timeEntries > 0, invoices > 0];
  const completed = done.filter(Boolean).length;
  // Sample workspaces already show the product; the card is for a fresh start or a lightly used one.
  if (dismissed || jobs > 2 || done.every(Boolean)) return null;
  const dismiss = () => { localStorage.setItem(DISMISS_KEY, "1"); setDismissed(true); };
  return (
    <Card data-testid="first-steps-card" className="relative lg:col-span-12">
      <button type="button" aria-label={t("common.close")} onClick={dismiss} className="absolute end-3 top-3 grid size-8 place-items-center rounded-lg text-fg-subtle transition-colors hover:bg-fill hover:text-fg"><X aria-hidden className="size-4" /></button>
      <CardHeader title={t("firstSteps.title")} icon={<Sparkle />} />
      <p className="text-sm leading-relaxed text-fg-muted">{t("firstSteps.hint")}</p>
      <div className="mt-4 flex items-center gap-3">
        <ProgressBar value={completed / STEPS.length} label={t("firstSteps.progress", { completed, total: STEPS.length })} className="flex-1" />
        <span className="tabular shrink-0 text-xs font-medium text-fg-muted">{completed}/{STEPS.length}</span>
      </div>
      <ul className="mt-4 grid gap-2 sm:grid-cols-2">
        {STEPS.map((step, i) => {
          const complete = done[i];
          return (
            <li key={step.key}>
              <ShellLink href={step.href} className="group flex items-center gap-3 rounded-xl border border-hairline bg-bg-elevated px-3.5 py-3 transition-colors hover:border-hairline-strong hover:bg-fill">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent-text">{step.icon}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium wrap-anywhere">{t(`firstSteps.${step.key}`)}</span>
                  <span className="block text-xs text-fg-subtle wrap-anywhere">{t(`firstSteps.${step.key}.hint`)}</span>
                </span>
                {complete
                  ? <span className="shrink-0 text-xs font-medium text-success">{t("firstSteps.done")}</span>
                  : <ArrowRight aria-hidden className="size-4 shrink-0 text-fg-subtle transition-transform group-hover:translate-x-0.5" />}
              </ShellLink>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
