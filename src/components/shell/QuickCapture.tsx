"use client";

import { CornerDownLeft, ListTodo, NotebookPen } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Dialog } from "@/components/ui/overlays";
import { Button, Segmented, Select, Textarea } from "@/components/ui/primitives";
import { addDays } from "@/lib/dates";
import { parseTags } from "@/lib/domain";
import { useToday } from "@/lib/hooks";
import { useT } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import type { Priority } from "@/lib/types";
import { useUI } from "@/lib/ui";
import { cn } from "@/lib/utils";

type DueChoice = "none" | "today" | "tomorrow";

function CaptureForm() {
  const t = useT();
  const router = useRouter();
  const today = useToday();
  const kind = useUI((s) => s.captureKind);
  const { setCaptureKind, closeCapture, openTask, openNote } = useUI.getState();
  const projects = useStore((s) => s.projects);
  const [text, setText] = useState("");
  const [due, setDue] = useState<DueChoice>("today");
  const [priority, setPriority] = useState<Priority>(0);
  const [projectId, setProjectId] = useState("");

  const save = () => {
    const value = text.trim();
    if (!value) return;
    const { addTask, addNote } = useStore.getState();
    if (kind === "task") {
      const task = addTask({
        title: value.replace(/\s*\n\s*/g, " "),
        priority,
        projectId: projectId || undefined,
        due: due === "today" ? today : due === "tomorrow" ? addDays(today, 1) : undefined,
      });
      toast(t("capture.taskSaved"), { description: task.title, action: { label: t("common.open"), onClick: () => openTask(task.id) } });
    } else {
      const [first, ...rest] = value.split("\n");
      const tags = parseTags((value.match(/(^|\s)#[\p{L}\d_-]+/gu) ?? []).join(" "));
      const note = addNote({ title: first.slice(0, 120), body: rest.join("\n").trim(), tags });
      toast(t("capture.noteSaved"), {
        description: note.title,
        action: {
          label: t("common.open"),
          onClick: () => {
            openNote(note.id);
            router.push("/notes");
          },
        },
      });
    }
    closeCapture();
  };

  return (
    <form
      className="flex flex-col gap-3.5"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <Segmented
        label={t("capture.kind")}
        value={kind}
        onChange={setCaptureKind}
        options={[
          { value: "task", label: t("capture.task"), icon: <ListTodo /> },
          { value: "note", label: t("capture.note"), icon: <NotebookPen /> },
        ]}
        className="self-start"
      />
      <Textarea
        autoFocus
        rows={kind === "task" ? 2 : 5}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (kind === "task" ? !e.shiftKey : e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            save();
          }
        }}
        placeholder={kind === "task" ? t("capture.taskPlaceholder") : t("capture.notePlaceholder")}
        aria-label={kind === "task" ? t("capture.taskPlaceholder") : t("capture.notePlaceholder")}
        className="text-base"
      />
      {kind === "task" && (
        <div className="flex flex-wrap items-center gap-2">
          <Segmented<DueChoice>
            label={t("tasks.due")}
            value={due}
            onChange={setDue}
            options={[
              { value: "today", label: t("due.today") },
              { value: "tomorrow", label: t("due.tomorrow") },
              { value: "none", label: t("due.none") },
            ]}
          />
          <div className="flex h-9 items-center gap-0.5 rounded-xl border border-hairline bg-fill p-0.5" role="radiogroup" aria-label={t("tasks.priority")}>
            {([0, 1, 2, 3] as const).map((p) => (
              <button
                key={p}
                type="button"
                role="radio"
                aria-checked={priority === p}
                onClick={() => setPriority(p)}
                className={cn("h-full rounded-[10px] px-2.5 text-[13px] font-medium", priority === p ? "bg-glass-strong text-fg shadow-[0_1px_3px_rgb(0_0_0/0.12)]" : "text-fg-muted")}
              >
                {t(`priority.${p}`)}
              </button>
            ))}
          </div>
          {projects.length > 0 && (
            <Select value={projectId} onChange={(e) => setProjectId(e.target.value)} aria-label={t("tasks.project")} className="h-9 w-auto min-w-36 flex-1 sm:flex-none">
              <option value="">{t("tasks.noProject")}</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          )}
        </div>
      )}
      <div className="flex items-center justify-between gap-3 pt-1">
        <p className="hidden text-xs text-fg-subtle sm:block">{kind === "task" ? t("capture.hintTask") : t("capture.hintNote")}</p>
        <Button type="submit" variant="primary" disabled={!text.trim()} className="ml-auto">
          {t("common.save")}
          <CornerDownLeft />
        </Button>
      </div>
    </form>
  );
}

export function QuickCapture() {
  const t = useT();
  const open = useUI((s) => s.captureOpen);
  const closeCapture = useUI((s) => s.closeCapture);
  return (
    <Dialog open={open} onOpenChange={(o) => !o && closeCapture()} title={t("capture.title")} description={t("capture.description")}>
      {open && <CaptureForm />}
    </Dialog>
  );
}
