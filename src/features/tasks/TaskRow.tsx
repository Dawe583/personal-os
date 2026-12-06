"use client";

import { CalendarBlank, CaretDown, Flag, Play, Star } from "@/components/icons";
import { useId, useState } from "react";
import { toast } from "sonner";
import { Badge, CheckCircle } from "@/components/ui/primitives";
import { dueLabelKind } from "@/lib/dates";
import { subtaskProgress } from "@/lib/domain";
import { formatDue } from "@/lib/format";
import { useLocale, useT } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import type { DayKey, Priority, Task, TaskStatus } from "@/lib/types";
import { useUI } from "@/lib/ui";
import { cn } from "@/lib/utils";
import { RecurrenceBadge, SubtaskChecklist, SubtaskCount } from "./Subtasks";

export const PRIORITY_COLOR: Record<Priority, string> = {
  0: "var(--fg-subtle)",
  1: "var(--accent)",
  2: "var(--warning)",
  3: "var(--danger)",
};

export function DueBadge({ due, time, today, done }: { due?: DayKey; time?: string; today: DayKey; done?: boolean }) {
  const locale = useLocale();
  if (!due) return null;
  const kind = dueLabelKind(due, today);
  return (
    <Badge className={cn(!done && kind === "overdue" && "bg-danger/10 text-danger", !done && kind === "today" && "bg-accent-soft text-accent-text")}>
      <CalendarBlank />
      {formatDue(locale, due, today)}
      {time && <span className="tabular">{time}</span>}
    </Badge>
  );
}

export function useTaskCompletionToast() {
  const t = useT();
  const locale = useLocale();
  /** `task` is the task before the change; `next` is the occurrence the change filed for a repeating task. */
  return (task: Task, status: TaskStatus, next?: Task) => {
    if (status === "done" && task.status !== "done") {
      toast(t("tasks.completed"), {
        description: next?.due ? `${task.title} · ${t("tasks.nextOccurrence", { date: formatDue(locale, next.due) })}` : task.title,
        action: { label: t("common.undo"), onClick: () => useStore.getState().undoCompletion(task, next?.id) },
      });
    }
  };
}

export function useToggleTask() {
  const notifyCompletion = useTaskCompletionToast();
  return (task: Task) => {
    const next = useStore.getState().toggleTask(task.id);
    notifyCompletion(task, task.status === "done" ? "todo" : "done", next);
  };
}

export function TaskRow({
  task,
  today,
  showProject = true,
  showFocus = true,
  stacked = false,
  onStartFocus,
  className,
}: {
  task: Task;
  today: DayKey;
  showProject?: boolean;
  showFocus?: boolean;
  /** Keep the title on its own line above the badges at every width, for narrow columns. */
  stacked?: boolean;
  onStartFocus?: (id: Task["id"]) => void;
  className?: string;
}) {
  const t = useT();
  const project = useStore((s) => (task.projectId ? s.projects.find((p) => p.id === task.projectId) : undefined));
  const toggleFocus = useStore((s) => s.toggleFocus);
  const openTask = useUI((s) => s.openTask);
  const toggle = useToggleTask();
  const done = task.status === "done";
  const focused = task.focus === today;
  const canFocus = showFocus && (!done || focused);
  const progress = subtaskProgress(task);
  const [expanded, setExpanded] = useState(false);
  const checklistId = useId();

  return (
    <div className={cn("task-row group/row rounded-xl transition-colors hover:bg-fill", className)}>
      <div className={cn(
        "min-h-12 gap-3 px-2.5 py-2",
        stacked ? "grid items-start gap-x-2 gap-y-1" : "flex items-center",
        stacked && "grid-cols-[22px_minmax(0,1fr)] sm:grid-cols-[22px_minmax(0,1fr)_auto]",
      )}>
        <CheckCircle checked={done} onChange={() => toggle(task)} label={done ? t("tasks.markTodo") : t("tasks.markDone")} color={task.priority >= 2 ? PRIORITY_COLOR[task.priority] : undefined} />
        <button type="button" onClick={() => openTask(task.id)} className={cn("flex min-w-0 flex-1 flex-col items-start gap-1 text-left", !stacked && "sm:flex-row sm:items-center sm:gap-3")}>
          <span className={cn("min-w-0 max-w-full flex-1 text-[13px] font-medium tracking-[-0.005em] sm:text-[14.5px] leading-snug wrap-anywhere", !stacked && "sm:truncate", done && "text-fg-subtle line-through decoration-fg-subtle/50")}>{task.title}</span>
          <span className="flex max-w-full shrink-0 flex-wrap items-center gap-1.5">
            {task.priority > 0 && !done && <Flag className="size-3.5" style={{ color: PRIORITY_COLOR[task.priority] }} weight="fill" aria-label={t(`priority.${task.priority}`)} />}
            {showProject && project && <Badge color={project.color}>{project.name}</Badge>}
            <DueBadge due={task.due} time={task.time} today={today} done={done} />
            <RecurrenceBadge task={task} />
          </span>
        </button>
        {progress && (
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={checklistId}
            aria-label={expanded ? t("tasks.subtasksHide") : t("tasks.subtasksShow")}
            title={expanded ? t("tasks.subtasksHide") : t("tasks.subtasksShow")}
            onClick={() => setExpanded((v) => !v)}
            className={cn("flex h-8 shrink-0 items-center gap-1 rounded-lg px-2 text-[11.5px] font-medium text-fg-muted transition-colors hover:bg-fill-strong hover:text-fg", stacked && "col-start-2 row-start-2 justify-self-start", expanded && "bg-fill-strong text-fg")}
          >
            <SubtaskCount task={task} />
            <CaretDown className={cn("size-3 transition-transform", expanded && "rotate-180")} />
          </button>
        )}
        {(canFocus || (!done && onStartFocus)) && <div className={cn("flex items-center", stacked && "col-start-2 row-start-2 justify-self-end sm:col-start-3 sm:row-start-1")}>
        {!done && onStartFocus && (
          <button
            type="button"
            aria-label={t("today.startTaskFocus", { title: task.title })}
            title={t("focus.start")}
            onClick={() => onStartFocus(task.id)}
            className="grid size-8 shrink-0 place-items-center rounded-lg text-fg-muted hover:bg-fill-strong hover:text-fg"
          >
            <Play className="size-4" />
          </button>
        )}
        {canFocus && (
          <button
            type="button"
            aria-pressed={focused}
            aria-label={focused ? t("today.unfocus") : t("today.focus")}
            title={focused ? t("today.unfocus") : t("today.focus")}
            onClick={() => {
              if (!toggleFocus(task.id)) toast(t("today.focusFull"));
            }}
            className={cn(
              "grid size-8 shrink-0 place-items-center rounded-lg transition-[opacity,color] hover:bg-fill-strong",
              focused ? "text-warning" : "text-fg-subtle opacity-100 hover:text-fg sm:opacity-0 sm:group-hover/row:opacity-100 sm:focus-visible:opacity-100",
            )}
          >
            <Star className="size-4" weight={focused ? "fill" : "regular"} />
          </button>
        )}
        </div>}
      </div>
      {progress && expanded && <SubtaskChecklist task={task} id={checklistId} className="pr-2.5 pb-2 pl-[46px]" />}
    </div>
  );
}
