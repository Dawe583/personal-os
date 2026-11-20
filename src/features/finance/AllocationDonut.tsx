"use client";

import { useState } from "react";
import type { Locale } from "@/lib/types";
import { useT } from "@/lib/i18n";
import type { MessageKey } from "@/lib/locales/en";
import { cn } from "@/lib/utils";
import { formatMoney, formatPercent } from "./format";
import { TONE_TEXT, toneOf } from "./parts";
import type { AllocationClass, ClassAllocation } from "./portfolio";

export const CLASS_COLOR: Record<AllocationClass, string> = { equities: "var(--accent)", metals: "#e0a03c", crypto: "#2f9e8f", other: "var(--fg-subtle)" };
const CLASS_LABEL: Record<AllocationClass, MessageKey> = {
  equities: "finance.portfolio.class.equities",
  metals: "finance.portfolio.class.metals",
  crypto: "finance.portfolio.class.crypto",
  other: "finance.portfolio.class.other",
};

const SIZE = 120;
const STROKE = 15;
const RADIUS = (SIZE - STROKE) / 2 - 2;
/** Space between two slices, in percent of the ring. */
const GAP = 1.4;

/**
 * Where the money sits by asset class: a ring with one slice per class and, beside it, each class's value,
 * share and unrealized profit or loss. Pointing at, focusing or tapping a slice or its row brings that class
 * to the middle of the ring.
 */
export function AllocationDonut({ groups, locale, currency, className }: { groups: ClassAllocation[]; locale: Locale; currency: string | null; className?: string }) {
  const t = useT();
  const [hovered, setHovered] = useState<AllocationClass | null>(null);
  const [pinned, setPinned] = useState<AllocationClass | null>(null);
  const activeKey = hovered ?? pinned;
  const active = groups.find((g) => g.key === activeKey) ?? null;
  // With nothing picked the middle names the largest class.
  const centre = active ?? groups.reduce<ClassAllocation | null>((top, g) => (top && top.weight >= g.weight ? top : g), null);
  if (!centre) return null;

  const gap = groups.length > 1 ? GAP : 0;
  const arcs = groups.reduce<{ group: ClassAllocation; start: number; length: number }[]>((all, group) => {
    const start = all.length ? all[all.length - 1].start + all[all.length - 1].group.weight * 100 : 0;
    return [...all, { group, start, length: Math.max(0.5, group.weight * 100 - gap) }];
  }, []);
  const summaryOf = (g: ClassAllocation) =>
    t("finance.portfolio.classSummary", { name: t(CLASS_LABEL[g.key]), weight: formatPercent(locale, g.weight * 100, false), value: formatMoney(locale, g.value, currency), pnl: formatMoney(locale, g.pnl, currency, true) });

  return (
    <div className={cn("flex flex-col items-center gap-x-5 gap-y-4 min-[480px]:flex-row", className)} onMouseLeave={() => setHovered(null)}>
      <div className="relative shrink-0" style={{ width: SIZE, height: SIZE }}>
        <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="size-full -rotate-90" role="img" aria-label={`${t("finance.portfolio.byClass")}: ${groups.map(summaryOf).join("; ")}`}>
          <circle cx={SIZE / 2} cy={SIZE / 2} r={RADIUS} fill="none" stroke="var(--fill)" strokeWidth={STROKE} />
          {arcs.map(({ group, start, length }) => (
            <circle
              key={group.key}
              data-slice={group.key}
              cx={SIZE / 2}
              cy={SIZE / 2}
              r={RADIUS}
              fill="none"
              pathLength={100}
              stroke={CLASS_COLOR[group.key]}
              strokeWidth={activeKey === group.key ? STROKE + 4 : STROKE}
              strokeDasharray={`${length} ${100 - length}`}
              strokeDashoffset={-(start + gap / 2)}
              opacity={activeKey && activeKey !== group.key ? 0.35 : 1}
              className="cursor-pointer transition-[stroke-width,opacity,stroke-dasharray,stroke-dashoffset] duration-300"
              onMouseEnter={() => setHovered(group.key)}
              onClick={() => setPinned((p) => (p === group.key ? null : group.key))}
            />
          ))}
        </svg>
        <div className="pointer-events-none absolute inset-0 grid place-content-center text-center" aria-hidden>
          <span className="tabular text-[17px] leading-tight font-semibold tracking-tight">{formatPercent(locale, centre.weight * 100, false)}</span>
          <span className="mt-0.5 max-w-[72px] truncate text-[11px] font-medium text-fg-muted">{t(CLASS_LABEL[centre.key])}</span>
        </div>
      </div>

      <ul className="-my-1 flex w-full min-w-0 flex-1 flex-col" aria-label={t("finance.portfolio.unrealized")}>
        {groups.map((g) => {
          const tone = toneOf(g.pnl);
          return (
            <li key={g.key}>
              <button
                type="button"
                data-class={g.key}
                aria-pressed={pinned === g.key}
                aria-label={summaryOf(g)}
                onMouseEnter={() => setHovered(g.key)}
                onFocus={() => setHovered(g.key)}
                onBlur={() => setHovered(null)}
                onClick={() => setPinned((p) => (p === g.key ? null : g.key))}
                className={cn("flex min-h-11 w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left transition-colors hover:bg-fill", activeKey === g.key && "bg-fill")}
              >
                <span className="size-2.5 shrink-0 rounded-full" style={{ background: CLASS_COLOR[g.key] }} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13.5px] leading-tight font-medium">{t(CLASS_LABEL[g.key])}</span>
                  <span className="tabular mt-0.5 block truncate text-xs text-fg-subtle">
                    {formatPercent(locale, g.weight * 100, false)} · {formatMoney(locale, g.value, currency)}
                  </span>
                </span>
                <span className={cn("tabular flex shrink-0 flex-col items-end text-xs font-medium", TONE_TEXT[tone])}>
                  <span className="text-[13.5px] leading-tight font-semibold">{formatMoney(locale, g.pnl, currency, true)}</span>
                  {g.pnlPct !== null && <span className="mt-0.5 opacity-80">{formatPercent(locale, g.pnlPct)}</span>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
