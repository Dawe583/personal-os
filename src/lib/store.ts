"use client";

import { del, get, set } from "idb-keyval";
import { create } from "zustand";
import { ACCENTS } from "./accents";
import { dayKey } from "./dates";
import { addSubtask, changeStatus, createTask, findNoteByTitle, isAppData, moveTask, patchGoal, patchSubtask, removeSubtask, restoreDue, rollOver, rollToTomorrow, toggleFocus, toggleHabitDay, undoCompletion, type DueChange, type NewTask } from "./domain";
import { DEFAULT_SETTINGS, emptyData, seedData } from "./seed";
import type { AppData, ChatMessage, DayKey, Goal, Habit, ID, Locale, Note, Project, Settings, Subtask, Task, TaskStatus } from "./types";
import { uid } from "./utils";
import { mapWikiLinks, normalizeTitle } from "./wiki";

export const DB_KEY = "personal-os:v1";
export const THEME_KEY = "personal-os:theme";
/** Synchronous copy of an unsaved change, written when the page closes before the debounced save ran. */
export const JOURNAL_KEY = "personal-os:v1:journal";
const LEGACY_TASKS_VIEW_KEY = "personal-os:tasks:view:v1";

function legacyCalendarSelected() {
  try {
    const raw = localStorage.getItem(LEGACY_TASKS_VIEW_KEY);
    return raw !== null && JSON.parse(raw)?.state?.calendar === true;
  } catch {
    return false;
  }
}

const DATA_KEYS = ["projects", "tasks", "notes", "habits", "goals", "chat", "settings"] as const;

interface Actions {
  hydrate: () => Promise<void>;

  addTask: (input: NewTask) => Task;
  updateTask: (id: ID, patch: Partial<Task>) => void;
  /** These three return the next occurrence when the change completed a repeating task. */
  setStatus: (id: ID, status: TaskStatus) => Task | undefined;
  toggleTask: (id: ID) => Task | undefined;
  moveTask: (id: ID, status: TaskStatus, index: number) => Task | undefined;
  /** Undo for a completion: restores `previous` and removes the occurrence it filed. */
  undoCompletion: (previous: Task, nextId?: ID) => void;
  /** Moves unfinished tasks due today or earlier to tomorrow; returns the changes for `restoreDue`. */
  rollUnfinished: (today?: DayKey) => DueChange[];
  restoreDue: (moved: DueChange[]) => void;
  addSubtask: (taskId: ID, title: string) => void;
  updateSubtask: (taskId: ID, subtaskId: ID, patch: Partial<Pick<Subtask, "title" | "done">>) => void;
  deleteSubtask: (taskId: ID, subtaskId: ID) => void;
  /** Returns false when today's three priorities are already taken. */
  toggleFocus: (id: ID) => boolean;
  deleteTask: (id: ID) => void;
  restoreTask: (task: Task) => void;

  addProject: (name: string, color: string) => Project;
  updateProject: (id: ID, patch: Partial<Project>) => void;
  deleteProject: (id: ID) => void;
  /** Undo for `deleteProject`: brings the project back and re-files the tasks it held. */
  restoreProject: (project: Project, taskIds: ID[], index?: number) => void;

  addNote: (input?: Partial<Pick<Note, "title" | "body" | "tags" | "url">>) => Note;
  updateNote: (id: ID, patch: Partial<Note>) => void;
  deleteNote: (id: ID) => void;
  restoreNote: (note: Note) => void;

  addHabit: (input: Pick<Habit, "name" | "emoji" | "color" | "days">) => Habit;
  updateHabit: (id: ID, patch: Partial<Habit>) => void;
  toggleHabit: (id: ID, day?: DayKey) => void;
  deleteHabit: (id: ID) => void;

  addGoal: (input: Pick<Goal, "title" | "target" | "unit" | "color"> & Partial<Goal>) => Goal;
  updateGoal: (id: ID, patch: Partial<Goal>) => void;
  deleteGoal: (id: ID) => void;

  pushChat: (message: Omit<ChatMessage, "id" | "createdAt">) => ChatMessage;
  updateChat: (id: ID, patch: Partial<ChatMessage>) => void;
  clearChat: () => void;

  setSettings: (patch: Partial<Settings>) => void;
  replaceData: (data: AppData) => void;
  resetToSample: () => void;
  clearAll: () => void;
}

export type Store = AppData & { hydrated: boolean } & Actions;

function detectLocale(): Locale {
  if (typeof navigator === "undefined") return "cs";
  const langs = navigator.languages?.length ? navigator.languages : [navigator.language];
  return langs.some((l) => /^(cs|sk)\b/i.test(l)) ? "cs" : "en";
}

const now = () => new Date().toISOString();
const patchById = <T extends { id: ID }>(list: T[], id: ID, patch: Partial<T>) => list.map((x) => (x.id === id ? { ...x, ...patch } : x));

export const useStore = create<Store>()((set_, get_) => ({
  ...emptyData(),
  hydrated: false,

  hydrate: async () => {
    if (get_().hydrated) return;
    let data: AppData | undefined;
    let recovered = false;
    const stored = await get(DB_KEY);
    knownStamp = undefined;
    if (isAppData(stored)) {
      data = stored;
      knownStamp = (stored as { stamp?: string }).stamp;
    }
    const journal = readJournal();
    // Use the journal only if nothing else was saved since it was written; otherwise the saved copy is newer.
    if (journal && journal.base === knownStamp) {
      data = journal.data;
      recovered = true;
    }
    if (!data) data = seedData(detectLocale());
    const settings = { ...DEFAULT_SETTINGS, ...data.settings };
    if (!recovered && legacyCalendarSelected()) settings.tasksView = "calendar";
    set_({ ...emptyData(), ...data, settings, hydrated: true });
    // Hydration schedules a save, which moves a recovered journal into IndexedDB; the journal is cleared after it.
    if (!recovered) clearJournal();
  },

  addTask: (input) => {
    const task = createTask(get_().tasks, input);
    set_((s) => ({ tasks: [...s.tasks, task] }));
    return task;
  },
  updateTask: (id, patch) => {
    const { title, ...rest } = patch;
    set_((s) => ({ tasks: patchById(s.tasks, id, title?.trim() ? { ...rest, title } : rest) }));
  },
  setStatus: (id, status) => {
    const { tasks, next } = changeStatus(get_().tasks, id, status);
    set_({ tasks });
    return next;
  },
  toggleTask: (id) => {
    const task = get_().tasks.find((t) => t.id === id);
    return task ? get_().setStatus(id, task.status === "done" ? "todo" : "done") : undefined;
  },
  moveTask: (id, status, index) => {
    const before = get_().tasks;
    const { tasks, next } = rollOver(moveTask(before, id, status, index), before.find((t) => t.id === id));
    set_({ tasks });
    return next;
  },
  undoCompletion: (previous, nextId) => set_((s) => ({ tasks: undoCompletion(s.tasks, previous, nextId) })),
  rollUnfinished: (today = dayKey()) => {
    const { tasks, moved } = rollToTomorrow(get_().tasks, today);
    if (moved.length > 0) set_({ tasks });
    return moved;
  },
  restoreDue: (moved) => set_((s) => ({ tasks: restoreDue(s.tasks, moved) })),
  addSubtask: (taskId, title) => set_((s) => ({ tasks: s.tasks.map((t) => (t.id === taskId ? addSubtask(t, title) : t)) })),
  updateSubtask: (taskId, subtaskId, patch) => set_((s) => ({ tasks: s.tasks.map((t) => (t.id === taskId ? patchSubtask(t, subtaskId, patch) : t)) })),
  deleteSubtask: (taskId, subtaskId) => set_((s) => ({ tasks: s.tasks.map((t) => (t.id === taskId ? removeSubtask(t, subtaskId) : t)) })),
  toggleFocus: (id) => {
    const next = toggleFocus(get_().tasks, id, dayKey());
    if (!next) return false;
    set_({ tasks: next });
    return true;
  },
  deleteTask: (id) => set_((s) => ({ tasks: s.tasks.filter((t) => t.id !== id) })),
  restoreTask: (task) => set_((s) => (s.tasks.some((t) => t.id === task.id) ? s : {
    tasks: [...s.tasks, { ...task, projectId: s.projects.some((p) => p.id === task.projectId) ? task.projectId : undefined }],
  })),

  addProject: (name, color) => {
    const project: Project = { id: uid(), name: name.trim(), color, createdAt: now() };
    set_((s) => ({ projects: [...s.projects, project] }));
    return project;
  },
  updateProject: (id, patch) => set_((s) => ({ projects: patchById(s.projects, id, patch) })),
  deleteProject: (id) =>
    set_((s) => ({
      projects: s.projects.filter((p) => p.id !== id),
      tasks: s.tasks.map((t) => (t.projectId === id ? { ...t, projectId: undefined } : t)),
    })),
  restoreProject: (project, taskIds, index) =>
    set_((s) => {
      if (s.projects.some((p) => p.id === project.id)) return s;
      const ids = new Set(taskIds);
      return {
        projects: s.projects.toSpliced(index ?? s.projects.length, 0, project),
        // Tasks the user re-filed elsewhere since the delete stay where they are.
        tasks: s.tasks.map((t) => (ids.has(t.id) && !t.projectId ? { ...t, projectId: project.id } : t)),
      };
    }),

  addNote: (input = {}) => {
    const note: Note = { id: uid(), title: input.title ?? "", body: input.body ?? "", tags: input.tags ?? [], url: input.url, createdAt: now(), updatedAt: now() };
    set_((s) => ({ notes: [note, ...s.notes] }));
    return note;
  },
  updateNote: (id, patch) => set_((s) => {
    const previous = s.notes.find((note) => note.id === id);
    const renamed = previous && normalizeTitle(previous.title) && patch.title !== undefined && previous.title !== patch.title;
    return { notes: s.notes.map((note) => {
      if (note.id === id) return { ...note, ...patch, updatedAt: now() };
      if (!renamed) return note;
      const body = mapWikiLinks(note.body, (title, original) => findNoteByTitle(s.notes, title)?.id === id ? `[[${patch.title}]]` : original);
      return body === note.body ? note : { ...note, body, updatedAt: now() };
    }) };
  }),
  deleteNote: (id) => set_((s) => ({ notes: s.notes.filter((n) => n.id !== id) })),
  restoreNote: (note) => set_((s) => (s.notes.some((n) => n.id === note.id) ? s : { notes: [note, ...s.notes] })),

  addHabit: (input) => {
    const habit: Habit = { id: uid(), ...input, log: [], createdAt: now() };
    set_((s) => ({ habits: [...s.habits, habit] }));
    return habit;
  },
  updateHabit: (id, patch) => set_((s) => ({ habits: patchById(s.habits, id, patch) })),
  toggleHabit: (id, day = dayKey()) => set_((s) => ({ habits: s.habits.map((h) => (h.id === id ? toggleHabitDay(h, day) : h)) })),
  deleteHabit: (id) => set_((s) => ({ habits: s.habits.filter((h) => h.id !== id) })),

  addGoal: (input) => {
    const goal: Goal = { current: 0, milestones: [], ...input, id: uid(), createdAt: now() };
    set_((s) => ({ goals: [...s.goals, goal] }));
    return goal;
  },
  updateGoal: (id, patch) => set_((s) => ({ goals: s.goals.map((g) => g.id === id ? patchGoal(g, patch) : g) })),
  deleteGoal: (id) => set_((s) => ({ goals: s.goals.filter((g) => g.id !== id) })),

  pushChat: (message) => {
    const full: ChatMessage = { ...message, id: uid(), createdAt: now() };
    set_((s) => ({ chat: [...s.chat, full] }));
    return full;
  },
  updateChat: (id, patch) => set_((s) => ({ chat: patchById(s.chat, id, patch) })),
  clearChat: () => set_({ chat: [] }),

  setSettings: (patch) => set_((s) => ({ settings: { ...s.settings, ...patch } })),
  replaceData: (data) => set_({ ...emptyData(), ...data, settings: { ...DEFAULT_SETTINGS, ...data.settings } }),
  resetToSample: () => set_((s) => ({ ...seedData(s.settings.locale), settings: s.settings })),
  clearAll: () => set_((s) => ({ ...emptyData(s.settings) })),
}));

export function snapshot(state: Store): AppData {
  return Object.fromEntries(DATA_KEYS.map((k) => [k, state[k]])) as unknown as AppData;
}

export function resolveTheme(mode: Settings["theme"]): "light" | "dark" {
  if (mode !== "system") return mode;
  return typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function applyAppearance(settings: Pick<Settings, "theme" | "accent" | "locale">) {
  const root = document.documentElement;
  const theme = resolveTheme(settings.theme);
  root.dataset.theme = theme;
  root.lang = settings.locale;
  const accent = ACCENTS[settings.accent] ?? ACCENTS.blue;
  root.style.setProperty("--accent-h", String(accent.h));
  root.style.setProperty("--accent-c", String(accent.c));
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#0c0d10" : "#f5f5f7");
  try {
    localStorage.setItem(THEME_KEY, JSON.stringify({ theme: settings.theme, accent: settings.accent, locale: settings.locale }));
  } catch {}
}

interface Journal {
  /** Stamp of the saved copy the unsaved change was based on. */
  base?: string;
  data: AppData;
}

function readJournal(): Journal | undefined {
  try {
    const raw = localStorage.getItem(JOURNAL_KEY);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as Journal;
    return isAppData(parsed?.data) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

function clearJournal() {
  try {
    localStorage.removeItem(JOURNAL_KEY);
  } catch {}
}

let persistTimer: ReturnType<typeof setTimeout> | undefined;
/** Stamp of the copy in IndexedDB this tab last wrote or loaded. A different stamp means another tab saved since. */
let knownStamp: string | undefined;
let applyingRemote = false;

/** Loads a newer copy written by another tab. Skipped while this tab has unsaved changes of its own. */
async function pullFromStorage() {
  if (persistTimer !== undefined || !useStore.getState().hydrated) return;
  try {
    const stored = (await get(DB_KEY)) as (AppData & { stamp?: string }) | undefined;
    if (!isAppData(stored) || stored.stamp === knownStamp || persistTimer !== undefined) return;
    knownStamp = stored.stamp;
    applyingRemote = true;
    useStore.getState().replaceData(stored);
  } catch {
    // Storage unavailable: keep what is in memory.
  } finally {
    applyingRemote = false;
  }
}

/**
 * Writes every change to IndexedDB (debounced), keeps the document theme in sync and keeps several open tabs
 * consistent: a tab that saves tells the others, and they reload the saved copy before the user can edit a stale one.
 * Returns an unsubscribe.
 */
export function startPersistence(): () => void {
  const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(DB_KEY);
  const flush = () => {
    persistTimer = undefined;
    const state = useStore.getState();
    if (!state.hydrated) return;
    const stamp = uid();
    knownStamp = stamp;
    void set(DB_KEY, { ...snapshot(state), stamp })
      .then(() => {
        clearJournal();
        try {
          localStorage.removeItem(LEGACY_TASKS_VIEW_KEY);
        } catch {}
        channel?.postMessage(stamp);
      })
      .catch(() => {});
  };
  // IndexedDB writes are asynchronous and may not finish while the page unloads, so a change that is still
  // waiting for the debounce is also written synchronously. The next load picks it up.
  const onPageHide = () => {
    if (persistTimer === undefined) return;
    const state = useStore.getState();
    if (!state.hydrated) return;
    try {
      localStorage.setItem(JOURNAL_KEY, JSON.stringify({ base: knownStamp, data: snapshot(state) } satisfies Journal));
    } catch {
      // Over quota: fall back to the asynchronous save below.
    }
    flushNow();
  };
  const unsubscribe = useStore.subscribe((state, prev) => {
    if (!state.hydrated) return;
    if (state.settings !== prev.settings || !prev.hydrated) applyAppearance(state.settings);
    if (applyingRemote) return;
    if (DATA_KEYS.some((k) => state[k] !== prev[k]) || !prev.hydrated) {
      clearTimeout(persistTimer);
      persistTimer = setTimeout(flush, 250);
    }
  });
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  const onScheme = () => {
    const s = useStore.getState();
    if (s.hydrated) applyAppearance(s.settings);
  };
  // Save at once when this tab loses the user's attention, so another tab or window never edits an older copy.
  const flushNow = () => {
    if (persistTimer === undefined) return;
    clearTimeout(persistTimer);
    flush();
  };
  const onVisibility = () => {
    if (document.visibilityState === "hidden") flushNow();
    else void pullFromStorage();
  };
  const onMessage = (e: MessageEvent) => {
    if (e.data !== knownStamp) void pullFromStorage();
  };
  media.addEventListener("change", onScheme);
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("focus", pullFromStorage);
  window.addEventListener("blur", flushNow);
  window.addEventListener("pagehide", onPageHide);
  channel?.addEventListener("message", onMessage);
  return () => {
    onPageHide();
    unsubscribe();
    media.removeEventListener("change", onScheme);
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("focus", pullFromStorage);
    window.removeEventListener("blur", flushNow);
    window.removeEventListener("pagehide", onPageHide);
    channel?.close();
  };
}

export async function wipeStorage() {
  await del(DB_KEY).catch(() => {});
}
