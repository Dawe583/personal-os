"use client";

import { CalendarBlank, Flag, Star } from "@phosphor-icons/react";
import { toast } from "sonner";
import { Badge, CheckCircle } from "@/components/ui/primitives";
import { dueLabelKind } from "@/lib/dates";
import { formatDue } from "@/lib/format";
import { useLocale, useT } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import type { DayKey, Priority, Task, TaskStatus } from "@/lib/types";
import { useUI } from "@/lib/ui";
import { cn } from "@/lib/utils";

export const PRIORITY_COLOR: Record<Priority, string> = {
  0: "var(--fg-subtle)",
  1: "var(--accent)",
  2: "var(--warning)",
  3: "var(--danger)",
};

export function DueBadge({ due, today, done }: { due?: DayKey; today: DayKey; done?: boolean }) {
  const locale = useLocale();
  if (!due) return null;
  const kind = dueLabelKind(due, today);
  return (
    <Badge className={cn(!done && kind === "overdue" && "bg-danger/10 text-danger", !done && kind === "today" && "bg-accent-soft text-accent-text")}>
      <CalendarBlank />
      {formatDue(locale, due, today)}
    </Badge>
  );
}

export function useTaskCompletionToast() {
  const t = useT();
  return (task: Task, status: TaskStatus) => {
    if (status === "done" && task.status !== "done") {
      toast(t("tasks.completed"), {
        description: task.title,
        action: { label: t("common.undo"), onClick: () => useStore.getState().setStatus(task.id, task.status) },
      });
    }
  };
}

export function useToggleTask() {
  const notifyCompletion = useTaskCompletionToast();
  return (task: Task) => {
    useStore.getState().toggleTask(task.id);
    notifyCompletion(task, task.status === "done" ? "todo" : "done");
  };
}

export function TaskRow({
  task,
  today,
  showProject = true,
  showFocus = true,
  stacked = false,
  className,
}: {
  task: Task;
  today: DayKey;
  showProject?: boolean;
  showFocus?: boolean;
  /** Keep the title on its own line above the badges at every width, for narrow columns. */
  stacked?: boolean;
  className?: string;
}) {
  const t = useT();
  const project = useStore((s) => (task.projectId ? s.projects.find((p) => p.id === task.projectId) : undefined));
  const toggleFocus = useStore((s) => s.toggleFocus);
  const openTask = useUI((s) => s.openTask);
  const toggle = useToggleTask();
  const done = task.status === "done";
  const focused = task.focus === today;

  return (
    <div
      className={cn(
        "group/row flex min-h-12 items-center gap-3 rounded-xl px-2.5 py-2 transition-colors hover:bg-fill",
        className,
      )}
    >
      <CheckCircle checked={done} onChange={() => toggle(task)} label={done ? t("tasks.markTodo") : t("tasks.markDone")} color={task.priority >= 2 ? PRIORITY_COLOR[task.priority] : undefined} />
      <button type="button" onClick={() => openTask(task.id)} className={cn("flex min-w-0 flex-1 flex-col items-start gap-1 text-left", !stacked && "sm:flex-row sm:items-center sm:gap-3")}>
        <span className={cn("min-w-0 max-w-full flex-1 text-[14.5px] leading-snug wrap-anywhere", !stacked && "sm:truncate", done && "text-fg-subtle line-through decoration-fg-subtle/50")}>{task.title}</span>
        <span className="flex max-w-full shrink-0 flex-wrap items-center gap-1.5">
          {task.priority > 0 && !done && <Flag className="size-3.5" style={{ color: PRIORITY_COLOR[task.priority] }} weight="fill" aria-label={t(`priority.${task.priority}`)} />}
          {showProject && project && <Badge color={project.color}>{project.name}</Badge>}
          <DueBadge due={task.due} today={today} done={done} />
        </span>
      </button>
      {showFocus && (!done || focused) && (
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
    </div>
  );
}
