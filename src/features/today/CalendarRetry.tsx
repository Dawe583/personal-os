"use client";

import { Button } from "@/components/ui/primitives";
import { refreshCalendarFeeds, useCalendarFeeds } from "@/lib/calendar-feeds";
import { useOnline } from "@/lib/hooks";
import { useT } from "@/lib/i18n";

/** Only refresh feeds that are missing, expired or failed. Never schedule from a retry. */
export function CalendarRetry({ onChecked }: { onChecked: () => void }) {
  const t = useT();
  const online = useOnline();
  const refreshing = useCalendarFeeds((state) => state.refreshing);
  const retry = async () => {
    try {
      await refreshCalendarFeeds();
    } catch {
      // If the refreshed calendar could not be saved, keep the unavailable state.
      return;
    }
    onChecked();
  };
  return <Button type="button" disabled={!online || refreshing} onClick={retry}>
    {t(refreshing ? "radar.plan.loading" : "today.slot.retry")}
  </Button>;
}
