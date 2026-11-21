import { strToU8, zipSync } from "fflate";
import type { Locale, Note } from "@/lib/types";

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

export function notesArchive(notes: Note[], locale: Locale, untitled: string): Uint8Array<ArrayBuffer> {
  const heading = locale === "cs" ? "Rejstřík poznámek" : "Notes index";
  const index = [`# ${heading}`, ""];
  const entries: Record<string, Uint8Array> = { "index.md": new Uint8Array() };
  for (const note of [...notes].sort((a, b) => a.title.localeCompare(b.title, locale) || a.id.localeCompare(b.id))) {
    const base = noteFileName(note, untitled).slice(0, -3);
    let file = `${base}.md`;
    for (let suffix = 2; Object.hasOwn(entries, file); suffix++) file = `${base}-${suffix}.md`;
    entries[file] = strToU8(noteToMarkdown(note));
    const title = (note.title.trim() || untitled).replace(/\s+/g, " ").replace(/[\\`*_\[\]<>]/g, "\\$&");
    index.push(`- [${title}](${file})`);
  }
  entries["index.md"] = strToU8(index.join("\n") + "\n");
  return new Uint8Array(zipSync(entries, { level: 0 }));
}

export function downloadNoteFile(name: string, blob: Blob) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 0);
}
