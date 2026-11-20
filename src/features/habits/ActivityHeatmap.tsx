"use client";

import { useMemo, useState } from "react";
import { activityLevel, habitActivity, lastNDays, type DayActivity } from "@/lib/dates";
import { formatDayMonth, formatMonthShort, formatWeekday } from "@/lib/format";
import { useLocale, useT, type TFunction } from "@/lib/i18n";
import type { DayKey, Habit } from "@/lib/types";
import { cn } from "@/lib/utils";

export const ACTIVITY_WEEKS = 12;
const DAYS = ACTIVITY_WEEKS * 7;

/** Accent at rising strength; level 0 is the empty track. */
const LEVEL_FILL = ["var(--fill-strong)", "color-mix(in oklab, var(--accent) 28%, transparent)", "color-mix(in oklab, var(--accent) 52%, transparent)", "color-mix(in oklab, var(--accent) 76%, transparent)", "var(--accent)"];

function describe(t: TFunction, date: string, { done, total }: DayActivity): string {
  return total === 0 ? t("habits.activityNone", { date }) : t("habits.activityDay", { date, done, total });
}

/**
 * The last 84 days as a 12 x 7 grid, oldest week on the left and today in the bottom right corner.
 * Each square shades by how many of that day's scheduled habits were done. One square is in the tab
 * order; the arrow keys move between them, and hover, focus or a tap shows the day's numbers.
 */
export function ActivityHeatmap({ habits, today, className }: { habits: Habit[]; today: DayKey; className?: string }) {
  const t = useT();
  const locale = useLocale();
  const cells = useMemo(() => habitActivity(habits, lastNDays(DAYS, today)), [habits, today]);
  const [cursor, setCursor] = useState(DAYS - 1);
  const [shown, setShown] = useState<number | null>(null);

  // A column gets a month label when a month starts in it. The first column is labelled only if the next one is not.
  const months = useMemo(() => {
    const monthOf = (column: number) => cells[column * 7 + 6].day.slice(0, 7);
    return Array.from({ length: ACTIVITY_WEEKS }, (_, column) => {
      const month = monthOf(column);
      if (column === 0) return monthOf(1) === month ? month : null;
      return monthOf(column - 1) === month ? null : month;
    });
  }, [cells]);

  const move = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 }[event.key];
    const next = event.key === "Home" ? 0 : event.key === "End" ? DAYS - 1 : step === undefined ? null : cursor + step;
    if (next === null) return;
    event.preventDefault();
    if (next < 0 || next >= DAYS) return;
    setCursor(next);
    event.currentTarget.querySelector<HTMLElement>(`[data-cell="${next}"]`)?.focus();
  };

  const active = shown === null ? null : cells[shown];
  const column = shown === null ? 0 : Math.floor(shown / 7);
  const row = shown === null ? 0 : shown % 7;
  const anchor = ((column + 0.5) / ACTIVITY_WEEKS) * 100;

  return (
    <div className={className}>
      <div className="mb-1.5 grid h-3.5 grid-cols-12 gap-[3px] pl-9 text-[10.5px] leading-none font-medium text-fg-subtle capitalize" aria-hidden>
        {months.map((month, i) => (
          <span key={i} className="whitespace-nowrap">
            {month ? formatMonthShort(locale, month) : ""}
          </span>
        ))}
      </div>
      <div className="flex items-stretch gap-2">
        <div className="grid w-7 shrink-0 grid-rows-7 gap-[3px] text-[10.5px] leading-none font-medium text-fg-subtle capitalize" aria-hidden>
          {cells.slice(0, 7).map((c, i) => (
            <span key={c.day} className="flex items-center">
              {i % 2 === 0 ? formatWeekday(locale, c.day, "short") : ""}
            </span>
          ))}
        </div>
        <div className="relative min-w-0 flex-1">
          <div role="group" aria-label={t("habits.activity", { n: ACTIVITY_WEEKS })} onKeyDown={move} onMouseLeave={() => setShown(null)} className="grid grid-flow-col grid-cols-12 grid-rows-7 gap-[3px]">
            {cells.map((cell, i) => {
              const level = activityLevel(cell.done, cell.total);
              return (
                <button
                  key={cell.day}
                  type="button"
                  data-cell={i}
                  data-level={level}
                  tabIndex={i === cursor ? 0 : -1}
                  aria-label={describe(t, formatDayMonth(locale, cell.day), cell)}
                  onMouseEnter={() => setShown(i)}
                  onFocus={() => (setCursor(i), setShown(i))}
                  onBlur={() => setShown((s) => (s === i ? null : s))}
                  className={cn(
                    "aspect-square w-full rounded-[5px] outline-offset-1 transition-[transform,box-shadow] duration-150 hover:scale-110",
                    cell.total === 0 && "opacity-45",
                    cell.day === today && "ring-[1.5px] ring-fg-muted ring-inset",
                    shown === i && "scale-110 shadow-[0_0_0_1.5px_var(--fg-muted)]",
                  )}
                  style={{ background: LEVEL_FILL[level] }}
                />
              );
            })}
          </div>
          {active && (
            <div
              aria-hidden
              className="glass-strong pointer-events-none absolute z-10 rounded-xl px-2.5 py-1.5 text-xs whitespace-nowrap"
              style={{ left: `${anchor}%`, top: `calc(${(row / 7) * 100}% - 8px)`, transform: `translate(-${anchor}%, -100%)`, background: "color-mix(in oklab, var(--bg) 90%, transparent)" }}
            >
              <p className="font-medium first-letter:uppercase">
                {formatWeekday(locale, active.day, "short")} {formatDayMonth(locale, active.day)}
              </p>
              <p className="tabular mt-0.5 text-fg-muted">{active.total === 0 ? t("habits.activityNoneShort") : t("habits.activityCount", { done: active.done, total: active.total })}</p>
            </div>
          )}
        </div>
      </div>
      <div className="mt-3 flex items-center justify-end gap-1.5 text-[11px] text-fg-subtle" aria-hidden>
        {t("habits.activityLess")}
        {LEVEL_FILL.map((fill, level) => (
          <span key={level} className="size-2.5 rounded-[3px]" style={{ background: fill }} />
        ))}
        {t("habits.activityMore")}
      </div>
    </div>
  );
}
