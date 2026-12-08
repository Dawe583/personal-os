"use client";

import { CheckCircle, Diamond, WarningCircle } from "@/components/icons";
import { ShellLink } from "@/components/shell/ShellLink";
import { Badge, Button, buttonClass, Card, CardHeader } from "@/components/ui/primitives";
import { useLocale, useT } from "@/lib/i18n";
import { expertAccess } from "@/lib/billing";
import { useBilling } from "@/features/billing/useBilling";

export function BillingCard() {
  const t = useT();
  const locale = useLocale();
  const billing = useBilling();
  if (billing.phase === "unconfigured") return null;

  const access = expertAccess(billing.entitlement);
  const renewal = billing.account?.currentPeriodEnd
    ? new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(new Date(billing.account.currentPeriodEnd))
    : undefined;
  return (
    <Card data-testid="billing-card">
      <CardHeader icon={<Diamond />} title={t("billing.title")} action={access ? <Badge className="bg-accent-soft text-accent-text"><CheckCircle />{t(`billing.state.${billing.entitlement}`)}</Badge> : undefined} />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-sm font-medium">{access ? t("billing.expertActive") : t("billing.freePlan")}</p>
          <p className="mt-1 text-xs leading-relaxed text-fg-muted">
            {billing.phase === "signedOut" ? t("billing.signInHint")
              : billing.phase === "loading" ? t("billing.loading")
              : billing.phase === "unavailable" ? t("billing.unavailable")
              : access ? (renewal ? t("billing.renews", { date: renewal }) : t("billing.activeHint"))
              : t("billing.freeHint")}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          {billing.phase === "signedOut" && <Badge><WarningCircle />{t("billing.signInRequired")}</Badge>}
          {access ? (
            <Button onPress={() => void billing.portal().catch(() => {})} isDisabled={billing.pending === "portal"}>
              {billing.pending === "portal" ? t("billing.opening") : t("billing.manage")}
            </Button>
          ) : billing.phase !== "signedOut" && (
            <ShellLink href="/pricing" className={buttonClass({ variant: "primary" })}>{t("billing.upgrade")}</ShellLink>
          )}
        </div>
      </div>
    </Card>
  );
}
