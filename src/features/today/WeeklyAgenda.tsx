"use client";

import { ArrowBendUpRight, CalendarCheck, Plus } from "@/components/icons";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button, Card, CardHeader, Segmented, Select } from "@/components/ui/primitives";
import { TaskRow } from "@/features/tasks/TaskRow";
import { tasksByDue } from "@/lib/calendar";
import { addDays, fromDayKey } from "@/lib/dates";
import { formatLongDate, formatWeekday } from "@/lib/format";
import { useLocale, useT } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import type { DayKey, Task } from "@/lib/types";
import { useUI } from "@/lib/ui";
import { useRollUnfinished } from "./rollover";

export function WeeklyAgenda({ tasks, today, overdue, onStartFocus }: {
  tasks: Task[];
  today: DayKey;
  overdue: Task[];
  onStartFocus: (id: string) => void;
}) {
  const t = useT();
  const locale = useLocale();
  const rollUnfinished = useRollUnfinished();
  const [selected, setSelected] = useState(today);
  const [expandedDay, setExpandedDay] = useState<DayKey>();
  const days = useMemo(() => Array.from({ length: 8 }, (_, i) => addDays(today, i)), [today]);
  const day = days.includes(selected) ? selected : today;
  const card = useRef<HTMLElement>(null);
  useEffect(() => {
    // Dropdown changes don’t focus the strip. Reveal only the selected date, without moving the page.
    const rail = card.current?.querySelector<HTMLElement>(".edition-days");
    if (!rail) return;
    const reveal = () => {
      const active = rail.querySelector('[aria-checked="true"]')?.getBoundingClientRect();
      if (!active) return;
      const bounds = rail.getBoundingClientRect();
      if (active.left < bounds.left) rail.scrollLeft -= Math.ceil(bounds.left - active.left);
      if (active.right > bounds.right) rail.scrollLeft += Math.ceil(active.right - bounds.right);
    };
    const observer = new ResizeObserver(reveal);
    observer.observe(rail);
    reveal();
    return () => observer.disconnect();
  }, [day]);
  const byDue = useMemo(() => tasksByDue(tasks.filter((task) => task.status !== "done")), [tasks]);
  const scheduled = byDue.get(day) ?? [];
  const selectDay = (next: DayKey) => {
    setSelected(next);
    setExpandedDay(undefined);
  };
  const displayDate = (date: DayKey) => {
    const label = date === today ? t("due.today") : formatLongDate(locale, fromDayKey(date));
    return label + " (" + ((byDue.get(date)?.length ?? 0) + (date === today ? overdue.length : 0)) + ")";
  };
  const rows = day === today ? [...overdue, ...scheduled] : scheduled;
  const limit = day === expandedDay ? rows.length : 6;
  const row = (task: Task) => <TaskRow key={task.id} task={task} today={today} stacked onStartFocus={onStartFocus} />;

  return (
    <Card ref={card} className="edition-agenda lg:col-span-5" aria-label={t("today.weekAgenda")}>
      <CardHeader
        icon={<CalendarCheck />}
        title={t("today.weekAgenda")}
        action={<Link href="/tasks" onClick={() => useStore.getState().setSettings({ tasksView: "calendar" })} className="text-[13px] font-medium text-accent-text hover:underline">{t("tasks.view.calendar")}</Link>}
      />
      <Segmented
        label={t("today.brief.dates")}
        value={day}
        onChange={selectDay}
        className="edition-days"
        options={days.map((date) => ({
          value: date,
          title: displayDate(date),
          label: (
            <span className="edition-day" aria-hidden>
              <span>{formatWeekday(locale, date)}</span>
              <strong>{Number(date.slice(8))}</strong>
              <span className="edition-dots">
                {Array.from({ length: Math.min(3, (byDue.get(date)?.length ?? 0) + (date === today ? overdue.length : 0)) }, (_, i) => <i key={i} />)}
              </span>
            </span>
          ),
        }))}
      />
      <div className="mb-2 flex items-center gap-2">
        <Select value={day} onChange={(e) => selectDay(e.target.value)} aria-label={t("today.agendaDay")} className="min-w-0 flex-1">
          {days.map((date) => (
            <option key={date} value={date}>
              {displayDate(date)}
            </option>
          ))}
        </Select>
        <Button size="sm" onClick={() => useUI.getState().openCapture("task", day)}><Plus />{t("capture.task")}</Button>
      </div>
      <div className="-mx-2.5">
        {rows.length === 0 && <p className="px-2.5 py-3 text-sm text-fg-muted">{t("today.agendaDayEmpty")}</p>}
        {day === today && overdue.length > 0 && (
          <>
            <p className="px-2.5 pt-2 text-xs font-medium text-danger">{t("today.overdue")}</p>
            {overdue.slice(0, limit).map(row)}
          </>
        )}
        {scheduled.slice(0, Math.max(0, limit - (day === today ? overdue.length : 0))).map(row)}
        {rows.length > limit && (
          <Button size="sm" variant="ghost" onClick={() => setExpandedDay(day)}>{t("today.moreTasks", { n: rows.length - limit })}</Button>
        )}
      </div>
      {day === today && rows.length > 0 && (
        <button
          type="button"
          data-testid="roll-unfinished"
          onClick={() => rollUnfinished(today)}
          className="mt-2 flex h-10 w-full items-center gap-2.5 rounded-xl border border-dashed border-hairline-strong px-3 text-[13px] font-medium text-fg-muted transition-colors hover:border-accent hover:text-accent-text [&_svg]:size-4 [&_svg]:shrink-0"
        >
          <ArrowBendUpRight />
          <span className="min-w-0 flex-1 truncate text-left">{t("today.rollOver")}</span>
          <span className="tabular text-xs text-fg-subtle">{rows.length}</span>
        </button>
      )}
    </Card>
  );
}
