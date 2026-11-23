"use client";

import { useMemo } from "react";
import { ShellLink as Link } from "@/components/shell/ShellLink";
import { ArrowRight } from "@/components/icons";
import { obligations } from "@/lib/taxes/calc";
import { ruleFor } from "@/lib/taxes/rules";
import { diffDays } from "@/lib/dates";
import { useT } from "@/lib/i18n";
import { useStore } from "@/lib/store";

export function TaxDeadline({ today }: { today: string }) {
  const t = useT();
  const taxYears = useStore((s) => s.taxYears);
  const next = useMemo(() => taxYears.flatMap((y) => {
    const rules = ruleFor(y.year);
    return rules ? obligations(rules, y, today).filter((o) => !o.filed && !o.monthly && o.date >= today) : [];
  }).sort((a, b) => a.date.localeCompare(b.date))[0], [taxYears, today]);
  if (!next) return null;
  const days = diffDays(next.date, today);
  const money = "";
  return <Link href="/taxes" className="mb-5 flex items-center justify-between gap-3 rounded-2xl border border-hairline bg-bg-elevated p-4 text-sm text-fg"><span>{t("today.taxDeadline", { title: t(next.labelKey), days, amount: money })}</span><ArrowRight aria-hidden className="size-4 shrink-0 text-fg-subtle" /></Link>;
}
