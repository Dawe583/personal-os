"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useState } from "react";
import { toast } from "sonner";
import { ArrowRight, CaretDown, Check, Copy, FunnelX, Repeat, Sparkle, TrendDown, TrendUp, type Icon } from "@/components/icons";
import { ShellLink } from "@/components/shell/ShellLink";
import { Button, Card, CardHeader } from "@/components/ui/primitives";
import { formatDayMonth, formatMonth } from "@/lib/format";
import { useToday } from "@/lib/hooks";
import { useLocale, useT } from "@/lib/i18n";
import type { MessageKey } from "@/lib/locales/en";
import { isHidden, RADAR_DONE } from "@/lib/radar";
import { useRadarHidden } from "@/features/today/radar-hidden";
import type { Insight, InsightKind, InsightSeverity } from "@/lib/money-insights";
import { spring } from "@/lib/motion";
import { cn } from "@/lib/utils";

const KIND_ICON: Record<InsightKind, Icon> = {
  spike: TrendUp,
  duplicate: Copy,
  recurring: Repeat,
  subRise: TrendUp,
  uncategorized: FunnelX,
  leak: TrendDown,
};

const SEVERITY_TONE: Record<InsightSeverity, string> = {
  alert: "text-danger",
  warn: "text-warning",
  info: "text-accent",
};

const SEVERITY_DOT: Record<InsightSeverity, string> = {
  alert: "bg-danger",
  warn: "bg-warning",
  info: "bg-accent",
};

/** One insight per line with a drill-down into the records it came from and a dismiss action. All data stays local. */
export function InsightsCard({ insights, kinds, className }: { insights: Insight[]; kinds?: InsightKind[]; className?: string }) {
  const t = useT();
  const locale = useLocale();
  const today = useToday();
  const reduce = useReducedMotion();
  const hidden = useRadarHidden((s) => s.hidden);
  const [open, setOpen] = useState<string | null>(null);

  const visible = insights.filter((i) => (!kinds || kinds.includes(i.kind)) && !isHidden(hidden, `insight:${i.id}`, today));

  const message = (insight: Insight) => {
    const money = new Intl.NumberFormat(locale === "cs" ? "cs-CZ" : "en-GB", { style: "currency", currency: insight.currency, maximumFractionDigits: 0 });
    const vars = Object.fromEntries(Object.entries(insight.params).map(([key, value]) => {
      if (typeof value === "number" && (key === "amount" || key === "avg" || key === "was" || key === "now")) return [key, money.format(value)];
      if (key === "cycle" && typeof value === "string") return [key, t(`subs.cycle.${value}` as MessageKey)];
      if (key === "month" && typeof value === "string") return [key, formatMonth(locale, value)];
      return [key, value];
    }));
    return t(insight.titleKey, vars);
  };

  const dismiss = (insight: Insight) => {
    useRadarHidden.getState().hide(`insight:${insight.id}`, RADAR_DONE, today);
    toast(t("insight.dismissed"), { action: { label: t("common.undo"), onClick: () => useRadarHidden.getState().unhide(`insight:${insight.id}`) } });
  };

  if (visible.length === 0) return null;

  return (
    <Card className={cn("p-5", className)} aria-label={t("insight.title")} data-testid="insights-card">
      <CardHeader title={t("insight.title")} icon={<Sparkle weight="duotone" />} />
      <motion.ul layout={!reduce} className="mt-1 flex flex-col gap-1.5" aria-live="polite">
        <AnimatePresence initial={false} mode="popLayout">
          {visible.map((insight) => {
            const KindIcon = KIND_ICON[insight.kind];
            const expanded = open === insight.id;
            return (
              <motion.li
                key={insight.id}
                layout={!reduce}
                initial={reduce ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduce ? { opacity: 0 } : { opacity: 0, x: 24, transition: { duration: 0.18 } }}
                transition={spring.gentle}
                data-testid="insight-item"
                data-kind={insight.kind}
                data-severity={insight.severity}
                className="group rounded-2xl border border-transparent transition-colors hover:border-hairline hover:bg-fill"
              >
                <div className="flex items-center gap-2.5 px-2 py-2 sm:gap-3">
                  <span className="relative grid size-9 shrink-0 place-items-center rounded-[11px] bg-fill">
                    <KindIcon aria-hidden weight="duotone" className={cn("size-[18px]", SEVERITY_TONE[insight.severity])} />
                    <span aria-hidden className={cn("absolute -top-0.5 -right-0.5 size-2.5 rounded-full ring-2 ring-bg-elevated", SEVERITY_DOT[insight.severity])} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-sm font-medium text-fg sm:truncate">{insight.name}</p>
                    <p className="text-xs text-fg-muted sm:truncate">
                      {t(`insight.kind.${insight.kind}`)} · {message(insight)}
                    </p>
                  </div>
                  <div className="-mr-1 flex shrink-0 items-center sm:mr-0 sm:gap-0.5">
                    {insight.records.length > 0 && (
                      <button
                        type="button"
                        aria-expanded={expanded}
                        aria-label={t("insight.records", { title: insight.name })}
                        onClick={() => setOpen(expanded ? null : insight.id)}
                        className="grid size-8 place-items-center rounded-lg text-fg-muted transition-colors hover:bg-fill hover:text-fg sm:size-9"
                      >
                        <CaretDown aria-hidden className={cn("size-4 transition-transform", expanded && "rotate-180")} />
                      </button>
                    )}
                    <Button variant="ghost" size="icon-sm" className="size-8 sm:size-9" aria-label={t("insight.dismiss", { title: insight.name })} onPress={() => dismiss(insight)}>
                      <Check weight="bold" />
                    </Button>
                    <ShellLink href={insight.href} aria-label={t("insight.open")} className="grid size-8 place-items-center rounded-xl text-fg-muted transition-colors hover:bg-fill-strong hover:text-fg sm:size-9">
                      <ArrowRight aria-hidden className="size-4 transition-transform group-hover:translate-x-0.5" />
                    </ShellLink>
                  </div>
                </div>
                <AnimatePresence initial={false}>
                  {expanded && (
                    <motion.div
                      initial={reduce ? { opacity: 0 } : { opacity: 0, height: 0 }}
                      animate={reduce ? { opacity: 1 } : { opacity: 1, height: "auto" }}
                      exit={reduce ? { opacity: 0 } : { opacity: 0, height: 0 }}
                      transition={spring.gentle}
                      className="overflow-hidden"
                    >
                      <ul className="mx-2 mb-2 divide-y divide-hairline rounded-xl border border-hairline bg-bg-elevated/60 px-3" data-testid="insight-records">
                        {insight.records.map((record) => (
                          <li key={`${record.kind}:${record.id}`} className="grid grid-cols-[4.5rem_minmax(0,1fr)_auto] items-center gap-x-2 py-2 text-xs">
                            <span className="whitespace-nowrap text-fg-subtle tabular-nums">{formatDayMonth(locale, record.date)}</span>
                            <span className="min-w-0 truncate text-fg" title={record.label}>{record.label}</span>
                            <span className={cn("text-right font-medium tabular-nums", (record.amount ?? 0) > 0 && "text-success")}>
                              {record.amount === undefined ? "—" : new Intl.NumberFormat(locale === "cs" ? "cs-CZ" : "en-GB", { style: "currency", currency: insight.currency, maximumFractionDigits: 2 }).format(record.amount)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.li>
            );
          })}
        </AnimatePresence>
      </motion.ul>
    </Card>
  );
}
