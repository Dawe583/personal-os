"use client";

import { Star, Trash } from "@phosphor-icons/react";
import { toast } from "sonner";
import { Dialog } from "@/components/ui/overlays";
import { Button, Field, Input, Segmented, Select, Textarea } from "@/components/ui/primitives";
import { addDays } from "@/lib/dates";
import { useToday } from "@/lib/hooks";
import { useT } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import type { Priority, TaskStatus } from "@/lib/types";
import { useUI } from "@/lib/ui";
import { cn } from "@/lib/utils";
import { useTaskCompletionToast } from "./TaskRow";

export function TaskDialog() {
  const t = useT();
  const today = useToday();
  const notifyCompletion = useTaskCompletionToast();
  const taskId = useUI((s) => s.taskId);
  const openTask = useUI((s) => s.openTask);
  const task = useStore((s) => s.tasks.find((x) => x.id === taskId));
  const projects = useStore((s) => s.projects);
  const { updateTask, setStatus, deleteTask, toggleFocus, restoreTask } = useStore.getState();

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
              setStatus(task.id, s);
              notifyCompletion(task, s);
            }}
            options={[
              { value: "todo", label: t("status.todo") },
              { value: "doing", label: t("status.doing") },
              { value: "done", label: t("status.done") },
            ]}
            className="w-full"
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t("tasks.due")}>
              <Input type="date" value={task.due ?? ""} onChange={(e) => updateTask(task.id, { due: e.target.value || undefined })} />
            </Field>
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
          </div>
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
          <Field label={t("tasks.priority")}>
            <Segmented<`${Priority}`>
              label={t("tasks.priority")}
              value={`${task.priority}`}
              onChange={(p) => updateTask(task.id, { priority: Number(p) as Priority })}
              options={([0, 1, 2, 3] as const).map((p) => ({ value: `${p}` as `${Priority}`, label: t(`priority.${p}`) }))}
              className="w-full"
            />
          </Field>
          <Field label={t("tasks.note")}>
            <Textarea rows={3} value={task.note ?? ""} placeholder={t("tasks.notePlaceholder")} onChange={(e) => updateTask(task.id, { note: e.target.value || undefined })} />
          </Field>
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
