"use client";

import { Bank, CurrencyBtc, CurrencyCircleDollar, Diamond, Pulse, Stack, Warning } from "@/components/icons";
import { useId } from "react";
import { useLocale, useT, type TFunction } from "@/lib/i18n";
import type { MessageKey } from "@/lib/locales/en";
import { cn } from "@/lib/utils";
import type { Tone } from "./analysis";
import { formatPercent } from "./format";
import type { AssetClass, ChangeBasis, Instrument, ProxyTarget } from "./market/types";

export const CLASS_ICON: Record<AssetClass, typeof Pulse> = { index: Bank, stock: Pulse, etf: Stack, metal: Diamond, fx: CurrencyCircleDollar, crypto: CurrencyBtc };

const ASSET_LABEL: Record<string, MessageKey> = { XAUUSD: "finance.asset.XAUUSD", XAGUSD: "finance.asset.XAGUSD", DXY: "finance.asset.DXY" };

/** Built-in instruments with a translated name use it; everything else keeps the name from the feed. */
export function instrumentName(t: TFunction, instrument: Pick<Instrument, "id" | "name">): string {
  return ASSET_LABEL[instrument.id] ? t(ASSET_LABEL[instrument.id]) : instrument.name;
}

/** `XAUUSD` reads better as `XAU/USD`; tickers stay as they are. */
export function displaySymbol(instrument: Pick<Instrument, "id" | "assetClass">): string {
  return (instrument.assetClass === "metal" || instrument.assetClass === "crypto") && instrument.id.endsWith("USD") ? `${instrument.id.slice(0, -3)}/USD` : instrument.id;
}

export const TONE_TEXT: Record<Tone, string> = { up: "text-success", down: "text-danger", warn: "text-warning", neutral: "text-fg-muted" };
const TONE_PILL: Record<Tone, string> = { up: "bg-success/12 text-success-ink", down: "bg-danger/12 text-danger-ink", warn: "bg-warning/14 text-warning-ink", neutral: "bg-fill text-fg-muted" };

export const toneOf = (change: number): Tone => (change > 0 ? "up" : change < 0 ? "down" : "neutral");

export function Pill({ tone, className, ...props }: React.ComponentProps<"span"> & { tone: Tone }) {
  return <span className={cn("tabular inline-flex h-[22px] shrink-0 items-center gap-1 rounded-full px-2 text-[11.5px] font-semibold whitespace-nowrap", TONE_PILL[tone], className)} {...props} />;
}

/** Percent change with the window it is measured over, so a 24-hour move is never read as a session move. */
export function ChangePill({ percent, basis, className }: { percent: number; basis: ChangeBasis; className?: string }) {
  const t = useT();
  const locale = useLocale();
  return (
    <Pill tone={toneOf(percent)} className={className} title={t(`finance.basisHint.${basis}`)}>
      {formatPercent(locale, percent)}
      <span className="text-[10px] font-medium">{t(`finance.basis.${basis}`)}</span>
    </Pill>
  );
}

/** Says out loud that an ETF is a stand-in, never the benchmark itself. */
export function ProxyBadge({ target, className }: { target: ProxyTarget; className?: string }) {
  const t = useT();
  return (
    <span title={t(`finance.proxy.${target}`)} className={cn("inline-flex h-[18px] shrink-0 items-center gap-1 rounded-full bg-warning/14 px-1.5 text-[10.5px] font-semibold tracking-wide text-warning-ink uppercase", className)}>
      <Warning className="size-2.5" aria-hidden />
      {t("finance.proxy.badge")}
    </span>
  );
}

export function TagBadge({ className, ...props }: React.ComponentProps<"span">) {
  return <span className={cn("inline-flex h-[18px] shrink-0 items-center rounded-full bg-fill-strong px-1.5 text-[10.5px] font-semibold tracking-wide text-fg-muted uppercase", className)} {...props} />;
}

/** Sparkline of real closes. Renders nothing when the feed gave no series, rather than a decorative line. */
export function Sparkline({ values, tone, className }: { values: number[]; tone: Tone; className?: string }) {
  const id = useId();
  if (values.length < 2) return <span className={className} aria-hidden />;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const points = values.map((v, i) => `${((i / (values.length - 1)) * 100).toFixed(2)},${(27 - ((v - min) / span) * 24).toFixed(2)}`);
  return (
    <svg viewBox="0 0 100 30" preserveAspectRatio="none" className={cn(TONE_TEXT[tone], className)} aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="currentColor" stopOpacity="0.22" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={`0,30 ${points.join(" ")} 100,30`} fill={`url(#${id})`} />
      <polyline points={points.join(" ")} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export function Shimmer({ className }: { className?: string }) {
  return <span className={cn("block animate-pulse rounded-md bg-fill-strong", className)} aria-hidden />;
}
