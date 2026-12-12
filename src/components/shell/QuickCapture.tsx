"use client";

import { ArrowElbowDownLeft, CheckSquareOffset, Lightning, LinkSimple, Notebook, Tray, X } from "@/components/icons";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Dialog } from "@/components/ui/overlays";
import { ShellLink } from "@/components/shell/ShellLink";
import { Button, Field, Segmented, Select, Textarea } from "@/components/ui/primitives";
import { TimeInput } from "@/components/ui/date-fields";
import { CalendarPicker } from "@/components/ui/calendar-picker";
import { parseCapture, resolveCapture } from "@/lib/capture";
import { addDays } from "@/lib/dates";
import { captureNote } from "@/lib/capture-link";
import { useToday } from "@/lib/hooks";
import { useT } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import type { Priority, Recurrence } from "@/lib/types";
import { useUI, type CaptureDraft } from "@/lib/ui";

const RECURRENCES: Recurrence[] = ["none", "daily", "weekdays", "weekly", "monthly"];

/** Quick capture's editor; `/capture` renders it inline with shared text and asks to hear about each save. */
export function CaptureForm({ initialText = "", url, onSaved, draft, onDraftChange }: { initialText?: string; url?: string; onSaved?: (saved: { kind: "inbox" | "task" | "note"; id: string }) => void; draft?: CaptureDraft; onDraftChange?: (draft: CaptureDraft | undefined) => void }) {
  const t = useT();
  const router = useRouter();
  const today = useToday();
  const kind = useUI((s) => s.captureKind);
  const { setCaptureKind, closeCapture, openTask, openNote } = useUI.getState();
  const projects = useStore((s) => s.projects);
  const [localDraft, setLocalDraft] = useState<CaptureDraft>(() => {
    const active = useUI.getState().activeProjectId;
    return {
      text: initialText,
      url,
      due: useUI.getState().captureDue ?? today,
      priority: 0,
      projectId: active && useStore.getState().projects.some((p) => p.id === active) ? active : "",
      recurrence: "none",
      time: "",
      touched: {},
    };
  });
  const values = draft ?? localDraft;
  const updateDraft = (patch: Partial<CaptureDraft>) => {
    const next = { ...values, ...patch };
    setLocalDraft(next);
    onDraftChange?.(next);
  };
  // What the text says (`Pay rent every month 1.12. !!`) fills every field the user has not set by hand.
  const parsed = parseCapture(values.text.replace(/\s*\n\s*/g, " "), today, values.due || today);
  const resolved = resolveCapture(parsed, projects);
  const effectiveRecurrence = values.touched.recurrence || parsed.recurrence === "none" ? values.recurrence : parsed.recurrence;
  const effective = {
    // A repeating task needs a start day, so a cleared date shows (and saves) today.
    due: (values.touched.due ? values.due : (parsed.due ?? values.due)) || (effectiveRecurrence !== "none" ? today : ""),
    time: values.touched.time ? values.time : (parsed.time ?? values.time),
    priority: values.touched.priority || parsed.priority === 0 ? values.priority : parsed.priority,
    projectId: values.touched.projectId || !resolved.projectId ? values.projectId : resolved.projectId,
    recurrence: effectiveRecurrence,
  };

  const pickDue = (value: string) => {
    updateDraft({ due: value || undefined, touched: { ...values.touched, due: true } });
  };

  const save = () => {
    const value = values.text.trim();
    if (!value) return;
    const { addTask, addNote, addInboxItem } = useStore.getState();
    if (kind === "inbox") {
      const item = addInboxItem({ text: value, url: values.url, source: "capture" });
      if (!item) {
        toast.error(t("inbox.captureError"));
        return;
      }
      toast(t("capture.inboxSaved"), {
        description: item.text,
        action: { label: t("common.open"), onClick: () => router.push("/inbox") },
      });
      onSaved?.({ kind: "inbox", id: item.id });
    } else if (kind === "task") {
      const task = addTask({
        title: resolved.title || value.replace(/\s*\n\s*/g, " "),
        priority: effective.priority,
        projectId: effective.projectId || undefined,
        due: effective.due || undefined,
        time: (effective.due && effective.time) || undefined,
        recurrence: effective.recurrence,
        ...(values.url ? { note: values.url } : {}),
      });
      onSaved?.({ kind: "task", id: task.id });
      toast(t("capture.taskSaved"), { description: task.title, action: { label: t("common.open"), onClick: () => openTask(task.id) } });
    } else {
      const note = addNote(captureNote(value, values.url));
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
      onSaved?.({ kind: "note", id: note.id });
    }
    onDraftChange?.(undefined);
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
          { value: "inbox", label: t("capture.inbox"), icon: <Tray /> },
          { value: "task", label: t("capture.task"), icon: <CheckSquareOffset /> },
          { value: "note", label: t("capture.note"), icon: <Notebook /> },
        ]}
        className="self-start"
      />
      {values.url && (
        <div data-testid="capture-url" className="flex items-center gap-2 rounded-xl border border-hairline bg-fill/45 px-3 py-2 text-xs text-fg-muted">
          <LinkSimple aria-hidden className="size-3.5 shrink-0" />
          <span className="min-w-0 flex-1 truncate">{values.url}</span>
          <button type="button" aria-label={t("capture.removeLink")} title={t("capture.removeLink")} onClick={() => updateDraft({ url: undefined })} className="grid size-6 shrink-0 place-items-center rounded-full text-fg-subtle transition-colors hover:bg-fill hover:text-fg">
            <X aria-hidden className="size-3" />
          </button>
        </div>
      )}
      <Textarea
        autoFocus
        rows={kind === "task" ? 2 : kind === "inbox" ? 3 : 5}
        value={values.text}
        onChange={(e) => updateDraft({ text: e.target.value })}
        onKeyDown={(e) => {
          if (!e.nativeEvent.isComposing && e.key === "Enter" && (kind === "task" ? !e.shiftKey : e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            save();
          }
        }}
        placeholder={kind === "task" ? t("capture.taskPlaceholder") : kind === "inbox" ? t("capture.inboxPlaceholder") : t("capture.notePlaceholder")}
        aria-label={kind === "task" ? t("capture.taskPlaceholder") : kind === "inbox" ? t("capture.inboxPlaceholder") : t("capture.notePlaceholder")}
        className="text-base"
      />
      {kind === "task" && (
        <div className="flex flex-wrap items-end gap-2">
          <Field label={t("tasks.due")}>
            <CalendarPicker value={effective.due} aria-label={t("tasks.due")} onChange={pickDue} className="h-9 w-auto min-w-0 max-w-full" />
          </Field>
          <Field label={t("tasks.time")}>
            <TimeInput
              value={effective.due ? effective.time : ""}
              disabled={!effective.due}
              aria-label={t("tasks.time")}
              onChange={(v) => {
                updateDraft({ time: v, touched: { ...values.touched, time: true } });
              }}
              className="h-9 w-auto"
            />
          </Field>
          <div className="flex flex-wrap gap-1">
            <Button size="sm" onClick={() => pickDue(today)}>{t("due.today")}</Button>
            <Button size="sm" onClick={() => pickDue(addDays(today, 1))}>{t("due.tomorrow")}</Button>
            <Button size="sm" onClick={() => pickDue("")}>{t("due.none")}</Button>
          </div>
          <Segmented<`${Priority}`>
            label={t("tasks.priority")}
            value={`${effective.priority}`}
            onChange={(p) => {
              updateDraft({ priority: Number(p) as Priority, touched: { ...values.touched, priority: true } });
            }}
            options={([0, 1, 2, 3] as const).map((p) => ({ value: `${p}` as const, label: t(`priority.${p}`) }))}
          />
          {projects.length > 0 && (
            <Select
              value={effective.projectId}
              onChange={(e) => {
                updateDraft({ projectId: e.target.value, touched: { ...values.touched, projectId: true } });
              }}
              aria-label={t("tasks.project")}
              className="h-9 w-auto min-w-36 flex-1 basis-[11rem] sm:basis-auto sm:flex-none"
            >
              <option value="">{t("tasks.noProject")}</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          )}
          <Select
            value={effective.recurrence}
            onChange={(e) => {
              updateDraft({ recurrence: e.target.value as Recurrence, touched: { ...values.touched, recurrence: true } });
            }}
            aria-label={t("tasks.recurrence")}
            className="h-9 w-auto min-w-36 flex-1 basis-[11rem] sm:basis-auto sm:flex-none"
          >
            {RECURRENCES.map((r) => (
              <option key={r} value={r}>
                {t(`recurrence.${r}`)}
              </option>
            ))}
          </Select>
        </div>
      )}
      <div className="flex items-center justify-between gap-3 pt-1">
        <p className="hidden text-xs text-fg-subtle sm:block">{kind === "task" ? t("capture.hintTask") : t("capture.hintNote")}</p>
        <Button type="submit" variant="primary" disabled={!values.text.trim()} className="ml-auto">
          {t("common.save")}
          <ArrowElbowDownLeft weight="bold" />
        </Button>
      </div>
    </form>
  );
}

export function QuickCapture() {
  const t = useT();
  const open = useUI((s) => s.captureOpen);
  const closeCapture = useUI((s) => s.closeCapture);
  const draft = useUI((s) => s.captureDraft);
  const setCaptureDraft = useUI((s) => s.setCaptureDraft);
  return (
    <Dialog open={open} onOpenChange={(o) => !o && closeCapture()} title={t("capture.title")} description={t("capture.description")}>
      {open && <CaptureForm draft={draft} onDraftChange={setCaptureDraft} />}
      <ShellLink href="/capture" onClick={closeCapture} className="mt-3 inline-flex items-center gap-1.5 text-[13px] font-medium text-accent-text hover:underline [&_svg]:size-4">
        <Lightning />{t("capture.anywhere")}
      </ShellLink>
    </Dialog>
  );
}
