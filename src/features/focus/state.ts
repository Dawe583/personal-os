"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { dayKey } from "@/lib/dates";
import { complete, initialTimer, pause, reset, sanitizeTimer, setMode, start, startTaskFocus, type Completion, type FocusHistory, type FocusMode, type FocusTimer } from "@/lib/focus";
import type { ID } from "@/lib/types";

export const FOCUS_KEY = "personal-os:focus:v1";
let completionHolds = 0;

export function holdFocusCompletion() {
  completionHolds++;
  return () => { completionHolds--; };
}

interface FocusState extends FocusTimer {
  start: () => void;
  startTask: (id: ID) => boolean;
  pause: () => void;
  reset: () => void;
  setMode: (mode: FocusMode) => void;
  linkTask: (id: ID | null) => void;
  /** Ends the session once its time is up and returns what finished; `null` while there is nothing to end. */
  finish: () => Completion | null;
}

export const timerOf = ({ mode, status, endsAt, remainingMs, taskId, log, taskMinutes }: FocusTimer): FocusTimer => ({ mode, status, endsAt, remainingMs, taskId, log, ...(taskMinutes ? { taskMinutes } : {}) });

/**
 * Focus timer and the daily session count. Lives in `localStorage`, apart from the workspace: a running clock is
 * device state, and it has to survive a reload without waiting for IndexedDB.
 */
export const useFocus = create<FocusState>()(
  persist(
    (set, get) => ({
      ...initialTimer(),
      start: () => {
        const now = Date.now();
        useFocusClock.setState({ now });
        set(start(timerOf(get()), now));
      },
      startTask: (id) => {
        const now = Date.now();
        const next = startTaskFocus(timerOf(get()), id, now);
        if (!next) return false;
        useFocusClock.setState({ now });
        set(next);
        return true;
      },
      pause: () => set(pause(timerOf(get()), Date.now())),
      reset: () => set(reset(timerOf(get()))),
      setMode: (mode) => set(setMode(timerOf(get()), mode)),
      linkTask: (taskId) => set({ taskId }),
      finish: () => {
        if (completionHolds) return null;
        const timer = timerOf(get());
        if (timer.endsAt === null) return null;
        // Counted for the day the session ended on, also when the app was closed at that moment.
        const done = complete(timer, Date.now(), dayKey(new Date(timer.endsAt)));
        if (done) set(done.timer);
        return done;
      },
    }),
    {
      name: FOCUS_KEY,
      partialize: (state) => timerOf(state),
      merge: (persisted, current) => ({ ...current, ...sanitizeTimer(persisted, Date.now()) }),
    },
  ),
);

export function readFocusHistory(): FocusHistory {
  return { log: useFocus.getState().log };
}

/** Current time for the countdown. Kept out of the persisted store so a tick is not a write to `localStorage`. */
export const useFocusClock = create<{ now: number }>()(() => ({ now: typeof window === "undefined" ? 0 : Date.now() }));
