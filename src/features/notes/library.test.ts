import { describe, expect, it } from "vitest";
import type { Note } from "@/lib/types";
import { browseNotes, defaultLibrary, reviseLibrary, type LibraryView } from "./library";

const entry = (id: string, title: string, day: number, patch: Partial<Note> = {}): Note => {
  const stamp = new Date(Date.UTC(2026, 10, day)).toISOString();
  return { id, title, createdAt: stamp, updatedAt: stamp, tags: [], body: "", ...patch };
};
const notes = [
  entry("m", "Chapter 10", 10, { tags: ["reading"], body: "Příští týden", pinned: true }),
  entry("a", "Chapter 2", 12, { tags: ["reading", "science"], body: "Příští týden" }),
  entry("b", "Příští týden", 9, { url: "https://example.com/archive", tags: ["science"] }),
  entry("c", "", 4, { url: "https://example.com/deck" }),
];
const pick = (patch: Partial<LibraryView> = {}) => browseNotes(notes, { ...defaultLibrary, ...patch }, "en");
const ids = (rows: Note[]) => rows.map((n) => n.id);

describe("note library", () => {
  it("keeps the pin-first index but resumes the latest edit without mutating notes", () => {
    const before = structuredClone(notes);
    const { rows, counts, spotlight } = pick();
    expect(counts).toEqual({ all: 4, pinned: 1, bookmarks: 2, untagged: 1 });
    expect(ids(rows)).toEqual(["m", "a", "b", "c"]);
    expect(spotlight?.id).toBe("a");
    expect(notes).toEqual(before);
  });

  it("intersects collections, tags and accent-insensitive search; only filtered rows can be featured", () => {
    expect(ids(pick({ shelf: "pinned", tag: "reading", query: "pristi" }).rows)).toEqual(["m"]);
    expect(ids(pick({ shelf: "bookmarks", query: "ARCHIVE" }).rows)).toEqual(["b"]);
    expect(ids(pick({ shelf: "untagged" }).rows)).toEqual(["c"]);
    expect(pick({ shelf: "bookmarks", tag: "reading" }).spotlight).toBeUndefined();
    expect(pick({ tag: "science" }).counts).toEqual(pick().counts);
  });

  it("keeps title relevance by default, but respects an explicit sort", () => {
    const query = "pristi tyden";
    expect(ids(pick({ query }).rows)).toEqual(["b", "a", "m"]);
    expect(pick({ query }).spotlight?.id).toBe("b");
    expect(ids(pick({ query, order: "recent" }).rows)).toEqual(["a", "m", "b"]);
    expect(ids(pick({ order: "title" }).rows)).toEqual(["a", "m", "b", "c"]);
    expect(pick({ query, order: "title" }).spotlight?.id).toBe("a");
  });

  it("uses the current locale for titles and leaves blank titles at the end", () => {
    const rows = [entry("ch", "Chata", 1), entry("h", "Hvězda", 2), entry("none", "   ", 3)];
    const order = { ...defaultLibrary, order: "title" as const };
    expect(ids(browseNotes(rows, order, "cs").rows)).toEqual(["h", "ch", "none"]);
    expect(ids(browseNotes(rows, order, "en").rows)).toEqual(["ch", "h", "none"]);
  });

  it("never traps a tag under the mutually exclusive untagged collection", () => {
    const reading = reviseLibrary(defaultLibrary, { query: "draft", tag: "reading", order: "recent" });
    const unfiled = reviseLibrary(reading, { shelf: "untagged" });
    expect(unfiled).toEqual({ query: "draft", tag: null, order: "recent", shelf: "untagged" });
    expect(reviseLibrary(unfiled, { tag: "science" })).toEqual({ ...reading, tag: "science" });
    expect(reviseLibrary(reading, { shelf: "pinned" }).tag).toBe("reading");
  });

  it("returns no unrelated fallback when a search misses or the library is empty", () => {
    expect(pick({ query: "not-a-match" }).spotlight).toBeUndefined();
    expect(browseNotes([], defaultLibrary, "en")).toEqual({
      rows: [], counts: { all: 0, bookmarks: 0, pinned: 0, untagged: 0 }, spotlight: undefined,
    });
  });
});
