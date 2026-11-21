import { describe, expect, it } from "vitest";
import { strFromU8, unzipSync } from "fflate";
import { noteFileName, notesArchive, noteToMarkdown } from "./export";

const base = { title: "Weekly review", tags: ["review", "planning"], updatedAt: "2026-11-20T08:15:00.000Z", body: "## Wins\n- Shipped [[Personal OS]]\n" };

describe("Markdown export", () => {
  it("archives separate notes, preserves wiki links and indexes colliding filenames", () => {
    const files = unzipSync(notesArchive([
      { ...base, id: "1", title: "Index", createdAt: base.updatedAt },
      { ...base, id: "2", title: "Índex", createdAt: base.updatedAt },
    ], "en", "Untitled"));
    expect(Object.keys(files)).toEqual(["index.md", "index-2.md", "index-3.md"]);
    expect(strFromU8(files["index.md"])).toContain("- [Index](index-2.md)\n- [Índex](index-3.md)");
    expect(strFromU8(files["index-2.md"])).toContain("[[Personal OS]]");
  });
  it("writes YAML frontmatter with title, tags and updatedAt, then the body", () => {
    expect(noteToMarkdown(base)).toBe(
      ["---", 'title: "Weekly review"', "tags:", '  - "review"', '  - "planning"', 'updatedAt: "2026-11-20T08:15:00.000Z"', "---", "", "## Wins", "- Shipped [[Personal OS]]", ""].join("\n"),
    );
  });

  it("keeps awkward titles and tags valid YAML", () => {
    const text = noteToMarkdown({ ...base, title: ' Plan: "Q1" #1 \\ done ', tags: ["true", "2026", "a: b"] });
    expect(text).toContain('title: "Plan: \\"Q1\\" #1 \\\\ done"\n');
    expect(text).toContain('  - "true"\n  - "2026"\n  - "a: b"\n');
    // Each scalar is JSON, which YAML reads as a double-quoted string.
    const title = text.split("\n")[1].slice("title: ".length);
    expect(JSON.parse(title)).toBe('Plan: "Q1" #1 \\ done');
  });

  it("handles notes without tags or text, and keeps a bookmark's address", () => {
    expect(noteToMarkdown({ ...base, title: "", tags: [], body: "  \n" })).toBe(['---', 'title: ""', "tags: []", 'updatedAt: "2026-11-20T08:15:00.000Z"', "---", ""].join("\n"));
    expect(noteToMarkdown({ ...base, url: "https://example.com/a?b=1#c" })).toContain('\nurl: "https://example.com/a?b=1#c"\nupdatedAt:');
    expect(noteToMarkdown(base)).not.toContain("url:");
  });

  it("normalizes line endings and leaves the body's own --- alone", () => {
    const text = noteToMarkdown({ ...base, body: "one\r\ntwo\r\n\r\n---\r\nthree" });
    expect(text.endsWith("---\n\none\ntwo\n\n---\nthree\n")).toBe(true);
    expect(text.match(/^---$/gm)).toHaveLength(3);
  });

  it("names the file after the title", () => {
    expect(noteFileName({ title: "Weekly review" })).toBe("weekly-review.md");
    expect(noteFileName({ title: "Denní poznámka 2026-11-20" })).toBe("denni-poznamka-2026-11-20.md");
    expect(noteFileName({ title: '  a/b\\c: "d"?  ' })).toBe("a-b-c-d.md");
    expect(noteFileName({ title: "" }, "Bez názvu")).toBe("bez-nazvu.md");
    expect(noteFileName({ title: "…" })).toBe("note.md");
    expect(noteFileName({ title: "x".repeat(200) })).toBe(`${"x".repeat(80)}.md`);
  });
});
