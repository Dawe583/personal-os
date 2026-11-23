"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Button, Card, Field, Input, Select, Textarea } from "@/components/ui/primitives";

import { CalendarPicker } from "@/components/ui/calendar-picker";
import { askClientReport, CLOUD_NOTE_LIMIT } from "@/lib/assistant-client";
import { isReportWeek, reportWeek, REPORT_BODY_LIMIT, REPORT_TASK_LIMIT, REPORT_TITLE_LIMIT, type ReportDraft } from "@/lib/client-reports";
import { useLocale, useT } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import type { Project } from "@/lib/types";
import { publishPortalReport, type ReportDestination } from "./report-data";
import { DraftPanel } from "@/features/voice/DraftPanel";

type Candidate = { destination: ReportDestination; weekOf: string; draft: ReportDraft };

export function ReportComposer({ db, destinations }: { db: SupabaseClient; destinations: ReportDestination[] }) {
  const t = useT();
  const projects = useStore((state) => state.projects);
  const [projectId, setProjectId] = useState("");
  const [candidate, setCandidate] = useState<Candidate>();
  const [published, setPublished] = useState<Candidate>();
  const project = projects.find((item) => item.id === projectId && !item.archived);
  if (published) return <Card className="space-y-4">
    <p role="status">{t("reports.published", { name: published.destination.name })}</p>
    <div className="flex flex-wrap items-center gap-3">
      <Link className="text-sm font-medium text-accent-text underline" href={`/portal/${encodeURIComponent(published.destination.slug)}`} prefetch={false}>{t("reports.viewPortal")}</Link>
      <Button onClick={() => { setPublished(undefined); setProjectId(""); }}>{t("reports.another")}</Button>
    </div>
  </Card>;
  if (candidate) return <ReviewReport db={db} candidate={candidate} onCancel={() => setCandidate(undefined)}
    onPublish={() => { setPublished(candidate); setCandidate(undefined); }} />;
  return <div className="space-y-4">
    <Card>
      <Field label={t("reports.project")}>
        <Select value={project?.id ?? ""} onChange={(event) => setProjectId(event.target.value)}>
          <option value="">{t("reports.chooseProject")}</option>
          {projects.filter((item) => !item.archived).map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}
        </Select>
      </Field>
    </Card>
    {project && <ReportSources key={project.id} project={project} destinations={destinations} onDraft={setCandidate} />}
  </div>;
}

function SourceChoices({ label, items, selection, onChange, limit, disabled, empty }: {
  label: string; items: { id: string; title: string }[]; selection: string[]; onChange: (ids: string[]) => void;
  limit: number; disabled: boolean; empty: string;
}) {
  return <fieldset disabled={disabled} className="min-w-0 rounded-xl border border-hairline p-3">
    <legend className="px-1 text-sm font-medium">{label}</legend>
    {items.length ? <div className="max-h-40 space-y-2 overflow-auto">
      {items.map((item) => {
        const checked = selection.includes(item.id);
        return <label key={item.id} className="flex items-start gap-2 text-sm wrap-anywhere">
          <input type="checkbox" className="mt-1 shrink-0 accent-current" checked={checked} disabled={!checked && selection.length >= limit}
            onChange={() => onChange(checked ? selection.filter((id) => id !== item.id) : [...selection, item.id])} />
          {item.title}
        </label>;
      })}
    </div> : <p className="text-sm text-fg-muted">{empty}</p>}
  </fieldset>;
}

function ReportSources({ project, destinations, onDraft }: { project: Project; destinations: ReportDestination[]; onDraft: (value: Candidate) => void }) {
  const t = useT();
  const locale = useLocale();
  const tasks = useStore((state) => state.tasks);
  const notes = useStore((state) => state.notes);
  const projectTasks = tasks.filter((task) => task.projectId === project.id && task.title.trim());
  const [destinationId, setDestinationId] = useState("");
  const [weekOf, setWeekOf] = useState(reportWeek);
  const [taskIds, setTaskIds] = useState<string[]>([]);
  const [noteIds, setNoteIds] = useState<string[]>([]);
  const [access, setAccess] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<"access" | "limit" | "failed">();
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  const destination = destinations.find((item) => item.id === destinationId);
  const selectedTasks = projectTasks.filter((task) => taskIds.includes(task.id));
  const selectedNotes = notes.filter((note) => noteIds.includes(note.id));

  async function generate(event: FormEvent) {
    event.preventDefault();
    if (active.current || !destination || !isReportWeek(weekOf) || !access.trim() || (!selectedTasks.length && !selectedNotes.length)) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setError(undefined);
    try {
      const draft = await askClientReport(project.name, weekOf, selectedTasks, selectedNotes, locale, access.trim(), controller.signal);
      if (!controller.signal.aborted) onDraft({ destination, weekOf, draft });
    } catch (error) {
      if (!controller.signal.aborted) {
        const code = error instanceof Error ? error.message : "";
        setError(code === "access" || code === "limit" ? code : "failed");
      }
    } finally {
      active.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return <Card>
    <form className="space-y-4" onSubmit={(event) => void generate(event)}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("reports.client")}>
          <Select required value={destinationId} disabled={busy} onChange={(event) => setDestinationId(event.target.value)}>
            <option value="">{t("reports.chooseClient")}</option>
            {destinations.map((item) => <option value={item.id} key={item.id}>{item.name} — {item.project_title}</option>)}
          </Select>
        </Field>
        <Field label={t("reports.week")}>
          <CalendarPicker required min="1900-01-01" max="9999-12-31" value={weekOf} disabled={busy} onChange={setWeekOf} />
        </Field>
      </div>
      <p className="text-sm text-fg-muted">{t("reports.shareHint")}</p>
      <SourceChoices label={t("reports.tasks", { limit: REPORT_TASK_LIMIT })} items={projectTasks} selection={taskIds}
        onChange={setTaskIds} limit={REPORT_TASK_LIMIT} disabled={busy} empty={t("reports.noTasks")} />
      <SourceChoices label={t("reports.notes", { limit: CLOUD_NOTE_LIMIT })} items={notes} selection={noteIds}
        onChange={setNoteIds} limit={CLOUD_NOTE_LIMIT} disabled={busy} empty={t("reports.noNotes")} />
      <Field label={t("assistant.cloud.token")}>
        <Input type="password" autoComplete="off" maxLength={128} value={access} disabled={busy} onChange={(event) => setAccess(event.target.value)} />
      </Field>
      {error && <p className="text-sm text-danger" role="alert">{t(`assistant.cloud.${error}`)}</p>}
      <Button type="submit" variant="primary" disabled={busy || !destination || !isReportWeek(weekOf) || !access.trim() || (!selectedTasks.length && !selectedNotes.length)}>
        {t(busy ? "assistant.thinking" : "reports.generate")}
      </Button>
    </form>
  </Card>;
}

function ReviewReport({ db, candidate, onCancel, onPublish }: {
  db: SupabaseClient; candidate: Candidate; onCancel: () => void; onPublish: () => void;
}) {
  const t = useT();
  const [draft, setDraft] = useState(candidate.draft);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<"duplicate" | "publishError">();
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);

  async function publish(event: FormEvent) {
    event.preventDefault();
    if (active.current || !draft.title.trim() || !draft.body.trim()) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setError(undefined);
    try {
      await publishPortalReport(db, candidate.destination.id, candidate.weekOf, draft, controller.signal);
      if (!controller.signal.aborted) onPublish();
    } catch (error) {
      if (!controller.signal.aborted) setError(error instanceof Error && error.message === "duplicate" ? "duplicate" : "publishError");
    } finally {
      active.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return <Card>
    <form className="space-y-4" onSubmit={(event) => void publish(event)}>
      <h2 className="font-semibold">{t("reports.review")}</h2>
      <p className="text-sm text-fg-muted">{t("reports.reviewHint", { name: candidate.destination.name, week: candidate.weekOf })}</p>
      <Field label={t("reports.reportTitle")}>
        <Input value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} maxLength={REPORT_TITLE_LIMIT} required disabled={busy} />
      </Field>
      <Field label={t("reports.body")}>
        <Textarea rows={8} value={draft.body} onChange={(event) => setDraft({ ...draft, body: event.target.value })} maxLength={REPORT_BODY_LIMIT} required disabled={busy} />
      </Field>
      <DraftPanel kind="weekly_report" subject={draft.title} context={{ report: draft.body.slice(0, 4000), project: candidate.destination.project_title, week: candidate.weekOf }} />
      {error && <p className="text-sm text-danger" role="alert">{t(`reports.${error}`)}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" className="h-auto min-h-10 whitespace-normal py-2" variant="primary" disabled={busy || !draft.title.trim() || !draft.body.trim()}>
          {t(busy ? "reports.publishing" : "reports.publish", { name: candidate.destination.name })}
        </Button>
        <Button disabled={busy} onClick={onCancel}>{t("reports.discard")}</Button>
      </div>
    </form>
  </Card>;
}
