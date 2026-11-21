"use client";

import { toast } from "sonner";
import { DownloadSimple } from "@/components/icons";
import { Button } from "@/components/ui/primitives";
import { buildCalendar } from "@/lib/ics";
import { useT } from "@/lib/i18n";
import { useStore } from "@/lib/store";

export function CalendarExportButton() {
  const t = useT();
  const download = () => {
    try {
      const calendar = buildCalendar(useStore.getState());
      const url = URL.createObjectURL(new Blob([calendar], { type: "text/calendar;charset=utf-8" }));
      try {
        const link = document.createElement("a");
        link.href = url;
        link.download = "personal-os.ics";
        link.click();
      } finally {
        setTimeout(() => URL.revokeObjectURL(url), 0);
      }
      toast.success(t("calendar.exported"));
    } catch {
      toast.error(t("calendar.exportFailed"));
    }
  };
  return <Button onClick={download}><DownloadSimple />{t("calendar.export")}</Button>;
}
