import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { translate } from "@/lib/i18n";
import { emptyData } from "@/lib/seed";
import { useStore } from "@/lib/store";
import { createNoteDrafts } from "./drafts";
import { NotesView } from "./NotesView";

beforeEach(() => useStore.setState({ ...emptyData(), hydrated: false }));

it("normalizes a re-entered legacy URL even when it equals the saved raw value", () => {
  const note = useStore.getState().addNote({ url: "example.com" });
  const drafts = createNoteDrafts(note, vi.fn());
  const disconnect = drafts.connect();
  drafts.setUrl("example.com");
  drafts.commitUrl();
  expect(useStore.getState().notes[0].url).toBe("https://example.com/");
  expect(drafts.getSnapshot().url).toBe("https://example.com/");
  const update = vi.spyOn(useStore.getState(), "updateNote");
  drafts.setUrl("example.com");
  drafts.commitUrl();
  expect(update).not.toHaveBeenCalled();
  update.mockRestore();
  disconnect();
});

it("commits pending title and URL on cleanup without blur and starts fresh for another note", () => {
  const first = useStore.getState().addNote({ title: "First", url: "https://old.cz/" });
  const second = useStore.getState().addNote({ title: "Second" });
  const drafts = createNoteDrafts(first, vi.fn());
  const disconnect = drafts.connect();
  drafts.setTitle("Renamed");
  drafts.setUrl(" new.cz/path ");
  disconnect();
  expect(useStore.getState().notes.find(n => n.id === first.id)).toMatchObject({ title: "Renamed", url: "https://new.cz/path" });
  const next = createNoteDrafts(second, vi.fn());
  expect(next.getSnapshot()).toEqual({ title: "Second", url: "", urlError: false });
});

it("syncs external title/URL changes without replacing an unrelated pending draft", () => {
  const note = useStore.getState().addNote({ title: "Original" });
  const drafts = createNoteDrafts(note, vi.fn());
  const disconnect = drafts.connect();
  drafts.setUrl("pending.cz");
  useStore.getState().updateNote(note.id, { title: "External" });
  expect(drafts.getSnapshot()).toMatchObject({ title: "External", url: "pending.cz" });
  useStore.getState().updateNote(note.id, { url: "https://external.cz/" });
  expect(drafts.getSnapshot().url).toBe("https://external.cz/");
  disconnect();
  expect(useStore.getState().notes[0].title).toBe("External");
});

it("commits on blur, clears empty URLs and tolerates Strict Mode reconnects", () => {
  const note = useStore.getState().addNote({ title: "Original", url: "https://old.cz/" });
  const drafts = createNoteDrafts(note, vi.fn());
  drafts.connect()();
  const disconnect = drafts.connect();
  drafts.setTitle("Blurred");
  drafts.commitTitle();
  drafts.setUrl("");
  drafts.commitUrl();
  expect(useStore.getState().notes[0]).toMatchObject({ title: "Blurred", url: undefined });
  disconnect();
});

it("rejects invalid pending URLs on cleanup and never recreates deleted notes", () => {
  const note = useStore.getState().addNote({ title: "Original", url: "https://old.cz/" });
  const invalid = vi.fn();
  const drafts = createNoteDrafts(note, invalid);
  const disconnect = drafts.connect();
  drafts.setUrl("not a url");
  disconnect();
  expect(invalid).toHaveBeenCalledOnce();
  expect(useStore.getState().notes[0].url).toBe("https://old.cz/");
  const cleanup = drafts.connect();
  drafts.setTitle("Pending");
  useStore.getState().deleteNote(note.id);
  cleanup();
  expect(useStore.getState().notes).toEqual([]);
});

it("gives the responsive new-note button a localized accessible name", () => {
  const html = renderToStaticMarkup(createElement(NotesView));
  // The Czech-first server render uses Czech until the workspace's own locale has loaded on the client.
  const label = translate("cs", "notes.new");
  expect(html).toContain(`aria-label="${label}"`);
});

it("flushes hidden and departing pages without mutating a visible draft or leaking listeners", () => {
  const page = new EventTarget();
  const doc = Object.assign(new EventTarget(), { visibilityState: "visible" });
  vi.stubGlobal("window", page);
  vi.stubGlobal("document", doc);
  const invalid = vi.fn();
  const note = useStore.getState().addNote({ title: "Original", url: "https://localhost/old" });
  const drafts = createNoteDrafts(note, invalid);
  const disconnect = drafts.connect();
  try {
    drafts.setTitle("Renamed");
    drafts.setUrl("localhost:3100/new");
    doc.dispatchEvent(new Event("visibilitychange"));
    expect(useStore.getState().notes[0]).toMatchObject({ title: "Original", url: "https://localhost/old" });
    doc.visibilityState = "hidden";
    doc.dispatchEvent(new Event("visibilitychange"));
    expect(useStore.getState().notes[0]).toMatchObject({ title: "Renamed", url: "https://localhost:3100/new" });

    drafts.setTitle("On pagehide");
    drafts.setUrl("not a url");
    page.dispatchEvent(new Event("pagehide"));
    expect(useStore.getState().notes[0]).toMatchObject({ title: "On pagehide", url: "https://localhost:3100/new" });
    expect(drafts.getSnapshot().url).toBe("not a url");
    expect(invalid).not.toHaveBeenCalled();
  } finally {
    disconnect();
    vi.unstubAllGlobals();
  }
  expect(invalid).toHaveBeenCalledOnce();
  drafts.setTitle("Detached");
  doc.dispatchEvent(new Event("visibilitychange"));
  page.dispatchEvent(new Event("pagehide"));
  expect(useStore.getState().notes[0].title).toBe("On pagehide");
});
