"use client";

import { ListChecks, Plus, Repeat, X } from "@phosphor-icons/react";
import { useState } from "react";
import { Badge, CheckCircle } from "@/components/ui/primitives";
import { isRecurring, subtaskProgress } from "@/lib/domain";
import { useT } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import type { Recurrence, Task } from "@/lib/types";
import { cn } from "@/lib/utils";

export const RECURRENCES: Recurrence[] = ["none", "daily", "weekdays", "weekly", "monthly"];

export function RecurrenceBadge({ task }: { task: Task }) {
  const t = useT();
  if (!isRecurring(task)) return null;
  const how = t(`recurrence.${task.recurrence!}`);
  return (
    <Badge title={t("tasks.repeats", { how })} data-recurrence={task.recurrence}>
      <Repeat aria-hidden />
      <span className="sr-only">{t("tasks.repeats", { how })}</span>
      <span aria-hidden>{how}</span>
    </Badge>
  );
}

/** `2/4`, tinted once every subtask is done. */
export function SubtaskCount({ task, className }: { task: Task; className?: string }) {
  const t = useT();
  const progress = subtaskProgress(task);
  if (!progress) return null;
  return (
    <span className={cn("tabular inline-flex items-center gap-1", progress.done === progress.total && "text-success", className)} data-subtask-progress>
      <ListChecks aria-hidden className="size-3" />
      <span className="sr-only">{t("tasks.subtasksProgress", progress)}</span>
      <span aria-hidden>
        {progress.done}/{progress.total}
      </span>
    </span>
  );
}

export function SubtaskBadge({ task }: { task: Task }) {
  if (!subtaskProgress(task)) return null;
  return (
    <Badge>
      <SubtaskCount task={task} />
    </Badge>
  );
}

/** A task's checklist: tick, rename and delete items, and add one with Enter. */
export function SubtaskChecklist({ task, id, className }: { task: Task; id?: string; className?: string }) {
  const t = useT();
  const { addSubtask, updateSubtask, deleteSubtask } = useStore.getState();
  const [draft, setDraft] = useState("");
  const subtasks = task.subtasks ?? [];
  return (
    <div id={id} className={cn("flex flex-col", className)}>
      {subtasks.length > 0 && (
        <ul aria-label={t("tasks.subtasks")} className="flex flex-col">
          {subtasks.map((s) => (
            <li key={s.id} className="group/sub flex min-h-9 items-center gap-2.5">
              <CheckCircle size={18} checked={s.done} onChange={() => updateSubtask(task.id, s.id, { done: !s.done })} label={s.title || t("tasks.subtaskTitle")} />
              <input
                value={s.title}
                onChange={(e) => updateSubtask(task.id, s.id, { title: e.target.value })}
                onBlur={(e) => {
                  if (!e.target.value.trim()) deleteSubtask(task.id, s.id);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                }}
                aria-label={t("tasks.subtaskTitle")}
                className={cn("h-8 min-w-0 flex-1 rounded-md bg-transparent text-[13.5px] outline-none", s.done && "text-fg-subtle line-through decoration-fg-subtle/50")}
              />
              <button
                type="button"
                aria-label={`${t("tasks.subtaskDelete")}: ${s.title}`}
                title={t("tasks.subtaskDelete")}
                onClick={() => deleteSubtask(task.id, s.id)}
                className="grid size-8 shrink-0 place-items-center rounded-lg text-fg-subtle transition-[opacity,color] hover:bg-fill-strong hover:text-danger sm:opacity-0 sm:group-hover/sub:opacity-100 sm:focus-visible:opacity-100"
              >
                <X className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="flex min-h-9 items-center gap-2.5"
        onSubmit={(e) => {
          e.preventDefault();
          if (!draft.trim()) return;
          addSubtask(task.id, draft);
          setDraft("");
        }}
      >
        <button type="submit" aria-label={t("common.add")} disabled={!draft.trim()} className="grid size-[18px] shrink-0 place-items-center rounded-full text-fg-subtle enabled:text-accent-text">
          <Plus className="size-3.5" weight="bold" />
        </button>
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={t("tasks.subtaskAdd")}
          aria-label={t("tasks.subtaskAdd")}
          enterKeyHint="done"
          className="h-8 min-w-0 flex-1 bg-transparent text-[13.5px] outline-none placeholder:text-fg-subtle"
        />
      </form>
    </div>
  );
}
