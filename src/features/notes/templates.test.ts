import { describe, expect, it } from "vitest";
import type { Note } from "@/lib/types";
import { buildTemplate, fromTemplate, TEMPLATE_IDS, uniqueTitle } from "./templates";

const DAY = "2026-11-20";
const note = (id: string, title: string): Note => ({ id, title, body: "", tags: [], createdAt: "2026-11-20T08:00:00.000Z", updatedAt: "2026-11-20T08:00:00.000Z" });

describe("note templates", () => {
  it("offers the four templates in both languages with a title, a tag and a Markdown body", () => {
    expect(TEMPLATE_IDS).toEqual(["daily", "meeting", "project", "trade"]);
    for (const id of TEMPLATE_IDS) {
      const en = buildTemplate(id, "en", DAY);
      const cs = buildTemplate(id, "cs", DAY);
      for (const draft of [en, cs]) {
        expect(draft.title.trim()).not.toBe("");
        expect(draft.tags.length).toBeGreaterThan(0);
        expect(draft.body).toMatch(/^## /m);
        expect(draft.body).not.toMatch(/\[\[|undefined/);
      }
      expect(cs.title).not.toBe(en.title);
      expect(cs.body).not.toBe(en.body);
      // Same structure in both languages.
      expect(cs.body.split("\n").length).toBe(en.body.split("\n").length);
    }
  });

  it("dates the daily, meeting and trade notes", () => {
    expect(buildTemplate("daily", "en", DAY).title).toBe("Daily note 2026-11-20");
    expect(buildTemplate("daily", "cs", DAY).title).toBe("Denní poznámka 2026-11-20");
    expect(buildTemplate("meeting", "en", DAY).body).toContain("**Date:** 2026-11-20");
    expect(buildTemplate("trade", "cs", DAY)).toMatchObject({ title: "Obchodní deník 2026-11-20", tags: ["trading"] });
    expect(buildTemplate("trade", "en", DAY).body).toContain("| Entry | |");
    expect(buildTemplate("project", "en", DAY).title).toBe("Project brief");
  });

  it("opens today's daily note instead of starting a second one", () => {
    const existing = note("d", "daily NOTE 2026-11-20");
    expect(fromTemplate([existing], "daily", "en", DAY)).toEqual({ existing });
    expect(fromTemplate([existing], "daily", "en", "2026-11-21")).toMatchObject({ draft: { title: "Daily note 2026-11-21" } });
  });

  it("gives every other template a title no note has yet", () => {
    const notes = [note("a", "Project brief"), note("b", "Project brief (2)"), note("c", "Schuzka 2026-11-20")];
    expect(uniqueTitle(notes, "Something new")).toBe("Something new");
    expect(fromTemplate(notes, "project", "en", DAY)).toMatchObject({ draft: { title: "Project brief (3)", tags: ["project"] } });
    // Titles that differ only by diacritics would answer to the same [[link]].
    expect(fromTemplate(notes, "meeting", "cs", DAY)).toMatchObject({ draft: { title: "Schůzka 2026-11-20 (2)" } });
  });
});
