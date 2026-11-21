import type { AssistantReply } from "./assistant";
import type { Locale, Note } from "./types";

type ContextNote = Pick<Note, "title" | "body" | "tags">;
export const NOTE_CONTEXT_LIMIT = 5;
const normalize = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const STOP_WORDS = new Set("a an the is are was were be to of in on for and or with what which how do does about please me my i it this that from can you je jsou byl byla byt na do od pro nebo se si co jak kde kdy kdo o ve v s z ze mi muj moje prosim poznamky notes note selected vybrane".split(" "));
const keywords = (value: string) => new Set((normalize(value).match(/[\p{L}\p{N}]+/gu) ?? []).filter((word) => word.length > 1 && !STOP_WORDS.has(word)));

function contentLines(body: string): string[] {
  let fence: { character: string; length: number; indent: number } | undefined;
  let listIndent: number | undefined;
  const lines: string[] = [];
  for (const line of body.split(/\r?\n/)) {
    const indent = line.match(/^\s*/)![0].replace(/\t/g, "    ").length;
    const marker = line.match(/^\s*(`{3,}|~{3,})(.*)$/);
    if (fence) {
      if (marker && indent >= fence.indent && indent <= fence.indent + 3
        && marker[1][0] === fence.character && marker[1].length >= fence.length && !marker[2].trim()) fence = undefined;
      continue;
    }
    if (marker && (indent <= 3 || (listIndent !== undefined && indent > listIndent))) {
      if (listIndent !== undefined && indent <= listIndent) listIndent = undefined;
      fence = { character: marker[1][0], length: marker[1].length, indent: indent <= 3 ? 0 : indent };
      continue;
    }
    const listItem = /^\s*(?:[-*+]|\d+[.)])\s+/.test(line);
    if (listItem && (indent < 4 || (listIndent !== undefined && indent > listIndent))) {
      listIndent = Math.min(listIndent ?? indent, indent);
      lines.push(line);
    } else {
      if (line.trim() && listIndent !== undefined && indent <= listIndent) listIndent = undefined;
      if (indent < 4) lines.push(line);
    }
  }
  return lines;
}

export function inspectNote(note: ContextNote) {
  const lines = contentLines(note.body);
  const heading = lines.find((line) => /^ {0,3}#{1,6}\s+/.test(line))?.replace(/^\s*#{1,6}\s+/, "").replace(/\s+#+\s*$/, "").trim();
  const prose = lines.filter((line) => !/^\s*(#{1,6}\s|[-*+]\s\[[ xX]\])/.test(line)).join("\n");
  return {
    title: note.title,
    heading,
    excerpt: prose.split(/(?<=[.!?])\s+|\n+/u).map((line) => line.trim()).filter(Boolean).slice(0, 2).join(" "),
    tags: [...note.tags],
    wordCount: (lines.join(" ").match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu) ?? []).length,
    checklist: lines.flatMap((line) => {
      const match = line.match(/^\s*[-*+]\s+\[ \]\s+(.+?)\s*$/);
      return match ? [match[1]] : [];
    }),
  };
}

export function summarizeNotes(notes: ContextNote[], locale: Locale): string {
  return notes.slice(0, NOTE_CONTEXT_LIMIT).map((note) => {
    const info = inspectNote(note);
    return [
      `## ${info.title}`,
      info.heading,
      info.excerpt,
      `${locale === "cs" ? "Štítky" : "Tags"}: ${info.tags.join(", ") || "—"}`,
      `${locale === "cs" ? "Počet slov" : "Word count"}: ${info.wordCount}`,
      `${locale === "cs" ? "Otevřené úkoly" : "Open checklist items"}:`,
      info.checklist.length ? info.checklist.map((item) => `- [ ] ${item}`).join("\n") : "—",
    ].filter(Boolean).join("\n\n");
  }).join("\n\n");
}

export function answerFromNotes(notes: ContextNote[], question: string, locale: Locale): string {
  const query = keywords(question);
  const ranked = notes.slice(0, NOTE_CONTEXT_LIMIT).flatMap((note) => contentLines(note.body).flatMap((line) => line.split(/(?<=[.!?])\s+/u)).map((line) => {
    const words = keywords(line);
    return { title: note.title, line: line.trim(), score: [...query].filter((word) => words.has(word)).length };
  })).filter((item) => item.score > 0 && item.line).sort((a, b) => b.score - a.score).slice(0, 3);
  return ranked.length ? ranked.map((item) => `> ${item.line}\n\n— **${item.title}**`).join("\n\n")
    : locale === "cs" ? "Ve vybraných poznámkách jsem nic nenašel." : "Nothing found in the selected notes.";
}

export function noteContextReply(notes: ContextNote[], question: string, locale: Locale): AssistantReply {
  const selected = notes.slice(0, NOTE_CONTEXT_LIMIT);
  if (!selected.length) return { content: answerFromNotes([], question, locale) };
  const prompt = normalize(question.trim());
  if (prompt === "summarize" || prompt === "shrnout") {
    const body = summarizeNotes(selected, locale);
    return { content: body, actions: [{ type: "add_note", title: `${locale === "cs" ? "Shrnutí" : "Summary"}: ${selected.map((note) => note.title).join(", ")}`, body }] };
  }
  if (prompt === "extract tasks" || prompt === "vytahnout ukoly") {
    const actions = selected.flatMap((note) => inspectNote(note).checklist.map((title) => ({ type: "add_task" as const, title }))).slice(0, 8);
    return { content: actions.length ? (locale === "cs" ? "Navržené úkoly z vybraných poznámek (nejvýše 8). Přidej je až po kontrole." : "Proposed tasks from the selected notes (up to 8). Review before adding.") : (locale === "cs" ? "Ve vybraných poznámkách nejsou otevřené úkoly." : "No open checklist items in the selected notes."), actions };
  }
  return { content: answerFromNotes(selected, question, locale) };
}
