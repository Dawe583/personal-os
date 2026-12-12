import { normalizeBookmarkUrl } from "@/lib/bookmarks";
import { useStore } from "@/lib/store";
import type { Note } from "@/lib/types";

export function createNoteDrafts(note: Note, onInvalidUrl: () => void) {
  let source = note;
  let state = { title: note.title, url: note.url ?? "", urlError: false };
  const listeners = new Set<() => void>();
  const change = (patch: Partial<typeof state>) => {
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  };
  const current = () => useStore.getState().notes.find((n) => n.id === note.id);
  const commitTitle = () => {
    const saved = current();
    if (saved && state.title !== saved.title) useStore.getState().updateNote(note.id, { title: state.title });
  };
  const commitUrl = (reportError = true) => {
    const saved = current();
    if (!saved) return;
    try {
      const url = normalizeBookmarkUrl(state.url);
      if (url !== saved.url) useStore.getState().updateNote(note.id, { url });
      change({ url: url ?? "", urlError: false });
    } catch {
      if (!reportError) return;
      change({ urlError: true });
      onInvalidUrl();
    }
  };
  const sync = () => {
    const saved = current();
    if (!saved) return;
    const patch: Partial<typeof state> = {};
    if (saved.title !== source.title) patch.title = saved.title;
    if (saved.url !== source.url) Object.assign(patch, { url: saved.url ?? "", urlError: false });
    source = saved;
    if (Object.keys(patch).length) change(patch);
  };
  return {
    getSnapshot: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    setTitle: (title: string) => change({ title }),
    setUrl: (url: string) => change({ url, urlError: false }),
    commitTitle,
    commitUrl: () => commitUrl(),
    connect: () => {
      sync();
      const unsubscribe = useStore.subscribe(sync);
      // Reload and mobile backgrounding can skip both blur and React cleanup.
      // Capture before the workspace's non-capturing listeners journal the store.
      const flush = () => {
        commitTitle();
        if (state.url !== (source.url ?? "")) commitUrl(false);
      };
      const onVisibility = () => {
        if (document.visibilityState === "hidden") flush();
      };
      const capture = { capture: true };
      globalThis.window?.addEventListener("pagehide", flush, capture);
      globalThis.document?.addEventListener("visibilitychange", onVisibility, capture);
      return () => {
        globalThis.window?.removeEventListener("pagehide", flush, capture);
        globalThis.document?.removeEventListener("visibilitychange", onVisibility, capture);
        commitTitle();
        commitUrl();
        unsubscribe();
      };
    },
  };
}
