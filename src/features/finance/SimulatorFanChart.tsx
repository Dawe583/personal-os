"use client";

import { useMemo, useRef, useState } from "react";
import type { SimulatorPoint } from "./simulator";

interface Props {
  points: SimulatorPoint[];
  /** Minor units per 1 of the currency's major unit (always 100 here). */
  format: (minor: number) => string;
  monthLabel: (index: number) => string;
  labels: { bear: string; base: string; bull: string; real: string; month: string };
}

const W = 720;
const H = 300;
const PAD = { top: 16, right: 14, bottom: 26, left: 56 };

/** Hand-rolled SVG fan chart — deterministic output needs no chart library. */
export function SimulatorFanChart({ points, format, monthLabel, labels }: Props) {
  const [hover, setHover] = useState<number | null>(null);
  const ref = useRef<SVGSVGElement>(null);
  const iw = W - PAD.left - PAD.right;
  const ih = H - PAD.top - PAD.bottom;

  const { lo, hi } = useMemo(() => {
    const lo = Math.min(0, ...points.map((p) => p.p10));
    let hi = Math.max(0, ...points.map((p) => p.p90));
    if (lo === hi) hi = lo + 1;
    const pad = (hi - lo) * 0.06;
    return { lo: lo - pad, hi: hi + pad };
  }, [points]);

  const x = (i: number) => PAD.left + (iw * i) / Math.max(1, points.length - 1);
  const y = (v: number) => PAD.top + ih * (1 - (v - lo) / (hi - lo));
  const line = (key: "p10" | "p50" | "p90" | "real50") => points.map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(p[key]).toFixed(1)}`).join(" ");
  const band = `${line("p90")} ${[...points].reverse().map((p, i) => `L${x(points.length - 1 - i).toFixed(1)},${y(p.p10).toFixed(1)}`).join(" ")} Z`;

  const pick = (clientX: number) => {
    const box = ref.current?.getBoundingClientRect();
    if (!box) return;
    const i = Math.round(((clientX - box.left) / box.width - PAD.left / W) / (iw / W) * (points.length - 1));
    setHover(Math.min(points.length - 1, Math.max(0, i)));
  };

  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => ({ v: lo + f * (hi - lo), y: y(lo + f * (hi - lo)) }));
  const active = hover !== null ? points[hover] : null;

  return (
    <div className="relative w-full min-w-0" data-testid="simulator-chart">
      <svg
        ref={ref}
        viewBox={`0 0 ${W} ${H}`}
        className="block h-auto w-full touch-none select-none"
        role="img"
        aria-label={labels.bull}
        onPointerMove={(e) => pick(e.clientX)}
        onPointerLeave={() => setHover(null)}
      >
        {ticks.map((tk, i) => (
          <g key={i}>
            <line x1={PAD.left} x2={W - PAD.right} y1={tk.y} y2={tk.y} stroke="var(--hairline)" strokeWidth={1} />
            <text x={PAD.left - 8} y={tk.y + 4} textAnchor="end" fontSize={10} fill="var(--fg-muted)">
              {format(tk.v)}
            </text>
          </g>
        ))}
        {y(0) >= PAD.top && y(0) <= H - PAD.bottom && (
          <line x1={PAD.left} x2={W - PAD.right} y1={y(0)} y2={y(0)} stroke="var(--danger)" strokeDasharray="4 4" strokeWidth={1} />
        )}
        <path d={band} fill="var(--accent)" opacity={0.16} />
        <path d={line("p10")} fill="none" stroke="var(--accent)" strokeWidth={1} strokeDasharray="3 3" opacity={0.7} />
        <path d={line("p90")} fill="none" stroke="var(--accent)" strokeWidth={1} strokeDasharray="3 3" opacity={0.7} />
        <path d={line("real50")} fill="none" stroke="var(--warning)" strokeWidth={1.5} strokeDasharray="6 4" opacity={0.9} />
        <path d={line("p50")} fill="none" stroke="var(--accent)" strokeWidth={2.5} />
        {[0, Math.floor(points.length / 2), points.length - 1].map((i) => (
          <text key={i} x={x(i)} y={H - 8} textAnchor="middle" fontSize={10} fill="var(--fg-muted)">
            {monthLabel(i)}
          </text>
        ))}
        {active && (
          <g>
            <line x1={x(hover!)} x2={x(hover!)} y1={PAD.top} y2={H - PAD.bottom} stroke="var(--fg-subtle)" strokeWidth={1} />
            <circle cx={x(hover!)} cy={y(active.p50)} r={4} fill="var(--accent)" />
          </g>
        )}
      </svg>
      {active && (
        <div
          className="pointer-events-none absolute top-1 z-10 min-w-36 rounded-xl border border-hairline-strong bg-bg-elevated px-3 py-2 text-xs shadow-lg"
          style={{ left: `min(max(0px, ${(x(hover!) / W) * 100}% - 80px), calc(100% - 160px))` }}
          data-testid="simulator-tooltip"
        >
          <p className="mb-1 font-semibold">{monthLabel(hover!)}</p>
          <div className="flex justify-between gap-3"><span className="text-fg-muted">{labels.bull}</span><span className="tabular">{format(active.p90)}</span></div>
          <div className="flex justify-between gap-3"><span className="text-fg-muted">{labels.base}</span><span className="tabular font-medium">{format(active.p50)}</span></div>
          <div className="flex justify-between gap-3"><span className="text-fg-muted">{labels.bear}</span><span className="tabular">{format(active.p10)}</span></div>
          <div className="flex justify-between gap-3"><span className="text-fg-muted">{labels.real}</span><span className="tabular">{format(active.real50)}</span></div>
        </div>
      )}
    </div>
  );
}
