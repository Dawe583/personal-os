"use client";

import { CalendarBlank, CaretLeft, CaretRight, Plus, Repeat } from "@/components/icons";
import { motion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Badge, Button, Card, EmptyState, Input } from "@/components/ui/primitives";
import { addMonths, isOverdueDay, monthGrid, monthOf, moveDay, tasksByDue, type MonthKey } from "@/lib/calendar";
import { fromDayKey } from "@/lib/dates";
import { isRecurring } from "@/lib/domain";
import { formatDayMonth, formatLongDate, formatMonth, formatWeekday } from "@/lib/format";
import { plural, useLocale, useT } from "@/lib/i18n";
import { spring } from "@/lib/motion";
import { useStore } from "@/lib/store";
import type { DayKey, Project, Task } from "@/lib/types";
import { cn } from "@/lib/utils";
import { TaskRow } from "./TaskRow";

/** Chips shown in a day cell on wide screens, and dots on phones, before the rest collapses into "+n". */
const MAX_CHIPS = 2;
const MAX_DOTS = 3;

function taskTone(task: Task, overdue: boolean, projects: Map<string, Project>) {
  if (task.status === "done") return "var(--fg-subtle)";
  if (overdue) return "var(--danger)";
  return (task.projectId && projects.get(task.projectId)?.color) || "var(--accent)";
}

function DayCell({
  day,
  tasks,
  today,
  selected,
  outside,
  projects,
  label,
  onSelect,
}: {
  day: DayKey;
  tasks: Task[];
  today: DayKey;
  selected: boolean;
  outside: boolean;
  projects: Map<string, Project>;
  label: string;
  onSelect: () => void;
}) {
  const isToday = day === today;
  const overdue = isOverdueDay(tasks, day, today);
  return (
    <div role="gridcell" aria-selected={selected} className="min-w-0">
      <button
        type="button"
        data-day={day}
        tabIndex={selected ? 0 : -1}
        aria-label={label}
        aria-current={isToday ? "date" : undefined}
        onClick={onSelect}
        className={cn(
          "relative flex h-full min-h-[52px] w-full flex-col items-center gap-1 rounded-[14px] border border-transparent p-1 text-left transition-colors sm:min-h-[92px] sm:items-stretch sm:p-1.5",
          selected ? "border-accent/45 bg-accent-soft" : "hover:bg-fill",
          outside && !selected && "opacity-45",
        )}
      >
        <span
          className={cn(
            "tabular grid size-6 shrink-0 place-items-center rounded-full text-xs font-medium",
            isToday ? "bg-accent font-semibold text-accent-fg" : overdue ? "bg-danger/12 font-semibold text-danger" : "text-fg",
          )}
        >
          {Number(day.slice(8))}
        </span>

        <span className="hidden min-w-0 flex-col gap-0.5 sm:flex">
          {tasks.slice(0, MAX_CHIPS).map((x) => {
            const done = x.status === "done";
            const late = overdue && !done;
            return (
              <span
                key={x.id}
                className={cn("flex h-[19px] items-center gap-1.5 rounded-md px-1.5 text-[11px] leading-none", late ? "bg-danger/10 text-danger" : "bg-fill text-fg", done && "text-fg-subtle line-through")}
              >
                <span className="size-1.5 shrink-0 rounded-full" style={{ background: taskTone(x, late, projects) }} />
                <span className="min-w-0 flex-1 truncate">{x.title}</span>
                {isRecurring(x) && <Repeat className="size-2.5 shrink-0 opacity-70" aria-hidden />}
              </span>
            );
          })}
          {tasks.length > MAX_CHIPS && <span className="tabular px-1.5 text-[11px] font-medium text-fg-muted">+{tasks.length - MAX_CHIPS}</span>}
        </span>

        <span className="flex h-1.5 items-center gap-[3px] sm:hidden" aria-hidden>
          {tasks.slice(0, MAX_DOTS).map((x) => (
            <span key={x.id} className={cn("size-1.5 rounded-full", x.status === "done" && "opacity-45")} style={{ background: taskTone(x, overdue && x.status !== "done", projects) }} />
          ))}
          {tasks.length > MAX_DOTS && <span className="size-1 rounded-full bg-fg-subtle" />}
        </span>
      </button>
    </div>
  );
}

/** Month grid of tasks by due date, with the selected day's tasks and a quick-add beside it. */
export function CalendarView({ tasks, today, showProject, onAdd }: { tasks: Task[]; today: DayKey; showProject: boolean; onAdd: (title: string, due: DayKey) => void }) {
  const t = useT();
  const locale = useLocale();
  const weekStartsOn = useStore((s) => s.settings.weekStartsOn);
  const projectList = useStore((s) => s.projects);
  const [selected, setSelected] = useState<DayKey>(today);
  const [month, setMonth] = useState<MonthKey>(() => monthOf(today));
  const [direction, setDirection] = useState(0);
  const [draft, setDraft] = useState("");
  const grid = useRef<HTMLDivElement>(null);
  const focusAfterMove = useRef(false);

  const projects = useMemo(() => new Map(projectList.map((p) => [p.id, p])), [projectList]);
  const byDue = useMemo(() => tasksByDue(tasks), [tasks]);
  const days = useMemo(() => monthGrid(month, weekStartsOn), [month, weekStartsOn]);
  const dayTasks = byDue.get(selected) ?? [];
  const openCount = dayTasks.filter((x) => x.status !== "done").length;
  const selectedOverdue = isOverdueDay(dayTasks, selected, today);
  const taskWord = (n: number) => plural(locale, n, [t("calendar.tasks.one"), t("calendar.tasks.few"), t("calendar.tasks.many")]);

  const select = (day: DayKey) => {
    const next = monthOf(day);
    if (next !== month) {
      setDirection(next > month ? 1 : -1);
      setMonth(next);
    }
    setSelected(day);
  };
  const turn = (n: number) => {
    setDirection(n);
    setMonth((m) => addMonths(m, n));
  };

  // Arrow keys move the selection; the new day's button only exists after the render, so focus follows here.
  useEffect(() => {
    if (!focusAfterMove.current) return;
    focusAfterMove.current = false;
    grid.current?.querySelector<HTMLButtonElement>(`[data-day="${selected}"]`)?.focus();
  }, [selected]);

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start xl:grid-cols-[minmax(0,1fr)_380px]">
      <Card className="p-3 sm:p-5">
        <header className="mb-3 flex flex-wrap items-center gap-2 px-1">
          <h2 className="w-full min-w-0 text-lg font-semibold tracking-tight sm:w-auto sm:flex-1" aria-live="polite">
            {formatMonth(locale, month)}
          </h2>
          <Button size="sm" onClick={() => select(today)} disabled={selected === today && month === monthOf(today)}>
            {t("calendar.today")}
          </Button>
          <Button variant="ghost" size="icon-sm" onClick={() => turn(-1)} aria-label={t("calendar.prev")} title={t("calendar.prev")}>
            <CaretLeft weight="bold" />
          </Button>
          <Button variant="ghost" size="icon-sm" onClick={() => turn(1)} aria-label={t("calendar.next")} title={t("calendar.next")}>
            <CaretRight weight="bold" />
          </Button>
        </header>

        <div
          ref={grid}
          role="grid"
          aria-label={t("calendar.grid")}
          onKeyDown={(e) => {
            if (e.metaKey || e.ctrlKey || e.altKey) return;
            const next = moveDay(selected, e.key, weekStartsOn);
            if (!next) return;
            e.preventDefault();
            focusAfterMove.current = true;
            select(next);
          }}
        >
          <div role="row" className="mb-1 grid grid-cols-7 gap-1">
            {days.slice(0, 7).map((d) => (
              <span key={d} role="columnheader" aria-label={formatWeekday(locale, d, "long")} className={cn("py-1 text-center text-[11px] font-semibold tracking-wide uppercase", [0, 6].includes(fromDayKey(d).getDay()) ? "text-fg-subtle" : "text-fg-muted")}>
                {formatWeekday(locale, d)}
              </span>
            ))}
          </div>
          <motion.div key={month} initial={{ opacity: 0, x: direction * 18 }} animate={{ opacity: 1, x: 0 }} transition={spring.gentle} className="flex flex-col gap-1">
            {Array.from({ length: days.length / 7 }, (_, w) => (
              <div key={days[w * 7]} role="row" className="grid grid-cols-7 gap-1">
                {days.slice(w * 7, w * 7 + 7).map((d) => {
                  const list = byDue.get(d) ?? [];
                  const open = list.filter((x) => x.status !== "done").length;
                  const label = [formatLongDate(locale, fromDayKey(d)), list.length > 0 && `${list.length} ${taskWord(list.length)}`, isOverdueDay(list, d, today) && `${open} ${t("calendar.overdue")}`].filter(Boolean).join(", ");
                  return <DayCell key={d} day={d} tasks={list} today={today} selected={d === selected} outside={monthOf(d) !== month} projects={projects} label={label} onSelect={() => select(d)} />;
                })}
              </div>
            ))}
          </motion.div>
        </div>
      </Card>

      <Card className="px-2.5 sm:px-4" aria-live="polite">
        <header className="mb-2 flex min-h-8 items-center justify-between gap-3 px-2.5">
          <h2 className="min-w-0 flex-1 text-[15px] font-semibold tracking-tight">{formatLongDate(locale, fromDayKey(selected))}</h2>
          {selectedOverdue ? (
            <Badge className="shrink-0 bg-danger/10 text-danger">
              {openCount} {t("calendar.overdue")}
            </Badge>
          ) : dayTasks.length > 0 ? (
            <span className="tabular shrink-0 text-xs text-fg-subtle">{t("calendar.doneCount", { done: dayTasks.length - openCount, total: dayTasks.length })}</span>
          ) : selected === today ? (
            <Badge className="shrink-0 bg-accent-soft text-accent-text">{t("calendar.today")}</Badge>
          ) : null}
        </header>

        <motion.div key={selected} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={spring.gentle}>
          {dayTasks.length === 0 ? (
            <EmptyState icon={<CalendarBlank />} title={t("calendar.empty")} hint={t("calendar.emptyHint")} className="py-7" />
          ) : (
            dayTasks.map((x) => <TaskRow key={x.id} task={x} today={today} showProject={showProject} stacked />)
          )}
        </motion.div>

        <form
          className="mt-3 flex gap-2 px-1"
          onSubmit={(e) => {
            e.preventDefault();
            if (!draft.trim()) return;
            onAdd(draft, selected);
            setDraft("");
          }}
        >
          <Input className="min-w-0" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={t("calendar.addFor", { date: formatDayMonth(locale, selected) })} aria-label={t("calendar.addFor", { date: formatDayMonth(locale, selected) })} />
          <Button type="submit" variant="primary" size="icon" aria-label={t("common.add")} disabled={!draft.trim()}>
            <Plus />
          </Button>
        </form>
      </Card>
    </div>
  );
}
