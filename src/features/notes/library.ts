import { searchNotes } from "@/lib/domain";
import type { Locale, Note } from "@/lib/types";

export const shelves = ["all", "pinned", "bookmarks", "untagged"] as const;
export type Shelf = (typeof shelves)[number];
export type LibraryView = { query: string; tag: string | null; order: "default" | "recent" | "title"; shelf: Shelf };
export const defaultLibrary: LibraryView = { query: "", tag: null, order: "default", shelf: "all" };

/** A note cannot have a specific tag and be untagged. The most recent choice wins. */
export function reviseLibrary(view: LibraryView, change: Partial<LibraryView>): LibraryView {
  const next = { ...view, ...change };
  if (change.shelf === "untagged") next.tag = null;
  if (change.tag && next.shelf === "untagged") next.shelf = "all";
  return next;
}

const matches: Record<Shelf, (note: Note) => boolean> = {
  all: () => true,
  pinned: (note) => !!note.pinned,
  bookmarks: (note) => !!note.url,
  untagged: (note) => note.tags.length === 0,
};

const byRecent = (a: Note, b: Note) => b.updatedAt.localeCompare(a.updatedAt);

/** Counts describe the whole library. Search, selection and ordering never mutate the store. */
export function browseNotes(notes: Note[], view: LibraryView, locale: Locale) {
  const counts = { all: 0, pinned: 0, bookmarks: 0, untagged: 0 };
  const subset = notes.filter((note) => {
    for (const shelf of shelves) if (matches[shelf](note)) counts[shelf]++;
    return matches[view.shelf](note) && (!view.tag || note.tags.includes(view.tag));
  });
  const query = view.query.trim();
  const rows = query ? searchNotes(subset, query) : subset;
  if (view.order === "title") {
    const collator = new Intl.Collator(locale, { numeric: true, sensitivity: "base" });
    rows.sort((a, b) => {
      const first = a.title.trim(), second = b.title.trim();
      return Number(!first) - Number(!second) || collator.compare(first, second) || byRecent(a, b);
    });
  } else if (view.order === "recent") {
    rows.sort(byRecent);
  } else if (!query) {
    rows.sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || byRecent(a, b));
  }

  // With the default pin-first index, the desk can still resume the true latest edit.
  const spotlight = view.order === "default" && !query
    ? rows.reduce<Note | undefined>((latest, item) => !latest || byRecent(item, latest) < 0 ? item : latest, undefined)
    : rows[0];
  return { rows, counts, spotlight };
}

/** A plain-text snippet in both the library and desk. Never mount remote Markdown resources. */
export function noteExcerpt(note: Note) {
  return note.body.replace(/\[\[([^\]]+)\]\]/g, "$1").replace(/[#>*`_]|- \[.\]/g, "").trim() || note.url;
}
