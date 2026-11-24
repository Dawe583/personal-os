import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { get } from "idb-keyval";
import { normalizeBookmarkUrl } from "./bookmarks";
import { backlinksOf, extractLinks, findNoteByTitle } from "./domain";
import { emptyData } from "./seed";
import { JOURNAL_KEY, snapshot, startPersistence, useStore } from "./store";
import { withWikiLinks } from "./wiki";

const db = vi.hoisted(() => ({ value: undefined as unknown, failRead: false, writes: 0 }));
vi.mock("idb-keyval", () => ({
  getMany: vi.fn(async (keys: string[]) => Promise.all(keys.map((key) => get(key)))),
  promisifyRequest: async () => undefined,
  // Folds per-domain writes back into one object so tests can inspect the saved workspace.
  createStore: () => async (_mode: IDBTransactionMode, callback: (store: unknown) => unknown) => {
    let next: Record<string, unknown> | undefined;
    const result = await callback({
      get: () => {
        const request: { result: unknown; onsuccess?: () => void } = { result: structuredClone(db.value) };
        queueMicrotask(() => request.onsuccess?.());
        return request;
      },
      put: (value: unknown, key: string) => {
        next = { ...(next ?? db.value as object), ...(key === "personal-os:v1" ? { stamp: (value as { stamp: string }).stamp } : { [key.split(":")[1]]: value }) };
      },
    });
    if (next) {
      db.writes++;
      db.value = structuredClone(next);
    }
    return result;
  },
  get: vi.fn(async (key: string) => {
    if (db.failRead) throw new Error("read failed");
    return key === "personal-os:v1" ? structuredClone(db.value) : undefined;
  }),
}));

beforeEach(() => {
  db.value = undefined;
  db.failRead = false;
  db.writes = 0;
  useStore.setState({ ...emptyData(), hydrated: false });
});

describe("wiki links", () => {
  it("falls back to folded titles for links, backlinks and rename rewriting", () => {
    const s = useStore.getState();
    const target = s.addNote({ title: "Příliš žluťoučký kůň" });
    const source = s.addNote({ body: "[[Prilis zlutoucky kun]]" });
    expect(findNoteByTitle(useStore.getState().notes, " Prilis zlutoucky kun ")?.id).toBe(target.id);
    expect(backlinksOf(useStore.getState().notes, target)).toEqual([source]);
    s.updateNote(target.id, { title: "Renamed" });
    expect(useStore.getState().notes.find(n => n.id === source.id)?.body).toBe("[[Renamed]]");
    expect(backlinksOf(useStore.getState().notes, useStore.getState().notes.find(n => n.id === target.id)!)).toHaveLength(1);
  });

  it("prioritizes exact normalized titles over folded matches in every consumer", () => {
    const s = useStore.getState();
    const exact = s.addNote({ title: "Prilis" });
    const accented = s.addNote({ title: "Příliš" });
    const source = s.addNote({ body: "[[PRILIS]] [[PŘÍLIŠ]]" });
    expect(findNoteByTitle(useStore.getState().notes, "prilis")?.id).toBe(exact.id);
    expect(findNoteByTitle(useStore.getState().notes, "PŘÍLIŠ".normalize("NFD"))?.id).toBe(accented.id);
    expect(backlinksOf(useStore.getState().notes, exact)).toEqual([source]);
    s.updateNote(accented.id, { title: "Accented renamed" });
    expect(useStore.getState().notes.find(n => n.id === source.id)?.body).toBe("[[PRILIS]] [[Accented renamed]]");
    s.updateNote(exact.id, { title: "Exact renamed" });
    expect(useStore.getState().notes.find(n => n.id === source.id)?.body).toBe("[[Exact renamed]] [[Accented renamed]]");
    expect(findNoteByTitle([], "missing")).toBeUndefined();
  });

  it("normalizes composed and decomposed titles, case and whitespace", () => {
    const n = useStore.getState().addNote({ title: "Příliš" });
    expect(findNoteByTitle([n], " PŘÍLIŠ ".normalize("NFD"))?.id).toBe(n.id);
    const source = useStore.getState().addNote({ body: `[[${"PŘÍLIŠ".normalize("NFD")}]]` });
    expect(backlinksOf([n, source], n)).toEqual([source]);
    expect(findNoteByTitle([n], "missing")).toBeUndefined();
  });

  it.each([
    "`[[Code]]`", "``a ` [[Code]]``", "```md\n[[Code]]\n```",
    "```[[Code]]```",
    "~~~md\n[[Code]]\n~~~", "  ````md\n[[Code]]\n```\n````",
    "```md\n[[Code]]", "~~~\n[[Code]]",
  ])("keeps code untouched: %s", (code) => {
    const body = `[[Real]]\n${code}`;
    expect(extractLinks(body)).toEqual(["Real"]);
    expect(withWikiLinks(body)).toBe(`[Real](#note:Real)\n${code}`);
  });

  it("resumes link processing after inline code and closing fences", () => {
    expect(extractLinks("```[[Code]]``` [[Real]]\n~~~\n[[Code]]\n~~~\n[[After]]")).toEqual(["Real", "After"]);
  });

  it("handles empty bodies, unmatched inline backticks and repeated links", () => {
    expect(extractLinks("")).toEqual([]);
    expect(withWikiLinks("")).toBe("");
    expect(extractLinks("` [[Real]] [[Real]] [[]]")).toEqual(["Real"]);
  });

  it("rewrites incoming links on rename without rewriting code or unrelated notes", () => {
    const s = useStore.getState();
    const target = s.addNote({ title: "Příliš" });
    const source = s.addNote({ body: `[[ PŘÍLIŠ ]] [[Other]]\n\`[[Příliš]]\`\n~~~\n[[Příliš]]\n~~~` });
    const untouched = s.addNote({ body: "No links" });
    s.updateNote(target.id, { title: "New name" });
    const notes = useStore.getState().notes;
    expect(notes.find(n => n.id === source.id)?.body).toBe("[[New name]] [[Other]]\n`[[Příliš]]`\n~~~\n[[Příliš]]\n~~~");
    expect(backlinksOf(notes, notes.find(n => n.id === target.id)!)).toHaveLength(1);
    expect(findNoteByTitle(notes, extractLinks(notes.find(n => n.id === source.id)!.body)[0])?.id).toBe(target.id);
    expect(notes.find(n => n.id === untouched.id)).toBe(untouched);
    s.updateNote("missing", { title: "Nothing" });
    expect(useStore.getState().notes).toEqual(notes);
  });
});

describe("bookmark URLs", () => {
  it.each([
    [" example.cz/path ", "https://example.cz/path"],
    ["https://example.cz", "https://example.cz/"],
    ["http://example.cz", "http://example.cz/"],
    ["example.cz:8080/path", "https://example.cz:8080/path"],
    ["", undefined], ["  ", undefined],
  ])("normalizes %s", (input, expected) => expect(normalizeBookmarkUrl(input)).toBe(expected));
  it.each(["not a url", "garbage", "https://", "javascript:alert(1)", "ftp://example.cz"])("rejects %s", input => {
    expect(() => normalizeBookmarkUrl(input)).toThrow();
  });
});

describe("hydration", () => {
  let channel: EventTarget;
  beforeEach(() => {
    vi.useFakeTimers();
    channel = new EventTarget();
    vi.stubGlobal("BroadcastChannel", vi.fn(function () {
      return Object.assign(channel, { postMessage() {}, close() {} });
    }));
    vi.stubGlobal("window", Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) }));
    vi.stubGlobal("document", Object.assign(new EventTarget(), {
      documentElement: { dataset: {}, style: { setProperty() {} } },
      querySelector: () => null, visibilityState: "visible",
    }));
    const storage = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => { storage.set(key, value); },
      removeItem: (key: string) => { storage.delete(key); },
    });
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("does not seed or write after a read failure; can retry safely", async () => {
    const saved = { ...emptyData(), stamp: "saved", notes: [useStore.getState().addNote({ title: "Precious" })] };
    const recovered = { ...saved, notes: [{ ...saved.notes[0], title: "Recovered" }] };
    const journal = JSON.stringify({ base: "saved", data: recovered });
    localStorage.setItem(JOURNAL_KEY, journal);
    db.value = saved;
    useStore.setState({ ...emptyData(), hydrated: false });
    db.failRead = true;
    const stop = startPersistence();
    try {
      await useStore.getState().hydrate();
      expect(useStore.getState().saveStatus).toBe("readError");
      expect(useStore.getState().hydrated).toBe(false);
      expect(useStore.getState().notes).toEqual([]);
      window.dispatchEvent(new Event("pagehide"));
      window.dispatchEvent(new Event("focus"));
      channel.dispatchEvent(new MessageEvent("message", { data: "other-tab" }));
      await vi.advanceTimersByTimeAsync(300);
      expect(db.writes).toBe(0);
      expect(db.value).toEqual(saved);
      expect(localStorage.getItem(JOURNAL_KEY)).toBe(journal);
      db.failRead = false;
      await useStore.getState().hydrate();
      expect(useStore.getState().notes).toEqual(recovered.notes);
      await vi.advanceTimersByTimeAsync(251);
      expect(localStorage.getItem(JOURNAL_KEY)).toBeNull();
    } finally { stop(); }
  });

  it("journals a rename and its rewritten incoming links before an immediate reload", async () => {
    const target = useStore.getState().addNote({ title: "Příliš" });
    const source = useStore.getState().addNote({ body: "[[Prilis]]" });
    db.value = { ...snapshot(useStore.getState()), stamp: "before" };
    const stop = startPersistence();
    try {
      await useStore.getState().hydrate();
      await vi.advanceTimersByTimeAsync(251);
      const before = structuredClone(db.value);
      useStore.getState().updateNote(target.id, { title: "Renamed" });
      window.dispatchEvent(new Event("pagehide"));
      const journal = localStorage.getItem(JOURNAL_KEY)!;
      expect(JSON.parse(journal).data.notes.find((n: { id: string }) => n.id === source.id).body).toBe("[[Renamed]]");
      await vi.advanceTimersByTimeAsync(0);
      // Simulate the IndexedDB write being interrupted by reload, leaving only the synchronous journal.
      db.value = before;
      localStorage.setItem(JOURNAL_KEY, journal);
      useStore.setState({ ...emptyData(), hydrated: false });
      await useStore.getState().hydrate();
      expect(useStore.getState().notes.find(n => n.id === target.id)?.title).toBe("Renamed");
      expect(useStore.getState().notes.find(n => n.id === source.id)?.body).toBe("[[Renamed]]");
      await vi.advanceTimersByTimeAsync(251);
    } finally { stop(); }
  });

  it("applies a remote renamed copy without echo-saving and protects pending local edits", async () => {
    const target = useStore.getState().addNote({ title: "Original" });
    const source = useStore.getState().addNote({ body: "[[Original]]" });
    db.value = snapshot(useStore.getState());
    const stop = startPersistence();
    try {
      await useStore.getState().hydrate();
      await vi.advanceTimersByTimeAsync(251);
      const remote = structuredClone(snapshot(useStore.getState()));
      remote.notes = remote.notes.map(n => n.id === target.id ? { ...n, title: "Remote" } : { ...n, body: "[[Remote]]" });
      db.value = { ...remote, stamp: "remote" };
      const writes = db.writes;
      channel.dispatchEvent(new MessageEvent("message", { data: "remote" }));
      await vi.advanceTimersByTimeAsync(0);
      expect(useStore.getState().notes.find(n => n.id === source.id)?.body).toBe("[[Remote]]");
      expect(useStore.getState().notes.find(n => n.id === target.id)?.title).toBe("Remote");
      await vi.advanceTimersByTimeAsync(251);
      expect(db.writes).toBe(writes);
      useStore.getState().updateNote(target.id, { title: "Local" });
      db.value = { ...remote, stamp: "remote-newer" };
      channel.dispatchEvent(new MessageEvent("message", { data: "remote-newer" }));
      await vi.advanceTimersByTimeAsync(0);
      expect(useStore.getState().notes.find(n => n.id === target.id)?.title).toBe("Local");
      window.dispatchEvent(new Event("blur"));
      await vi.advanceTimersByTimeAsync(0);
      expect(useStore.getState().saveStatus).toBe("conflict");
      expect(useStore.getState().notes.find(n => n.id === source.id)?.body).toBe("[[Local]]");
      expect((db.value as typeof remote).notes.find(n => n.id === source.id)?.body).toBe("[[Remote]]");
    } finally { stop(); }
  });

  it("seeds when sample data is chosen and round-trips edited notes", async () => {
    const stop = startPersistence();
    try {
      await useStore.getState().hydrate();
      useStore.getState().startWorkspace(true);
      expect(useStore.getState().notes.length).toBeGreaterThan(0);
      const n = useStore.getState().addNote({ title: "Saved", url: "https://example.cz", tags: ["česky"] });
      useStore.getState().updateNote(n.id, { pinned: true });
      await vi.advanceTimersByTimeAsync(251);
      const saved = useStore.getState().notes;
      useStore.setState({ ...emptyData(), hydrated: false });
      await useStore.getState().hydrate();
      expect(useStore.getState().notes).toEqual(saved);
    } finally { stop(); }
  });
});
