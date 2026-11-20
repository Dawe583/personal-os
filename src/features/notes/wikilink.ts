import { fold } from "@/lib/domain";
import type { Note } from "@/lib/types";
import { normalizeTitle } from "@/lib/wiki";
import type { Selection } from "./format";

/** `[[` autocomplete for the note editor. Pure, so the popover's behaviour can be tested without a browser. */

export interface WikiQuery {
  /** Index of the opening `[[`. */
  from: number;
  /** What has been typed after it, up to the caret. */
  query: string;
}

/** The unfinished `[[link` the caret is in, or `null`. Links are not offered inside code, where they are not rendered. */
export function wikiQueryAt(text: string, caret: number): WikiQuery | null {
  // `lastIndexOf` treats a negative start as 0, so a caret between the two brackets needs its own check.
  const from = caret < 2 ? -1 : text.lastIndexOf("[[", caret - 2);
  if (from === -1) return null;
  const query = text.slice(from + 2, caret);
  if (/[[\]\n]/.test(query)) return null;
  const before = text.slice(0, from);
  const fences = before.match(/^ {0,3}(```|~~~)/gm)?.length ?? 0;
  if (fences % 2 === 1) return null;
  const line = before.slice(before.lastIndexOf("\n") + 1);
  if ((line.match(/`/g)?.length ?? 0) % 2 === 1) return null;
  return { from, query };
}

/**
 * After Escape the popover stays closed while the same link is typed further. It returns once the query is
 * shortened or replaced, the caret moves back, or another `[[` is started. `dismissed` is the last query seen while closed.
 */
export function staysDismissed(dismissed: WikiQuery | null, found: WikiQuery | null): boolean {
  return !!dismissed && !!found && dismissed.from === found.from && found.query.startsWith(dismissed.query);
}

/** Notes to offer for `query`: titles that start with it first, then word starts, then any match; newest first. */
export function suggestLinks(notes: Note[], query: string, currentId?: string, limit = 6): Note[] {
  const q = fold(query.trim());
  const seen = new Set<string>();
  const scored: { note: Note; score: number }[] = [];
  for (const note of notes) {
    const key = normalizeTitle(note.title);
    // A title with `]` or a line break cannot be written as a link.
    if (!key || note.id === currentId || /[\]\n]/.test(note.title) || seen.has(key)) continue;
    const title = fold(note.title.trim());
    const score = !q ? 0 : title.startsWith(q) ? 0 : title.split(/\s+/).some((word) => word.startsWith(q)) ? 1 : title.includes(q) ? 2 : -1;
    if (score === -1) continue;
    seen.add(key);
    scored.push({ note, score });
  }
  return scored
    .sort((a, b) => a.score - b.score || b.note.updatedAt.localeCompare(a.note.updatedAt))
    .slice(0, limit)
    .map((s) => s.note);
}

/** Replaces the unfinished link with `[[title]]` and puts the caret after it. A `]]` already typed after the caret is reused. */
export function insertWikiLink(text: string, query: WikiQuery, caret: number, title: string): Selection {
  const link = `[[${title.trim()}]]`;
  const rest = text.slice(caret);
  const next = text.slice(0, query.from) + link + (rest.startsWith("]]") ? rest.slice(2) : rest);
  const at = query.from + link.length;
  return { text: next, start: at, end: at };
}
