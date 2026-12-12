"use client";

import { create } from "zustand";
import type { DayKey, ID, Priority, Recurrence } from "./types";

let shortcutsReturnFocus: HTMLElement | null = null;

export interface CaptureDraft {
  text: string;
  url?: string;
  due?: DayKey;
  priority: Priority;
  projectId?: ID;
  recurrence: Recurrence;
  time: string;
  touched: { due?: boolean; time?: boolean; priority?: boolean; projectId?: boolean; recurrence?: boolean };
}

export function restoreShortcutsFocus() {
  shortcutsReturnFocus?.focus({ preventScroll: true });
  shortcutsReturnFocus = null;
}

interface UIState {
  paletteOpen: boolean;
  shortcutsOpen: boolean;
  captureOpen: boolean;
  captureKind: "inbox" | "task" | "note";
  captureDue?: DayKey;
  /** In-memory, unsaved Quick Capture contents survive closing its dialog. */
  captureDraft?: CaptureDraft;
  /** Task open in the editor dialog. */
  taskId: ID | null;
  /** Task opened because the current URL names it; leaving that URL closes the editor. */
  linkedTaskId: ID | null;
  /** Note open in the Notes module. */
  noteId: ID | null;
  /** Note just created from a template; its editor opens ready to write instead of in preview. */
  draftingNoteId: ID | null;
  moreOpen: boolean;
  navEditorOpen: boolean;
  navEditorReturnFocus: HTMLElement | null;
  /** Project open in the Tasks module; Quick Capture files new tasks there. */
  activeProjectId: ID | null;
  /** Question handed over from Spotlight; the Assistant sends it once it mounts. */
  pendingPrompt: string | null;
  setActiveProject: (id: ID | null) => void;
  askAssistant: (prompt: string | null) => void;
  setPalette: (open: boolean) => void;
  openShortcuts: (returnFocus?: HTMLElement | null) => void;
  closeShortcuts: () => void;
  openCapture: (kind?: "inbox" | "task" | "note", due?: DayKey) => void;
  closeCapture: () => void;
  setCaptureKind: (kind: "inbox" | "task" | "note") => void;
  setCaptureDraft: (draft: CaptureDraft | undefined) => void;
  openTask: (id: ID | null) => void;
  openLinkedTask: (id: ID) => void;
  openNote: (id: ID | null) => void;
  /** Opens a freshly created note in writing mode. */
  startNote: (id: ID) => void;
  setMore: (open: boolean) => void;
  setNavEditor: (open: boolean, returnFocus?: HTMLElement | null) => void;
}

export const useUI = create<UIState>()((set) => ({
  paletteOpen: false,
  shortcutsOpen: false,
  captureOpen: false,
  captureKind: "task",
  captureDraft: undefined,
  taskId: null,
  linkedTaskId: null,
  noteId: null,
  draftingNoteId: null,
  moreOpen: false,
  navEditorOpen: false,
  navEditorReturnFocus: null,
  activeProjectId: null,
  pendingPrompt: null,
  setActiveProject: (activeProjectId) => set({ activeProjectId }),
  askAssistant: (pendingPrompt) => set({ pendingPrompt, paletteOpen: false }),
  setPalette: (paletteOpen) => set({ paletteOpen }),
  openShortcuts: (returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null) => {
    shortcutsReturnFocus = returnFocus;
    set({ shortcutsOpen: true, paletteOpen: false });
  },
  closeShortcuts: () => set({ shortcutsOpen: false }),
  openCapture: (kind, captureDue) => set((s) => ({ captureOpen: true, captureKind: kind ?? s.captureKind, captureDue, paletteOpen: false })),
  closeCapture: () => set({ captureOpen: false }),
  setCaptureKind: (captureKind) => set({ captureKind }),
  setCaptureDraft: (captureDraft) => set({ captureDraft }),
  openTask: (taskId) => set({ taskId, linkedTaskId: null, paletteOpen: false }),
  openLinkedTask: (taskId) => set({ taskId, linkedTaskId: taskId, paletteOpen: false }),
  openNote: (noteId) => set({ noteId, paletteOpen: false }),
  startNote: (noteId) => set({ noteId, draftingNoteId: noteId, paletteOpen: false }),
  setMore: (moreOpen) => set({ moreOpen }),
  setNavEditor: (navEditorOpen, returnFocus) => set((state) => ({ navEditorOpen, navEditorReturnFocus: navEditorOpen ? returnFocus ?? (typeof document !== "undefined" && document.activeElement instanceof HTMLElement ? document.activeElement : null) : state.navEditorReturnFocus, moreOpen: false, paletteOpen: false })),
}));
