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
  const commitUrl = () => {
    const saved = current();
    if (!saved || state.url === (saved.url ?? "")) return;
    try {
      const url = normalizeBookmarkUrl(state.url);
      useStore.getState().updateNote(note.id, { url });
      change({ url: url ?? "", urlError: false });
    } catch {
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
    commitUrl,
    connect: () => {
      sync();
      const unsubscribe = useStore.subscribe(sync);
      return () => {
        commitTitle();
        commitUrl();
        unsubscribe();
      };
    },
  };
}
