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
    <div className="glass-strong rounded-xl px-3 py-2 text-xs">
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
