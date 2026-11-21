"use client";

import { motion } from "motion/react";
import { Plus, Pulse, X } from "@/components/icons";
import { Button, Card, CardHeader } from "@/components/ui/primitives";
import { useLocale, useT } from "@/lib/i18n";
import { spring } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { formatPrice } from "./format";
import type { AssetClass, Instrument, MarketError, MarketQuote } from "./market/types";
import { ChangePill, CLASS_ICON, displaySymbol, instrumentName, ProxyBadge, Shimmer, Sparkline, TagBadge, toneOf } from "./parts";
import { useFinance, type WatchFilter } from "./state";

const CLASS_ORDER: AssetClass[] = ["index", "stock", "etf", "metal", "fx", "crypto"];

export function Watchlist({
  instruments,
  quotes,
  errors,
  loading,
  onSelect,
  onAdd,
  className,
}: {
  instruments: Instrument[];
  quotes: Record<string, MarketQuote>;
  errors: Record<string, MarketError>;
  loading: boolean;
  onSelect: (id: string) => void;
  onAdd: () => void;
  className?: string;
}) {
  const t = useT();
  const locale = useLocale();
  const selected = useFinance((s) => s.selected);
  const stored = useFinance((s) => s.filter);
  const setFilter = useFinance((s) => s.setFilter);
  const removeCustom = useFinance((s) => s.removeCustom);

  const present = CLASS_ORDER.filter((c) => instruments.some((x) => x.assetClass === c));
  const hasCustom = instruments.some((x) => x.custom);
  const filters: { value: WatchFilter; label: string }[] = [{ value: "all", label: t("finance.filter.all") }, ...present.map((c) => ({ value: c as WatchFilter, label: t(`finance.classes.${c}`) })), ...(hasCustom ? [{ value: "custom" as const, label: t("finance.filter.custom") }] : [])];
  // A stored filter can point at a class whose last ticker was removed.
  const filter = filters.some((f) => f.value === stored) ? stored : "all";
  const rows = instruments.filter((x) => filter === "all" || (filter === "custom" ? x.custom : x.assetClass === filter));

  return (
    <Card className={cn("flex flex-col p-0", className)}>
      <div className="px-5 pt-5">
        <CardHeader
          icon={<Pulse />}
          title={t("finance.watchlist")}
          action={
            <Button size="sm" onClick={onAdd}>
              <Plus />
              {t("finance.add")}
            </Button>
          }
        />
        <div role="radiogroup" aria-label={t("finance.filterLabel")} className="flex flex-wrap gap-1.5 pb-3">
          {filters.map((f) => {
            const active = f.value === filter;
            return (
              <button
                key={f.value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setFilter(f.value)}
                className={cn("relative h-8 shrink-0 rounded-full px-3 text-[13px] font-medium whitespace-nowrap transition-colors", active ? "text-accent-fg" : "bg-fill text-fg-muted hover:bg-fill-strong hover:text-fg")}
              >
                {active && <motion.span layoutId="watchlist-filter" aria-hidden transition={spring.indicator} className="absolute inset-0 rounded-full bg-accent bg-[linear-gradient(180deg,rgb(255_255_255/0.16),transparent)] shadow-accent" />}
                <span className="relative">{f.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <ul className="min-h-0 flex-1 overflow-y-auto px-2 pb-2" aria-label={t("finance.watchlist")}>
        {rows.length === 0 && <li className="px-3 py-8 text-center text-sm text-fg-muted">{t("finance.filterEmpty")}</li>}
        {rows.map((x) => {
          const quote = quotes[x.id];
          const failed = errors[x.id];
          const Icon = CLASS_ICON[x.assetClass];
          const name = instrumentName(t, x);
          const active = x.id === selected;
          return (
            <li key={x.id} className="group relative">
              <button
                type="button"
                onClick={() => onSelect(x.id)}
                aria-current={active ? "true" : undefined}
                className={cn("flex min-h-[62px] w-full items-center gap-3 rounded-2xl px-3 py-2 text-left transition-colors", active ? "bg-accent-soft" : "hover:bg-fill")}
              >
                <span className={cn("grid size-9 shrink-0 place-items-center rounded-xl transition-colors", active ? "bg-accent text-accent-fg shadow-accent" : "bg-fill text-fg-muted")}>
                  <Icon className="size-[18px]" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14.5px] leading-tight font-medium">{name}</span>
                  <span className="mt-1 flex items-center gap-1.5 text-xs text-fg-subtle">
                    <span className="shrink-0">{displaySymbol(x)}</span>
                    {!x.proxyFor && <span className="truncate">· {t(`finance.class.${x.assetClass}`)}</span>}
                    {x.proxyFor && <ProxyBadge target={x.proxyFor} />}
                    {x.custom && !x.proxyFor && <TagBadge>{t("finance.custom")}</TagBadge>}
                  </span>
                </span>
                {quote ? (
                  <>
                    <Sparkline values={quote.spark} tone={toneOf(quote.changePct)} className="h-8 w-11 shrink-0 min-[400px]:w-14" />
                    <span className={cn("flex shrink-0 flex-col items-end gap-1", x.custom && "pr-6")}>
                      <span className={cn("tabular text-[14.5px] leading-tight font-semibold", (quote.stale || failed) && "text-fg-muted")}>{formatPrice(locale, quote.price)}</span>
                      <ChangePill percent={quote.changePct} basis={quote.changeBasis} />
                    </span>
                  </>
                ) : failed ? (
                  <span className={cn("shrink-0 text-xs font-medium text-fg-subtle", x.custom && "pr-6")} title={t(`finance.error.${failed.code}`)}>
                    {t("finance.noQuote")}
                  </span>
                ) : loading ? (
                  <span className="flex shrink-0 flex-col items-end gap-1.5">
                    <Shimmer className="h-4 w-16" />
                    <Shimmer className="h-4 w-12" />
                  </span>
                ) : (
                  <span className="shrink-0 text-xs text-fg-subtle">—</span>
                )}
              </button>
              {x.custom && (
                <button
                  type="button"
                  onClick={() => removeCustom(x.id)}
                  aria-label={t("finance.remove", { name })}
                  title={t("finance.remove", { name })}
                  className="absolute top-1/2 right-1.5 grid size-7 -translate-y-1/2 place-items-center rounded-full text-fg-subtle hover:bg-fill-strong hover:text-danger"
                >
                  <X className="size-3.5" />
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
