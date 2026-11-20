"use client";

import { create } from "zustand";
import type { ID } from "./types";

interface UIState {
  paletteOpen: boolean;
  captureOpen: boolean;
  captureKind: "task" | "note";
  /** Task open in the editor dialog. */
  taskId: ID | null;
  /** Note open in the Notes module. */
  noteId: ID | null;
  moreOpen: boolean;
  /** Project open in the Tasks module; Quick Capture files new tasks there. */
  activeProjectId: ID | null;
  /** Question handed over from Spotlight; the Assistant sends it once it mounts. */
  pendingPrompt: string | null;
  setActiveProject: (id: ID | null) => void;
  askAssistant: (prompt: string | null) => void;
  setPalette: (open: boolean) => void;
  openCapture: (kind?: "task" | "note") => void;
  closeCapture: () => void;
  setCaptureKind: (kind: "task" | "note") => void;
  openTask: (id: ID | null) => void;
  openNote: (id: ID | null) => void;
  setMore: (open: boolean) => void;
}

export const useUI = create<UIState>()((set) => ({
  paletteOpen: false,
  captureOpen: false,
  captureKind: "task",
  taskId: null,
  noteId: null,
  moreOpen: false,
  activeProjectId: null,
  pendingPrompt: null,
  setActiveProject: (activeProjectId) => set({ activeProjectId }),
  askAssistant: (pendingPrompt) => set({ pendingPrompt, paletteOpen: false }),
  setPalette: (paletteOpen) => set({ paletteOpen }),
  openCapture: (kind) => set((s) => ({ captureOpen: true, captureKind: kind ?? s.captureKind, paletteOpen: false })),
  closeCapture: () => set({ captureOpen: false }),
  setCaptureKind: (captureKind) => set({ captureKind }),
  openTask: (taskId) => set({ taskId, paletteOpen: false }),
  openNote: (noteId) => set({ noteId, paletteOpen: false }),
  setMore: (moreOpen) => set({ moreOpen }),
}));
