"use client";

import { useEffect, useRef, useState } from "react";
import type { DayKey } from "@/lib/types";
import type { TodayWeekDatum } from "./TodayWeekChart";

type TodayWeekChartComponent = typeof import("./TodayWeekChart").TodayWeekChart;

function ChartPlaceholder() {
  return (
    <div aria-hidden className="flex h-full items-end gap-3 px-6 pb-5 pt-6 opacity-40">
      {[3, 5, 2, 6, 4, 3, 5].map((height, index) => (
        <span key={index} className="w-full rounded-t-md bg-fill-strong" style={{ height: `${height * 12}%` }} />
      ))}
    </div>
  );
}

export function LazyTodayWeekChart({ data, today, doneLabel, habitsLabel }: { data: TodayWeekDatum[]; today: DayKey; doneLabel: string; habitsLabel: string }) {
  const region = useRef<HTMLDivElement>(null);
  const [nearViewport, setNearViewport] = useState(false);
  const [Chart, setChart] = useState<TodayWeekChartComponent | null>(null);

  useEffect(() => {
    const node = region.current;
    if (!node || nearViewport) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      setNearViewport(true);
      observer.disconnect();
      void import("./TodayWeekChart").then((module) => setChart(() => module.TodayWeekChart));
    }, { rootMargin: "500px 0px" });
    observer.observe(node);
    return () => observer.disconnect();
  }, [nearViewport]);

  return (
    <div ref={region} data-testid="today-week-chart" className="mt-3 h-36">
      {nearViewport && Chart ? (
        <Chart data={data} today={today} doneLabel={doneLabel} habitsLabel={habitsLabel} />
      ) : (
        <ChartPlaceholder />
      )}
    </div>
  );
}
