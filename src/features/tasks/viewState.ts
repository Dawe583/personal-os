"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

interface TasksViewState {
  calendar: boolean;
  setCalendar: (calendar: boolean) => void;
}

/**
 * Whether Tasks last showed the calendar. `settings.tasksView` in the workspace only knows `list` and `board`
 * (backups validate exactly those two), so the calendar choice is a device preference stored beside it.
 */
export const useTasksView = create<TasksViewState>()(
  persist(
    (set) => ({
      calendar: false,
      setCalendar: (calendar) => set({ calendar }),
    }),
    {
      name: "personal-os:tasks:view:v1",
      partialize: ({ calendar }) => ({ calendar }),
      merge: (persisted, current) => ({ ...current, calendar: (persisted as { calendar?: unknown } | null)?.calendar === true }),
    },
  ),
);
