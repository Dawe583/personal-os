"use client";

import { toast } from "sonner";
import { plural, useLocale, useT } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import type { DayKey } from "@/lib/types";

/** Moves what is left of today's plan to tomorrow and offers an undo. Shared by Today and Spotlight. */
export function useRollUnfinished() {
  const t = useT();
  const locale = useLocale();
  return (today: DayKey) => {
    const moved = useStore.getState().rollUnfinished(today);
    if (moved.length === 0) return;
    toast(t("today.rolled"), {
      description: `${moved.length} ${plural(locale, moved.length, [t("calendar.tasks.one"), t("calendar.tasks.few"), t("calendar.tasks.many")])}`,
      action: { label: t("common.undo"), onClick: () => useStore.getState().restoreDue(moved) },
    });
  };
}
