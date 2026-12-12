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
import { openWorkspaceNote } from "@/features/notes/navigation";
import { parseCapture, resolveCapture } from "@/lib/capture";
import { addDays } from "@/lib/dates";
import { captureNote } from "@/lib/capture-link";
import { useToday } from "@/lib/hooks";
import { useT } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import type { Priority, Recurrence } from "@/lib/types";
import { useUI } from "@/lib/ui";

const RECURRENCES: Recurrence[] = ["none", "daily", "weekdays", "weekly", "monthly"];

/** Quick capture's editor; `/capture` renders it inline with shared text and asks to hear about each save. */
export function CaptureForm({ initialText = "", url, onSaved }: { initialText?: string; url?: string; onSaved?: (saved: { kind: "inbox" | "task" | "note"; id: string }) => void }) {
  const t = useT();
  const router = useRouter();
  const today = useToday();
  const kind = useUI((s) => s.captureKind);
  const { setCaptureKind, closeCapture, openTask } = useUI.getState();
  const projects = useStore((s) => s.projects);
  const [text, setText] = useState(initialText);
  const [linkUrl, setLinkUrl] = useState(url);
  const [due, setDue] = useState(() => useUI.getState().captureDue ?? today);
  const [priority, setPriority] = useState<Priority>(0);
  // Opened from a project view, a new task belongs to that project unless the user picks another.
  const [projectId, setProjectId] = useState(() => {
    const active = useUI.getState().activeProjectId;
    return active && useStore.getState().projects.some((p) => p.id === active) ? active : "";
  });
  const [recurrence, setRecurrence] = useState<Recurrence>("none");
  const [time, setTime] = useState("");
  // What the text says (`Pay rent every month 1.12. !!`) fills every field the user has not set by hand.
  const [touched, setTouched] = useState<{ due?: boolean; time?: boolean; priority?: boolean; projectId?: boolean; recurrence?: boolean }>({});
  const touch = (field: keyof typeof touched) => setTouched((prev) => ({ ...prev, [field]: true }));
  const parsed = parseCapture(text.replace(/\s*\n\s*/g, " "), today, due || today);
  const resolved = resolveCapture(parsed, projects);
  const effectiveRecurrence = touched.recurrence || parsed.recurrence === "none" ? recurrence : parsed.recurrence;
  const effective = {
    // A repeating task needs a start day, so a cleared date shows (and saves) today.
    due: (touched.due ? due : (parsed.due ?? due)) || (effectiveRecurrence !== "none" ? today : ""),
    time: touched.time ? time : (parsed.time ?? time),
    priority: touched.priority || parsed.priority === 0 ? priority : parsed.priority,
    projectId: touched.projectId || !resolved.projectId ? projectId : resolved.projectId,
    recurrence: effectiveRecurrence,
  };

  const pickDue = (value: string) => {
    touch("due");
    setDue(value);
  };

  const save = () => {
    const value = text.trim();
    if (!value) return;
    const { addTask, addNote, addInboxItem } = useStore.getState();
    if (kind === "inbox") {
      const item = addInboxItem({ text: value, url: linkUrl, source: "capture" });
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
        ...(linkUrl ? { note: linkUrl } : {}),
      });
      onSaved?.({ kind: "task", id: task.id });
      toast(t("capture.taskSaved"), { description: task.title, action: { label: t("common.open"), onClick: () => openTask(task.id) } });
    } else {
      const note = addNote(captureNote(value, linkUrl));
      toast(t("capture.noteSaved"), {
        description: note.title,
        action: {
          label: t("common.open"),
          onClick: () => openWorkspaceNote(router, note.id),
        },
      });
      onSaved?.({ kind: "note", id: note.id });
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
          { value: "inbox", label: t("capture.inbox"), icon: <Tray /> },
          { value: "task", label: t("capture.task"), icon: <CheckSquareOffset /> },
          { value: "note", label: t("capture.note"), icon: <Notebook /> },
        ]}
        className="self-start"
      />
      {linkUrl && (
        <div data-testid="capture-url" className="flex items-center gap-2 rounded-xl border border-hairline bg-fill/45 px-3 py-2 text-xs text-fg-muted">
          <LinkSimple aria-hidden className="size-3.5 shrink-0" />
          <span className="min-w-0 flex-1 truncate">{linkUrl}</span>
          <button type="button" aria-label={t("capture.removeLink")} title={t("capture.removeLink")} onClick={() => setLinkUrl(undefined)} className="grid size-6 shrink-0 place-items-center rounded-full text-fg-subtle transition-colors hover:bg-fill hover:text-fg">
            <X aria-hidden className="size-3" />
          </button>
        </div>
      )}
      <Textarea
        autoFocus
        rows={kind === "task" ? 2 : kind === "inbox" ? 3 : 5}
        value={text}
        onChange={(e) => setText(e.target.value)}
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
                touch("time");
                setTime(v);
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
              touch("priority");
              setPriority(Number(p) as Priority);
            }}
            options={([0, 1, 2, 3] as const).map((p) => ({ value: `${p}` as const, label: t(`priority.${p}`) }))}
          />
          {projects.length > 0 && (
            <Select
              value={effective.projectId}
              onChange={(e) => {
                touch("projectId");
                setProjectId(e.target.value);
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
              touch("recurrence");
              setRecurrence(e.target.value as Recurrence);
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
        <Button type="submit" variant="primary" disabled={!text.trim()} className="ml-auto">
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
  return (
    <Dialog open={open} onOpenChange={(o) => !o && closeCapture()} title={t("capture.title")} description={t("capture.description")}>
      {open && <CaptureForm />}
      <ShellLink href="/capture" onClick={closeCapture} className="mt-3 inline-flex items-center gap-1.5 text-[13px] font-medium text-accent-text hover:underline [&_svg]:size-4">
        <Lightning />{t("capture.anywhere")}
      </ShellLink>
    </Dialog>
  );
}
