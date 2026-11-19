"use client";

import type { ReactNode } from "react";

/** Shared glass tooltip for Recharts. */
export function ChartTooltip({
  active,
  payload,
  label,
  formatLabel,
  formatValue,
}: {
  active?: boolean;
  payload?: readonly { name?: string | number; value?: number | string | readonly (number | string)[]; color?: string; dataKey?: string | number | ((obj: unknown) => unknown) }[];
  label?: string | number;
  formatLabel?: (label: string) => ReactNode;
  formatValue?: (value: number, key: string) => ReactNode;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="glass-strong min-w-28 rounded-xl px-3 py-2 text-xs">
      <p className="mb-1 font-medium text-fg-muted">{formatLabel ? formatLabel(String(label)) : label}</p>
      {payload.map((p, i) => (
        <p key={i} className="tabular flex items-center gap-2 font-medium">
          <span className="size-2 rounded-full" style={{ background: p.color }} />
          <span className="text-fg-muted">{p.name}</span>
          <span className="ml-auto pl-3">{formatValue ? formatValue(Number(p.value), String(p.dataKey)) : String(p.value)}</span>
        </p>
      ))}
    </div>
  );
}

export const AXIS_TICK = { fontSize: 11, fill: "var(--fg-subtle)" } as const;

/**
 * Dot for line and area series. A point with no drawn neighbour (a single day of data, or a day between
 * two gaps) has no line through it, so it gets a full marker; points on a line get a small one.
 */
export function TrendDot({
  cx,
  cy,
  index = 0,
  value,
  points,
  color = "var(--accent)",
}: {
  cx?: number;
  cy?: number;
  index?: number;
  value?: unknown;
  points?: readonly { y?: number | null }[];
  color?: string;
}) {
  const shown = (v: unknown) => (Array.isArray(v) ? v[1] : v) != null;
  if (cx == null || cy == null || !shown(value)) return null;
  const has = (i: number) => typeof points?.[i]?.y === "number";
  const isolated = !has(index - 1) && !has(index + 1);
  return <circle cx={cx} cy={cy} r={isolated ? 4.5 : 2.25} fill={isolated ? color : "var(--bg-elevated)"} stroke={isolated ? "var(--bg-elevated)" : color} strokeWidth={isolated ? 2 : 1.5} />;
}

export const ACTIVE_DOT = { r: 5, fill: "var(--accent)", stroke: "var(--bg-elevated)", strokeWidth: 2 } as const;
