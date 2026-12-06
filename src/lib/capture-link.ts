import { parseCapture, resolveCapture } from "./capture";
import { parseTags, type NewTask } from "./domain";
import type { DayKey, Note, Project } from "./types";

export type CaptureKind = "inbox" | "task" | "note";
export type CaptureTarget = "task" | "note";

/** Longest capture a link may carry; a longer one is cut so a pasted page cannot flood the workspace. */
export const MAX_LINK_TEXT = 4000;

export interface CaptureLink {
  kind: CaptureKind;
  text: string;
  url?: string;
  /** `?text=` from Shortcuts or Siri saves at once; a share or an empty link opens the editor. */
  auto: boolean;
}

const httpUrl = (value: string) => {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : undefined;
  } catch {
    return undefined;
  }
};

/**
 * Reads `/capture?text=…&kind=note` (Shortcuts, Siri) and the share target's `?title=…&text=…&url=…`.
 * Android often puts a shared link in `text`, so a lone URL there becomes the `url`.
 */
export function readCaptureLink(params: URLSearchParams): CaptureLink {
  const shared = params.has("title") || params.has("url") || params.get("via") === "share";
  const title = params.get("title")?.trim() ?? "";
  let text = params.get("text")?.trim() ?? "";
  let url = httpUrl(params.get("url")?.trim() ?? "");
  if (!url && httpUrl(text)) [url, text] = [httpUrl(text), ""];
  const body = [title, text].filter(Boolean).filter((part, i, all) => all.indexOf(part) === i).join("\n").slice(0, MAX_LINK_TEXT);
  const asked = params.get("kind");
  const kind: CaptureKind = asked === "inbox" || asked === "note" || asked === "task" ? asked : url && (shared || !body) ? "note" : shared && body.includes("\n") ? "note" : "task";
  return { kind, text: body || (url ?? ""), url, auto: !shared && !!(body || url) };
}

/** A note from capture text: the first line is the title, `#tags` anywhere are collected. */
export function captureNote(text: string, url?: string): Pick<Note, "title" | "body" | "tags" | "url"> {
  const value = text.trim();
  const [first, ...rest] = value.split("\n");
  const tags = parseTags((value.match(/(^|\s)#[\p{L}\d_-]+/gu) ?? []).join(" "));
  // A first line too long for a title stays whole in the body, so nothing dictated is lost.
  return { title: first.slice(0, 120), body: first.length > 120 ? value : rest.join("\n").trim(), tags, url };
}

/** A task or note from capture text, read the same way Quick capture reads it. */
export function captureEntry(text: string, kind: CaptureTarget, today: DayKey, projects: Pick<Project, "id" | "name">[], url?: string, undatedDue: DayKey | null = today):
  | { kind: "task"; task: NewTask }
  | { kind: "note"; note: Pick<Note, "title" | "body" | "tags" | "url"> } {
  if (kind === "note") return { kind, note: captureNote(text, url) };
  const line = text.trim().replace(/\s*\n\s*/g, " ");
  const parsed = parseCapture(line, today);
  const resolved = resolveCapture(parsed, projects);
  const due = parsed.due ?? (undatedDue === null ? undefined : undatedDue);
  return {
    kind,
    task: {
      title: resolved.title || line,
      priority: parsed.priority,
      projectId: resolved.projectId,
      // Automatic capture lands on today; deliberate inbox filing can leave it undated.
      due,
      time: due ? parsed.time || undefined : undefined,
      recurrence: parsed.recurrence,
      ...(url ? { note: url } : {}),
    },
  };
}

/** The link a Shortcut opens, with `text` left as the spot where the Shortcut inserts what was said. */
export function captureLinkTemplate(origin: string, kind: CaptureTarget = "task") {
  return `${origin}/capture?${kind === "note" ? "kind=note&" : ""}text=`;
}
