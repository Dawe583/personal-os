"use client";

import { Bar, CartesianGrid, Cell, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ACTIVE_DOT, AXIS_TICK, ChartTooltip, TrendDot } from "@/components/ui/charts";
import type { DayKey } from "@/lib/types";

export interface TodayWeekDatum {
  day: DayKey;
  count: number;
  label: string;
  rate: number | null;
}

export function TodayWeekChart({ data, today, doneLabel, habitsLabel }: { data: TodayWeekDatum[]; today: DayKey; doneLabel: string; habitsLabel: string }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <ComposedChart data={data} margin={{ top: 8, right: 6, bottom: 0, left: 6 }}>
        <defs>
          <linearGradient id="today-bars" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--accent)" stopOpacity={0.95} />
            <stop offset="1" stopColor="var(--accent)" stopOpacity={0.45} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} stroke="var(--hairline)" />
        <XAxis dataKey="label" axisLine={false} tickLine={false} tick={AXIS_TICK} />
        <YAxis yAxisId="count" hide allowDecimals={false} />
        <YAxis yAxisId="rate" hide domain={[0, 100]} />
        <Tooltip
          cursor={{ fill: "var(--fill)", radius: 8 }}
          animationDuration={160}
          content={<ChartTooltip formatValue={(v, key) => (key === "rate" ? `${v}%` : v)} />}
        />
        <Bar yAxisId="count" dataKey="count" name={doneLabel} fill="url(#today-bars)" radius={[7, 7, 3, 3]} maxBarSize={24}>
          {data.map((d) => (
            <Cell key={d.day} fillOpacity={d.day === today ? 1 : 0.55} />
          ))}
        </Bar>
        <Line
          yAxisId="rate"
          type="monotone"
          dataKey="rate"
          name={habitsLabel}
          stroke="var(--success)"
          strokeWidth={2}
          connectNulls={false}
          dot={<TrendDot color="var(--success)" />}
          activeDot={{ ...ACTIVE_DOT, fill: "var(--success)" }}
        />
      </ComposedChart>
    </ResponsiveContainer>
  );
}
