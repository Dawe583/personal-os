import type { Note } from "@/lib/types";

/** Markdown export of a single note: YAML frontmatter, then the body as written. */

type Exported = Pick<Note, "title" | "tags" | "updatedAt" | "body"> & Partial<Pick<Note, "url">>;

/** A JSON string is a valid YAML double-quoted scalar, so titles with colons, quotes or `#` stay intact. */
const yaml = (value: string) => JSON.stringify(value);

export function noteToMarkdown(note: Exported): string {
  const front = [
    "---",
    `title: ${yaml(note.title.trim())}`,
    ...(note.tags.length ? ["tags:", ...note.tags.map((tag) => `  - ${yaml(tag)}`)] : ["tags: []"]),
    ...(note.url ? [`url: ${yaml(note.url)}`] : []),
    `updatedAt: ${yaml(note.updatedAt)}`,
    "---",
  ].join("\n");
  const body = note.body.replace(/\r\n?/g, "\n").trim();
  return body ? `${front}\n\n${body}\n` : `${front}\n`;
}

/** `Denní poznámka 2026-11-20` becomes `denni-poznamka-2026-11-20.md`: safe on every file system. */
export function noteFileName(note: Pick<Note, "title">, fallback = "note"): string {
  const slug = (text: string) =>
    text
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80)
      .replace(/-+$/, "");
  return `${slug(note.title) || slug(fallback) || "note"}.md`;
}
