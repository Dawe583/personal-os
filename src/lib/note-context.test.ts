import { describe, expect, it } from "vitest";
import { answerFromNotes, inspectNote, noteContextReply, summarizeNotes } from "./note-context";

const note = { title: "Planning", tags: ["work"], body: "# Launch\nLaunch is in June. Budget is agreed. A third sentence.\n- [ ] Book venue\n- [x] Draft\n```md\n- [ ] Not a task\n```\n~~~\n- [ ] Also code\n~~~\n    - [ ] Indented code" };

describe("selected note context", () => {
  it("summarizes title, heading, two sentences, tags, words and open checklists", () => {
    expect(inspectNote(note)).toMatchObject({ title: "Planning", heading: "Launch", excerpt: "Launch is in June. Budget is agreed.", tags: ["work"], checklist: ["Book venue"] });
    expect(inspectNote({ ...note, body: "Hello world." }).wordCount).toBe(2);
    const summary = summarizeNotes([note], "en");
    for (const text of ["## Planning", "Launch", "Tags: work", "Word count:", "- [ ] Book venue"]) expect(summary).toContain(text);
    expect(summary).not.toContain("Not a task");
    expect(summary).not.toContain("A third sentence");
  });

  it("handles empty notes, missing headings and unclosed or mismatched fences", () => {
    expect(inspectNote({ title: "Empty", body: "", tags: [] })).toMatchObject({ excerpt: "", wordCount: 0, checklist: [] });
    expect(summarizeNotes([], "cs")).toBe("");
    expect(inspectNote({ ...note, body: "First line. Second sentence! Third?" }).excerpt).toBe("First line. Second sentence!");
    expect(inspectNote({ ...note, body: "````\n```\n- [ ] Hidden\n" }).checklist).toEqual([]);
    expect(inspectNote({ ...note, body: "~~~\n```\n- [ ] Hidden\n~~~\n+ [ ] Visible" }).checklist).toEqual(["Visible"]);
  });

  it("keeps nested checklist items in summaries and task proposals but excludes fenced code", () => {
    const nested = { ...note, body: "- Project\n    - [ ] Nested task\n        - [ ] Deeper task\n    - [x] Finished\n    ```md\n    - [ ] Fenced task\n    ```\n    - [ ] After code\n1. Next project\n\t- [ ] Tabbed task\n\nParagraph\n\n    - [ ] Standalone indented code" };
    const titles = ["Nested task", "Deeper task", "After code", "Tabbed task"];
    expect(inspectNote(nested).checklist).toEqual(titles);
    const summary = summarizeNotes([nested], "en");
    for (const title of titles) expect(summary).toContain(`- [ ] ${title}`);
    expect(summary).not.toContain("Fenced task");
    expect(summary).not.toContain("Standalone indented code");
    expect(noteContextReply([nested], "Extract tasks", "en").actions).toEqual(titles.map((title) => ({ type: "add_task", title })));
  });

  it.each(["```", "~~~", "   ```"])("does not close a top-level %s fence with an indented delimiter", (opening) => {
    const delimiter = opening.trim();
    const fenced = { ...note, body: `${opening}\n    ${delimiter}\n- [ ] Hidden code\n   ${delimiter}\n- [ ] Visible task` };
    expect(inspectNote(fenced).checklist).toEqual(["Visible task"]);
    expect(summarizeNotes([fenced], "en")).not.toContain("Hidden code");
    expect(noteContextReply([fenced], "Extract tasks", "en").actions).toEqual([{ type: "add_task", title: "Visible task" }]);
  });

  it("matches nested-list fences relative to their indentation and ignores standalone indented openers", () => {
    const nested = { ...note, body: "- Project\n    ````\n        ````\n    - [ ] Hidden code\n    ~~~~\n    ```\n    - [ ] Still hidden\n    `````\n    - [ ] Visible task" };
    expect(inspectNote(nested).checklist).toEqual(["Visible task"]);
    expect(noteContextReply([nested], "Extract tasks", "en").actions).toEqual([{ type: "add_task", title: "Visible task" }]);
    expect(inspectNote({ ...note, body: "    ```\n- [ ] Visible task" }).checklist).toEqual(["Visible task"]);
  });

  it.each([[2, 4], [4, 2], [4, 5]])("closes a list fence opened at indent %i at valid content-relative indent %i", (opening, closing) => {
    const fenced = { ...note, body: `- Project\n${" ".repeat(opening)}\`\`\`md\n    - [ ] Hidden code\n${" ".repeat(closing)}\`\`\`\n- [ ] Real task` };
    expect(inspectNote(fenced).checklist).toEqual(["Real task"]);
    expect(summarizeNotes([fenced], "en")).not.toContain("Hidden code");
    expect(noteContextReply([fenced], "Extract tasks", "en").actions).toEqual([{ type: "add_task", title: "Real task" }]);
  });

  it("extracts Markdown text from GFM task paragraphs without nested tasks or inline code", () => {
    const markdown = { ...note, body: "Heading **text** `headingSecret`\n===\n\nVisible **prose** with [links](https://example.com) and `inlineSecret`. Second sentence.\n\n- [ ] **Book** [venue](https://example.com) `taskSecret`\n\n  More details must not enter the task title.\n  - [ ] Nested task\n- [x] Finished task\n\n> 1. [ ] Quoted task\n\n- \\[ \\] Literal checkbox\n\n```\n- [ ] fencedSecret\n```\n\n    indentedSecret" };
    const info = inspectNote(markdown);
    expect(info.heading).toBe("Heading text");
    expect(info.excerpt).toBe("Visible prose with links and . Second sentence.");
    expect(info.checklist).toEqual(["Book venue", "Nested task", "Quoted task"]);
    expect(noteContextReply([markdown], "Extract tasks", "en").actions).toEqual(info.checklist.map((title) => ({ type: "add_task", title })));
    const summary = summarizeNotes([markdown], "en");
    for (const secret of ["headingSecret", "inlineSecret", "taskSecret", "fencedSecret", "indentedSecret"]) {
      expect(summary).not.toContain(secret);
      expect(answerFromNotes([markdown], secret, "en")).toBe("Nothing found in the selected notes.");
    }
    expect(inspectNote({ ...note, body: "Hello `excluded words` world." }).wordCount).toBe(2);
    expect(noteContextReply([{ ...note, body: "- [ ] `codeOnly`" }], "Extract tasks", "en").actions).toEqual([]);
  });

  it("retrieves by keyword overlap, case and diacritic insensitive, citing the title", () => {
    const notes = [{ ...note, title: "Výlet", body: "PŘÍŠTÍ výlet bude v Brně. Rozpočet výlet stojí 500 Kč." }, { ...note, title: "Other", body: "Výlet." }];
    const answer = answerFromNotes(notes, "Jaky je rozpocet vylet?", "cs");
    expect(answer).toMatch(/^> Rozpočet výlet stojí 500 Kč\./);
    expect(answer).toContain("**Výlet**");
    expect(answerFromNotes([note], "When is the launch?", "en")).toContain("Launch is in June.");
    expect(answerFromNotes([{ ...note, body: "```\nSecret keyword\n```" }], "keyword", "en")).toBe("Nothing found in the selected notes.");
  });

  it("keeps GFM table rows together in answers without duplicating cells or including inline code", () => {
    const table = { ...note, body: "| Item | Value |\n| --- | --- |\n| **Budget** | 500 Kč |\n| Empty | |\n| Secret | `hiddenValue` |\n| | |" };
    expect(answerFromNotes([table], "Budget", "en")).toBe("> Budget | 500 Kč\n\n— **Planning**");
    expect(answerFromNotes([table], "500", "en")).toBe("> Budget | 500 Kč\n\n— **Planning**");
    expect(answerFromNotes([table], "Empty", "en")).toBe("> Empty |\n\n— **Planning**");
    expect(answerFromNotes([table], "hiddenValue", "en")).toBe("Nothing found in the selected notes.");
    expect(inspectNote(table).wordCount).toBe(7);
  });

  it("returns an honest no-match response for unrelated or empty questions", () => {
    expect(answerFromNotes([note], "Bananas", "en")).toBe("Nothing found in the selected notes.");
    expect(answerFromNotes([], "launch", "cs")).toBe("Ve vybraných poznámkách jsem nic nenašel.");
    expect(answerFromNotes([note], "what is the", "en")).toBe("Nothing found in the selected notes.");
  });

  it("proposes summary notes and at most eight checklist tasks without applying them", () => {
    const reply = noteContextReply([note], "Summarize", "en");
    expect(reply.actions).toEqual([{ type: "add_note", title: "Summary: Planning", body: reply.content }]);
    expect(noteContextReply([note], "Shrnout", "cs").actions?.[0].title).toBe("Shrnutí: Planning");
    const tasks = { ...note, body: Array.from({ length: 12 }, (_, i) => `- [ ] Task ${i}`).join("\n") };
    expect(noteContextReply([tasks], "Extract tasks", "en").actions).toHaveLength(8);
    expect(noteContextReply([note], "Vytáhnout úkoly", "cs").actions).toEqual([{ type: "add_task", title: "Book venue" }]);
    expect(noteContextReply([{ ...note, body: "" }], "Extract tasks", "en").actions).toEqual([]);
    expect(noteContextReply([], "Summarize", "en").actions).toBeUndefined();
    expect(noteContextReply([note], "launch", "en").actions).toBeUndefined();
  });

  it("limits context to five supplied notes", () => {
    const notes = [...Array.from({ length: 5 }, () => ({ ...note, body: "" })), { ...note, body: "Private unicorn\n- [ ] Private task" }];
    expect(answerFromNotes(notes, "unicorn", "en")).toBe("Nothing found in the selected notes.");
    expect(noteContextReply(notes, "Extract tasks", "en").actions).toEqual([]);
  });
});
