"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { pruneHidden, type RadarHidden } from "@/lib/radar";
import type { DayKey } from "@/lib/types";

/** Done and snoozed radar items stay on this device: they are a view preference, not data. */
export const RADAR_HIDDEN_KEY = "personal-os:radar-hidden:v1";

interface RadarHiddenState {
  hidden: RadarHidden;
  hide: (id: string, until: DayKey, today: DayKey) => void;
  unhide: (id: string) => void;
}

const sanitize = (v: unknown): RadarHidden => {
  const hidden = (v as { hidden?: unknown } | null)?.hidden;
  if (!hidden || typeof hidden !== "object") return {};
  return Object.fromEntries(Object.entries(hidden).filter((e): e is [string, DayKey] => typeof e[1] === "string" && /^\d{4}-\d{2}-\d{2}$/.test(e[1])));
};

export const useRadarHidden = create<RadarHiddenState>()(
  persist(
    (set) => ({
      hidden: {},
      hide: (id, until, today) => set((s) => ({ hidden: { ...pruneHidden(s.hidden, today), [id]: until } })),
      unhide: (id) => set((s) => ({ hidden: Object.fromEntries(Object.entries(s.hidden).filter(([key]) => key !== id)) })),
    }),
    {
      name: RADAR_HIDDEN_KEY,
      partialize: ({ hidden }) => ({ hidden }),
      merge: (persisted, current) => ({ ...current, hidden: sanitize(persisted) }),
    },
  ),
);
