"use client";

import { ArrowRight, CheckCircle, Cloud, Diamond, Lock, Rocket, ShieldCheck, Sparkle } from "@/components/icons";
import { Page } from "@/components/shell/Page";
import { ShellLink } from "@/components/shell/ShellLink";
import { Badge, Button, buttonClass, Card, CardHeader } from "@/components/ui/primitives";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { JobFrame } from "@/features/jobs/ui";
import { useBilling } from "./useBilling";
import { useState } from "react";

function Included({ children }: { children: string }) {
  return <li className="flex items-start gap-2 text-sm text-fg-muted"><CheckCircle aria-hidden className="mt-0.5 size-4 shrink-0 text-accent-text" /><span>{children}</span></li>;
}

export function PricingView() {
  const t = useT();
  const billing = useBilling();
  const [error, setError] = useState<string>();
  const expertActive = billing.entitlement === "active" || billing.entitlement === "trialing";
  const upgrade = () => {
    setError(undefined);
    billing.checkout().catch((cause: Error) => setError(cause.message === "signedOut" ? t("billing.error.signIn") : cause.message === "existingSubscription" ? t("billing.error.existing") : t("billing.error.unavailable")));
  };
  const manage = () => {
    setError(undefined);
    billing.portal().catch(() => setError(t("billing.error.unavailable")));
  };

  return <JobFrame><Page title={t("pricing.title")} subtitle={t("pricing.subtitle")} wide>
    <section className="relative overflow-hidden rounded-[28px] border border-hairline-strong bg-glass-strong p-6 shadow-sm sm:p-9" data-testid="pricing-hero">
      <div className="pointer-events-none absolute -right-28 -top-28 size-72 rounded-full bg-accent-soft blur-3xl" />
      <div className="relative flex max-w-3xl flex-col items-start gap-4">
        <Badge className="bg-accent-soft text-accent-text"><Sparkle />{t("pricing.eyebrow")}</Badge>
        <h2 className="max-w-2xl text-3xl font-semibold tracking-[-.045em] sm:text-5xl">{t("pricing.hero.title")}</h2>
        <p className="max-w-2xl text-sm leading-relaxed text-fg-muted sm:text-base">{t("pricing.hero.hint")}</p>
        <div className="flex flex-wrap items-center gap-2 text-xs text-fg-muted">
          <Badge><Lock />{t("pricing.trust.local")}</Badge>
          <Badge><ShieldCheck />{t("pricing.trust.cancel")}</Badge>
          <Badge><Cloud />{t("pricing.trust.sync")}</Badge>
        </div>
      </div>
    </section>

    {error && <p role="alert" className="mt-4 rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">{error}</p>}

    <div className="mt-6 grid gap-5 lg:grid-cols-3">
      <Card className="flex flex-col" data-testid="pricing-free">
        <CardHeader title={t("pricing.free.name")} icon={<Lock />} />
        <p className="text-3xl font-semibold tracking-[-.04em]">0 €<span className="text-sm font-normal text-fg-muted"> / {t("pricing.month")}</span></p>
        <p className="mt-2 text-sm text-fg-muted">{t("pricing.free.tagline")}</p>
        <ul className="mt-5 flex-1 space-y-2.5">
          <Included>{t("pricing.free.local")}</Included>
          <Included>{t("pricing.free.modules")}</Included>
          <Included>{t("pricing.free.export")}</Included>
        </ul>
        <ShellLink href="/capture" className={buttonClass({ className: "mt-6 w-full" })}>{t("pricing.free.cta")}</ShellLink>
      </Card>

      <Card strong className="relative flex flex-col overflow-hidden border-accent/35" data-testid="pricing-expert">
        <div className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-accent to-transparent" />
        <CardHeader title={t("pricing.expert.name")} icon={<Diamond />} action={<Badge className="bg-accent-soft text-accent-text">{t("pricing.expert.badge")}</Badge>} />
        <p className="text-3xl font-semibold tracking-[-.04em]">15 €<span className="text-sm font-normal text-fg-muted"> / {t("pricing.month")}</span></p>
        <p className="mt-2 text-sm text-fg-muted">{t("pricing.expert.tagline")}</p>
        <ul className="mt-5 flex-1 space-y-2.5">
          <Included>{t("pricing.expert.intelligence")}</Included>
          <Included>{t("pricing.expert.sync")}</Included>
          <Included>{t("pricing.expert.evidence")}</Included>
          <Included>{t("pricing.expert.export")}</Included>
        </ul>
        {billing.phase === "signedOut" ? <ShellLink href="/settings" className={buttonClass({ variant: "primary", className: "mt-6 w-full" })}>{t("billing.signInFirst")}</ShellLink>
          : expertActive ? <Button className="mt-6 w-full" variant="glass" onPress={manage} isDisabled={billing.pending === "portal"}>{billing.pending === "portal" ? t("billing.opening") : t("billing.manage")}</Button>
          : <Button className="mt-6 w-full" variant="primary" onPress={upgrade} isDisabled={billing.pending === "checkout" || billing.phase === "loading" || billing.phase === "unconfigured"}>{billing.pending === "checkout" ? t("billing.opening") : t("pricing.expert.cta")}<ArrowRight /></Button>}
        <p className="mt-3 text-center text-xs text-fg-subtle">{billing.phase === "unconfigured" ? t("billing.notConfigured") : t("pricing.expert.finePrint")}</p>
      </Card>

      <Card className={cn("flex flex-col opacity-90")} data-testid="pricing-pro">
        <CardHeader title={t("pricing.pro.name")} icon={<Rocket />} action={<Badge>{t("pricing.pro.badge")}</Badge>} />
        <p className="text-3xl font-semibold tracking-[-.04em]">29 €<span className="text-sm font-normal text-fg-muted"> / {t("pricing.month")}</span></p>
        <p className="mt-2 text-sm text-fg-muted">{t("pricing.pro.tagline")}</p>
        <ul className="mt-5 flex-1 space-y-2.5">
          <Included>{t("pricing.pro.byok")}</Included>
          <Included>{t("pricing.pro.automation")}</Included>
          <Included>{t("pricing.pro.priority")}</Included>
        </ul>
        <Button className="mt-6 w-full" variant="glass" isDisabled>{t("pricing.pro.cta")}</Button>
      </Card>
    </div>
  </Page></JobFrame>;
}
