import type { ScopeSection } from "./assistant-scope";
import { TAX_EXPLAIN_TEXT_LIMIT, type TaxExplainPayload } from "./taxes/explain";
import type { ChatAction, ChatMessage, Locale, Note } from "./types";
import { REPORT_BODY_LIMIT, REPORT_TASK_LIMIT, REPORT_TITLE_LIMIT, type ReportDraft, type ReportTask } from "./client-reports";

export const CLOUD_MESSAGE_LIMIT = 1500;
export const CLOUD_HISTORY_LIMIT = 8;
export const CLOUD_NOTE_LIMIT = 5;
export const CLOUD_NOTE_TITLE_LIMIT = 200;
export const CLOUD_NOTE_BODY_LIMIT = 6000;
export const CLOUD_DRAFT_TITLE_LIMIT = 200;
export const CLOUD_DRAFT_BODY_LIMIT = 4000;

export type WeeklyReviewDraft = { title: string; body: string };
type CloudNotes = Pick<Note, "title" | "body">[];

export async function isAssistantConfigured(signal: AbortSignal) {
  try {
    const res = await fetch("/api/assistant", { cache: "no-store", signal });
    return res.ok && (await res.json()).configured === true;
  } catch {
    return false;
  }
}

function selectedNotesPayload(notes: CloudNotes) {
  return notes.length ? { notes: notes.slice(0, CLOUD_NOTE_LIMIT).map(({ title, body }) => ({
    title: title.slice(0, CLOUD_NOTE_TITLE_LIMIT), body: body.slice(0, CLOUD_NOTE_BODY_LIMIT),
  })) } : {};
}

async function postAssistant(body: unknown, access: string, signal: AbortSignal) {
  const res = await fetch("/api/assistant", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${access}` },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok) throw new Error(res.status === 401 ? "access" : res.status === 429 ? "limit" : "failed");
  return res.json();
}

/** `context` must already be limited to modules opted in to cloud; see `cloudModules`. */
export async function askModel(chat: ChatMessage[], locale: Locale, access: string, signal: AbortSignal, notes: CloudNotes = [], context: ScopeSection[] = []) {
  const result = await postAssistant({
    locale,
    ...selectedNotesPayload(notes),
    ...(context.length ? { context } : {}),
    messages: chat.filter((message) => message.source === "model").slice(-CLOUD_HISTORY_LIMIT).map(({ role, content }) => ({
      role, content: content.slice(0, CLOUD_MESSAGE_LIMIT),
    })),
  }, access, signal) as { reply?: string; actions?: ChatAction[] };
  if (!result.reply) throw new Error("failed");
  return { content: result.reply, actions: result.actions };
}

export async function askWeeklyReview(input: string, locale: Locale, access: string, signal: AbortSignal, notes: CloudNotes) {
  const { review } = await postAssistant({
    mode: "weekly_review",
    locale,
    ...selectedNotesPayload(notes),
    messages: [{ role: "user", content: input.slice(0, CLOUD_MESSAGE_LIMIT) }],
  }, access, signal) as { review?: WeeklyReviewDraft };
  if (!review?.title || !review.body) throw new Error("failed");
  return review;
}

export interface VoiceDraftPayload {
  kind: string;
  context: Record<string, string>;
  voice?: { address?: string; length?: string; locale?: string; greeting?: string; signOff?: string; banned?: string[]; samples?: string[] };
}

export async function askVoiceDraft(input: VoiceDraftPayload, locale: Locale, access: string, signal: AbortSignal) {
  const { draft } = await postAssistant({
    mode: "draft",
    locale,
    kind: input.kind,
    context: Object.fromEntries(Object.entries(input.context).slice(0, 20).map(([k, v]) => [k, v.slice(0, 4000)])),
    ...(input.voice ? { voice: { ...input.voice, banned: input.voice.banned?.slice(0, 50).map((b) => b.slice(0, 120)), samples: input.voice.samples?.slice(0, 5).map((s) => s.slice(0, 2000)) } } : {}),
  }, access, signal) as { draft?: { text?: string } };
  if (typeof draft?.text !== "string" || !draft.text.trim() || draft.text.length > 8000) throw new Error("failed");
  return draft.text;
}

/** `payload` comes from `taxExplainPayload`: the year's figures only, never identity or invoices. */
export async function askTaxExplain(payload: TaxExplainPayload, access: string, signal: AbortSignal) {
  const { explanation } = await postAssistant({ mode: "tax_explain", ...payload }, access, signal) as { explanation?: string };
  if (typeof explanation !== "string" || !explanation.trim() || explanation.length > TAX_EXPLAIN_TEXT_LIMIT) throw new Error("failed");
  return explanation;
}

export async function askClientReport(project: string, weekOf: string, tasks: ReportTask[], notes: CloudNotes, locale: Locale, access: string, signal: AbortSignal) {
  const { report } = await postAssistant({
    mode: "client_report",
    locale,
    project: project.slice(0, REPORT_TITLE_LIMIT),
    weekOf,
    tasks: tasks.slice(0, REPORT_TASK_LIMIT).map(({ title, status, due }) => ({
      title: title.slice(0, REPORT_TITLE_LIMIT), status, ...(due ? { due } : {}),
    })),
    ...selectedNotesPayload(notes),
  }, access, signal) as { report?: ReportDraft };
  if (typeof report?.title !== "string" || typeof report.body !== "string" || !report.title.trim() || !report.body.trim()
    || report.title.length > REPORT_TITLE_LIMIT || report.body.length > REPORT_BODY_LIMIT) throw new Error("failed");
  return report;
}
