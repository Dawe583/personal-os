"use client";

import { ArrowRight, Sparkle } from "@/components/icons";
import { ShellLink } from "@/components/shell/ShellLink";
import { useT } from "@/lib/i18n";
import { billingEnforced, expertAccess } from "@/lib/billing";
import { useBilling } from "./useBilling";

/** Inline upgrade moment: shown at natural value moments to free workspaces once billing is enforced. Hidden in development. */
export function UpgradeMoment({ moment }: { moment: "expert" | "packages" | "monthClose" }) {
  const t = useT();
  const billing = useBilling();
  if (!billingEnforced || billing.phase === "unconfigured" || expertAccess(billing.entitlement)) return null;
  return (
    <ShellLink href="/pricing" className="group flex items-center gap-3 rounded-2xl border border-accent/25 bg-accent-soft/60 px-4 py-3 transition-colors hover:border-accent/40" data-testid={`upgrade-moment-${moment}`}>
      <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-accent text-accent-fg shadow-accent"><Sparkle aria-hidden className="size-4" /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold wrap-anywhere">{t(`upgrade.${moment}.title`)}</span>
        <span className="block text-xs leading-snug text-fg-muted wrap-anywhere">{t(`upgrade.${moment}.hint`)}</span>
      </span>
      <ArrowRight aria-hidden className="size-4 shrink-0 text-accent-text transition-transform group-hover:translate-x-0.5" />
    </ShellLink>
  );
}
