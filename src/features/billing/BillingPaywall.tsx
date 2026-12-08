"use client";

import { ArrowRight, Diamond, Lock, ShieldCheck, Sparkle } from "@/components/icons";
import { ShellLink } from "@/components/shell/ShellLink";
import { Badge, Button, buttonClass, Card } from "@/components/ui/primitives";
import { useT } from "@/lib/i18n";
import { useBilling } from "./useBilling";

export function BillingPaywall() {
  const t = useT();
  const billing = useBilling();
  return (
    <Card strong className="relative overflow-hidden p-6 sm:p-8" data-testid="billing-paywall">
      <div className="pointer-events-none absolute -right-24 -top-24 size-64 rounded-full bg-accent-soft blur-3xl" />
      <div className="relative max-w-2xl">
        <Badge className="bg-accent-soft text-accent-text"><Diamond />{t("paywall.eyebrow")}</Badge>
        <h2 className="mt-4 text-2xl font-semibold tracking-[-.04em] sm:text-4xl">{t("paywall.title")}</h2>
        <p className="mt-3 text-sm leading-relaxed text-fg-muted sm:text-base">{t("paywall.hint")}</p>
        <div className="mt-5 grid gap-2.5 sm:grid-cols-3">
          <div className="rounded-2xl border border-hairline bg-bg-elevated p-3.5"><Sparkle aria-hidden className="size-5 text-accent-text" /><p className="mt-2 text-sm font-medium">{t("paywall.value.intelligence")}</p></div>
          <div className="rounded-2xl border border-hairline bg-bg-elevated p-3.5"><ShieldCheck aria-hidden className="size-5 text-accent-text" /><p className="mt-2 text-sm font-medium">{t("paywall.value.evidence")}</p></div>
          <div className="rounded-2xl border border-hairline bg-bg-elevated p-3.5"><Lock aria-hidden className="size-5 text-accent-text" /><p className="mt-2 text-sm font-medium">{t("paywall.value.export")}</p></div>
        </div>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          {billing.phase === "signedOut"
            ? <ShellLink href="/settings" className={buttonClass({ variant: "primary" })}>{t("billing.signInFirst")}</ShellLink>
            : <ShellLink href="/pricing" className={buttonClass({ variant: "primary" })}>{t("paywall.cta")}<ArrowRight /></ShellLink>}
          <Button variant="ghost" onPress={() => void billing.refresh()}>{t("paywall.refresh")}</Button>
        </div>
        <p className="mt-4 text-xs text-fg-subtle">{t("paywall.localData")}</p>
      </div>
    </Card>
  );
}
