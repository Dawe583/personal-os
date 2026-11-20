import { describe, expect, it } from "vitest";
import { extractLinks } from "@/lib/domain";
import type { Note } from "@/lib/types";
import { insertWikiLink, staysDismissed, suggestLinks, wikiQueryAt, type WikiQuery } from "./wikilink";

const note = (id: string, title: string, updatedAt = "2026-11-20T08:00:00.000Z", url?: string): Note => ({ id, title, body: "", tags: [], url, createdAt: updatedAt, updatedAt });
const at = (text: string) => wikiQueryAt(text.replace("|", ""), text.indexOf("|"));

describe("[[ detection", () => {
  it("finds the unfinished link the caret is in", () => {
    expect(at("See [[|")).toEqual({ from: 4, query: "" });
    expect(at("See [[Week|")).toEqual({ from: 4, query: "Week" });
    expect(at("See [[Weekly re|view")).toEqual({ from: 4, query: "Weekly re" });
    expect(at("[[One]] and [[Tw|")).toEqual({ from: 12, query: "Tw" });
    expect(at("[[[x|")).toEqual({ from: 1, query: "x" });
  });

  it("stays closed outside a link", () => {
    expect(at("plain text|")).toBeNull();
    expect(at("one [|")).toBeNull();
    expect(at("[|[")).toBeNull();
    expect(at("[[Done]]|")).toBeNull();
    expect(at("[[Done]] more|")).toBeNull();
    expect(at("[[first line\nsecond|")).toBeNull();
    expect(at("[[a [b|")).toBeNull();
  });

  it("stays closed inside code, where links are not rendered", () => {
    expect(at("`code [[x|")).toBeNull();
    expect(at("```\n[[x|")).toBeNull();
    expect(at("~~~js\nconst a = [[1|")).toBeNull();
    expect(at("```\ncode\n```\n[[x|")).toEqual({ from: 13, query: "x" });
    expect(at("`code` [[x|")).toEqual({ from: 7, query: "x" });
  });
});

describe("link suggestions", () => {
  const notes = [
    note("a", "Weekly review", "2026-11-18T08:00:00.000Z"),
    note("b", "Příliš žluťoučký kůň", "2026-11-19T08:00:00.000Z"),
    note("c", "Review of the week", "2026-11-20T08:00:00.000Z"),
    note("d", "Preview notes", "2026-11-17T08:00:00.000Z"),
    note("e", "", "2026-11-20T09:00:00.000Z"),
    note("f", "Odd ] title", "2026-11-20T09:00:00.000Z"),
    note("g", "weekly REVIEW", "2026-11-10T08:00:00.000Z"),
    note("h", "OpenTerminal", "2026-11-16T08:00:00.000Z", "https://example.com"),
  ];
  const titles = (query: string, currentId?: string, limit?: number) => suggestLinks(notes, query, currentId, limit).map((n) => n.title);

  it("offers the newest linkable notes for an empty query", () => {
    expect(titles("")).toEqual(["Review of the week", "Příliš žluťoučký kůň", "Weekly review", "Preview notes", "OpenTerminal"]);
    expect(titles("", undefined, 2)).toEqual(["Review of the week", "Příliš žluťoučký kůň"]);
  });

  it("ranks title starts, then word starts, then other matches", () => {
    expect(titles("rev")).toEqual(["Review of the week", "Weekly review", "Preview notes"]);
    expect(titles("  WEEK ")).toEqual(["Weekly review", "Review of the week"]);
    expect(titles("zzz")).toEqual([]);
  });

  it("ignores diacritics and case, and includes bookmarks", () => {
    expect(titles("zlut")).toEqual(["Příliš žluťoučký kůň"]);
    expect(titles("PŘÍ")).toEqual(["Příliš žluťoučký kůň"]);
    expect(titles("openterm")).toEqual(["OpenTerminal"]);
  });

  it("never offers the note being edited, untitled notes, unlinkable titles or the same title twice", () => {
    expect(titles("", "c")).not.toContain("Review of the week");
    expect(titles("odd")).toEqual([]);
    expect(titles("weekly")).toEqual(["Weekly review"]);
  });
});

describe("inserting a link", () => {
  const insert = (text: string, title: string) => {
    const caret = text.indexOf("|");
    const clean = text.replace("|", "");
    return insertWikiLink(clean, wikiQueryAt(clean, caret)!, caret, title);
  };

  it("replaces what was typed with [[Title]] and puts the caret after it", () => {
    expect(insert("See [[wee| for details", "Weekly review")).toEqual({ text: "See [[Weekly review]] for details", start: 21, end: 21 });
    expect(insert("[[|", " Padded ")).toEqual({ text: "[[Padded]]", start: 10, end: 10 });
  });

  it("reuses a closing ]] that is already there", () => {
    expect(insert("See [[wee|]] for details", "Weekly review")).toEqual({ text: "See [[Weekly review]] for details", start: 21, end: 21 });
  });

  it("produces a link the app resolves", () => {
    const { text } = insert("- [[kun|", "Příliš žluťoučký kůň");
    expect(extractLinks(text)).toEqual(["Příliš žluťoučký kůň"]);
    expect(wikiQueryAt(text, text.length)).toBeNull();
  });
});

describe("dismissing with Escape", () => {
  /** Types through `steps` after Escape was pressed at `start`, as the editor does, and reports where the popover is open. */
  const open = (start: WikiQuery, steps: (WikiQuery | null)[]) => {
    let dismissed: WikiQuery | null = start;
    return steps.map((found) => {
      const closed = staysDismissed(dismissed, found);
      dismissed = closed ? found : null;
      return !!found && !closed;
    });
  };
  const q = (query: string, from = 0): WikiQuery => ({ from, query });

  it("stays closed while the link is typed further", () => {
    expect(open(q(""), [q("w"), q("we"), q("wee")])).toEqual([false, false, false]);
    expect(open(q("we"), [q("we"), q("wee")])).toEqual([false, false]);
  });

  it("comes back when the query is shortened, also after Escape on a bare [[", () => {
    expect(open(q(""), [q("w"), q("we"), q("wee"), q("we"), q("wee")])).toEqual([false, false, false, true, true]);
    expect(open(q("wee"), [q("we")])).toEqual([true]);
  });

  it("comes back when the query is replaced or another link is started", () => {
    expect(open(q("wee"), [q("rev")])).toEqual([true]);
    expect(open(q("wee"), [q("wee", 12)])).toEqual([true]);
    expect(open(q("wee"), [null, q("wee")])).toEqual([false, true]);
  });
});
