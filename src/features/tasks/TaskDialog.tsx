"use client";

import { CaretDown, ListChecks, Repeat, Star, Trash } from "@/components/icons";
import { useState } from "react";
import { toast } from "sonner";
import { Dialog } from "@/components/ui/overlays";
import { ShellLink } from "@/components/shell/ShellLink";
import { Button, Field, Input, ProgressBar, Segmented, Select, Textarea } from "@/components/ui/primitives";
import { TimeInput } from "@/components/ui/date-fields";
import { CalendarPicker } from "@/components/ui/calendar-picker";
import { addDays, nextDue } from "@/lib/dates";
import { isRecurring, subtaskProgress } from "@/lib/domain";
import { formatDue } from "@/lib/format";
import { useToday } from "@/lib/hooks";
import { useLocale, useT } from "@/lib/i18n";
import { cleanEstimate, formatEstimate, suggestEstimate } from "@/lib/planning";
import { radarTaskSourceExists, validRadarTaskSource } from "@/lib/radar-task";
import { useStore } from "@/lib/store";
import { useFocus } from "@/features/focus/state";
import type { Priority, Recurrence, TaskStatus } from "@/lib/types";
import { useUI } from "@/lib/ui";
import { cn } from "@/lib/utils";
import { RECURRENCES, SubtaskChecklist } from "./Subtasks";
import { useTaskCompletionToast } from "./TaskRow";

export function TaskDialog() {
  const t = useT();
  const locale = useLocale();
  const today = useToday();
  const [subtasksOpen, setSubtasksOpen] = useState(true);
  const notifyCompletion = useTaskCompletionToast();
  const taskId = useUI((s) => s.taskId);
  const openTask = useUI((s) => s.openTask);
  const task = useStore((s) => s.tasks.find((x) => x.id === taskId));
  const source = validRadarTaskSource(task?.radarSource) ? task.radarSource : undefined;
  const sourceExists = useStore((s) => !!source && radarTaskSourceExists(source, s));
  const projects = useStore((s) => s.projects);
  const goals = useStore((s) => s.goals);
  const tasks = useStore((s) => s.tasks);
  const entries = useStore((s) => s.timeEntries);
  const focusMinutes = useFocus((s) => s.taskMinutes);
  const { updateTask, setStatus, deleteTask, toggleFocus, restoreTask } = useStore.getState();
  const progress = task && subtaskProgress(task);
  const suggestion = task && suggestEstimate(task, tasks, entries, focusMinutes);
  const upcoming = task && task.status !== "done" ? nextDue(task.recurrence, task.due, today, task.recurrenceDay) : undefined;

  return (
    <Dialog open={!!task} onOpenChange={(o) => !o && openTask(null)} title={t("tasks.edit")} hideTitle>
      {task && (
        <div className="flex flex-col gap-4">
          <Textarea
            aria-label={t("tasks.titleField")}
            key={task.id}
            defaultValue={task.title}
            rows={2}
            onChange={(e) => updateTask(task.id, { title: e.target.value.replace(/\n/g, " ") })}
            onBlur={(e) => {
              if (!e.target.value.trim()) e.target.value = task.title;
            }}
            className="border-transparent bg-transparent px-0 py-0 text-xl leading-snug font-semibold tracking-tight focus:border-transparent"
          />
          <Segmented<TaskStatus>
            label={t("tasks.status")}
            value={task.status}
            onChange={(s) => {
              notifyCompletion(task, s, setStatus(task.id, s));
            }}
            options={[
              { value: "todo", label: t("status.todo") },
              { value: "doing", label: t("status.doing") },
              { value: "done", label: t("status.done") },
            ]}
            className="w-full"
          />
          <div className="grid gap-3 sm:grid-cols-[1fr_auto_1fr]">
            <Field label={t("tasks.due")}>
              <CalendarPicker value={task.due ?? ""} onChange={(v) => updateTask(task.id, { due: v || undefined })} />
            </Field>
            <Field label={t("tasks.time")}>
              <TimeInput value={task.due ? (task.time ?? "") : ""} disabled={!task.due} onChange={(v) => updateTask(task.id, { time: v || undefined })} />
            </Field>
            <Field label={t("tasks.recurrence")}>
              <Select
                value={isRecurring(task) ? task.recurrence : "none"}
                onChange={(e) => {
                  const recurrence = e.target.value as Recurrence;
                  // A repeating task needs a date to repeat from; today is the natural start.
                  updateTask(task.id, { recurrence: recurrence === "none" ? undefined : recurrence, ...(recurrence !== "none" && !task.due ? { due: today } : {}) });
                }}
              >
                {RECURRENCES.map((r) => (
                  <option key={r} value={r}>
                    {t(`recurrence.${r}`)}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label={t("plan.estimate")}>
            <div className="flex items-center gap-2">
              <Input
                type="number"
                inputMode="numeric"
                min={5}
                step={5}
                className="w-28"
                data-testid="task-estimate"
                defaultValue={task.estimateMin ?? ""}
                key={`${task.id}:${task.estimateMin ?? ""}`}
                placeholder="30"
                onBlur={(e) => { const v = cleanEstimate(e.target.value); if (v !== task.estimateMin) updateTask(task.id, { estimateMin: v }); }}
              />
              <span className="text-sm text-fg-muted">min</span>
              {suggestion !== undefined && suggestion !== task.estimateMin && (
                <Button size="sm" variant="ghost" title={t("plan.suggested")} onClick={() => updateTask(task.id, { estimateMin: suggestion })} data-testid="task-estimate-suggest">
                  {t("plan.suggest", { time: formatEstimate(suggestion) })}
                </Button>
              )}
            </div>
          </Field>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                [t("due.today"), today],
                [t("due.tomorrow"), addDays(today, 1)],
                [t("due.nextWeek"), addDays(today, 7)],
                [t("due.none"), undefined],
              ] as const
            ).map(([label, value]) => (
              <button
                key={label}
                type="button"
                onClick={() => updateTask(task.id, { due: value })}
                className={cn("h-7 rounded-full border border-hairline px-2.5 text-xs font-medium", task.due === value ? "bg-accent-soft text-accent-text" : "text-fg-muted hover:bg-fill")}
              >
                {label}
              </button>
            ))}
          </div>
          {upcoming && (
            <p className="-mt-1 flex items-center gap-1.5 text-xs text-fg-muted" data-recurrence-hint>
              <Repeat className="size-3.5 shrink-0 text-accent-text" />
              {t("tasks.recurrenceHint", { date: formatDue(locale, upcoming, today) })}
            </p>
          )}
          <Field label={t("tasks.project")}>
            <Select value={task.projectId ?? ""} onChange={(e) => updateTask(task.id, { projectId: e.target.value || undefined })}>
              <option value="">{t("tasks.noProject")}</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t("goals.linkedGoal")}>
            <Select value={task.goalId ?? ""} onChange={(e) => updateTask(task.id, { goalId: e.target.value || undefined })}>
              <option value="">{t("goals.noLinkedGoal")}</option>
              {task.goalId && !goals.some((goal) => goal.id === task.goalId) && <option value={task.goalId}>{t("goals.missingGoal")}</option>}
              {goals.map((goal) => (
                <option key={goal.id} value={goal.id}>
                  {goal.title}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t("tasks.priority")}>
            <Segmented<`${Priority}`>
              label={t("tasks.priority")}
              value={`${task.priority}`}
              onChange={(p) => updateTask(task.id, { priority: Number(p) as Priority })}
              options={([0, 1, 2, 3] as const).map((p) => ({ value: `${p}` as `${Priority}`, label: t(`priority.${p}`) }))}
              className="w-full"
            />
          </Field>
          <section className="rounded-2xl border border-hairline px-3 py-2.5">
            <button type="button" aria-expanded={subtasksOpen} aria-controls="task-subtasks" onClick={() => setSubtasksOpen((v) => !v)} className="flex w-full items-center gap-2 text-xs font-medium text-fg-muted hover:text-fg">
              <ListChecks className="size-4" />
              {t("tasks.subtasks")}
              {progress && (
                <span className={cn("tabular", progress.done === progress.total && "text-success")}>
                  {progress.done}/{progress.total}
                </span>
              )}
              <CaretDown className={cn("ml-auto size-3.5 transition-transform", subtasksOpen && "rotate-180")} />
            </button>
            {progress && <ProgressBar label={t("tasks.subtasks")} value={progress.done / progress.total} color={progress.done === progress.total ? "var(--success)" : undefined} className="mt-2.5" />}
            {subtasksOpen && <SubtaskChecklist task={task} id="task-subtasks" className="mt-1.5" />}
          </section>
          <Field label={t("tasks.note")}>
            <Textarea rows={3} value={task.note ?? ""} placeholder={t("tasks.notePlaceholder")} onChange={(e) => updateTask(task.id, { note: e.target.value || undefined })} />
          </Field>
          {source && (sourceExists ?
            <ShellLink href={source.href} onClick={() => openTask(null)} className="self-start rounded text-sm text-accent-text underline">{t("radar.plan.source")}</ShellLink> :
            <p className="text-sm text-fg-muted">{t("radar.plan.sourceMissing")}</p>)}
          <div className="flex items-center justify-between gap-2 pt-1">
            <Button
              variant="danger"
              size="sm"
              onClick={() => {
                deleteTask(task.id);
                openTask(null);
                toast(t("tasks.deleted"), { action: { label: t("common.undo"), onClick: () => restoreTask(task) } });
              }}
            >
              <Trash />
              {t("common.delete")}
            </Button>
            <div className="flex gap-2">
              {(task.status !== "done" || task.focus === today) && (
                <Button
                  size="sm"
                  aria-pressed={task.focus === today}
                  onClick={() => {
                    if (!toggleFocus(task.id)) toast(t("today.focusFull"));
                  }}
                  className={cn(task.focus === today && "text-warning")}
                >
                  <Star weight={task.focus === today ? "fill" : "regular"} />
                  {t("today.priorityShort")}
                </Button>
              )}
              <Button variant="primary" size="sm" onClick={() => openTask(null)}>
                {t("common.done")}
              </Button>
            </div>
          </div>
        </div>
      )}
    </Dialog>
  );
}
