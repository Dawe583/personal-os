import type { Nodes } from "mdast";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";
import type { AssistantReply } from "./assistant";
import type { Locale, Note } from "./types";

type ContextNote = Pick<Note, "title" | "body" | "tags">;
export const NOTE_CONTEXT_LIMIT = 5;
const normalize = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const STOP_WORDS = new Set("a an the is are was were be to of in on for and or with what which how do does about please me my i it this that from can you je jsou byl byla byt na do od pro nebo se si co jak kde kdy kdo o ve v s z ze mi muj moje prosim poznamky notes note selected vybrane".split(" "));
const keywords = (value: string) => new Set((normalize(value).match(/[\p{L}\p{N}]+/gu) ?? []).filter((word) => word.length > 1 && !STOP_WORDS.has(word)));

const parser = unified().use(remarkParse).use(remarkGfm).freeze();

function nodeText(node: Nodes): string {
  if (node.type === "code" || node.type === "inlineCode" || node.type === "break") return " ";
  if (node.type === "text") return node.value;
  return "children" in node ? node.children.map(nodeText).join("") : "";
}

function parseContent(body: string) {
  let heading: string | undefined;
  const paragraphs: string[] = [];
  const blocks: string[] = [];
  const checklist: string[] = [];
  const visit = (node: Nodes, inChecklist = false) => {
    if (node.type === "code" || node.type === "inlineCode") return;
    if (node.type === "tableRow") {
      const cells = node.children.map((cell) => nodeText(cell).replace(/\s+/g, " ").trim());
      if (cells.some(Boolean)) blocks.push(cells.join(" | "));
      return;
    }
    if (node.type === "heading" || node.type === "paragraph") {
      const text = nodeText(node).replace(/\s+/g, " ").trim();
      if (text) {
        blocks.push(text);
        if (node.type === "heading") heading ??= text;
        if (node.type === "paragraph" && !inChecklist) paragraphs.push(text);
      }
    }
    if (node.type === "listItem" && node.checked === false) {
      const paragraph = node.children.find((child) => child.type === "paragraph");
      const text = paragraph ? nodeText(paragraph).replace(/\s+/g, " ").trim() : "";
      if (text) checklist.push(text);
    }
    if ("children" in node) {
      const checkedItem = node.type === "listItem" && typeof node.checked === "boolean";
      for (const child of node.children) visit(child, inChecklist || checkedItem);
    }
  };
  visit(parser.parse(body));
  return { heading, paragraphs, blocks, checklist };
}

export function inspectNote(note: ContextNote) {
  const { heading, paragraphs, blocks, checklist } = parseContent(note.body);
  return {
    title: note.title,
    heading,
    excerpt: paragraphs.flatMap((paragraph) => paragraph.split(/(?<=[.!?])\s+/u)).slice(0, 2).join(" "),
    tags: [...note.tags],
    wordCount: (blocks.join(" ").match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu) ?? []).length,
    checklist,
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
  const ranked = notes.slice(0, NOTE_CONTEXT_LIMIT).flatMap((note) => parseContent(note.body).blocks.flatMap((line) => line.split(/(?<=[.!?])\s+/u)).map((line) => {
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
