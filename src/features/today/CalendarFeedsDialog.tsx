"use client";

import { ArrowsClockwise, Lock, Trash } from "@/components/icons";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Dialog } from "@/components/ui/overlays";
import { Button, Field, Input } from "@/components/ui/primitives";
import { addCalendarFeed, refreshCalendarFeeds, removeCalendarFeed, useCalendarFeeds, type CalendarFeed } from "@/lib/calendar-feeds";
import { formatRelativeTime } from "@/lib/format";
import { useOnline } from "@/lib/hooks";
import { useLocale, useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export function CalendarFeedsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useT();
  const locale = useLocale();
  const online = useOnline();
  const { feeds, refreshing } = useCalendarFeeds();
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<CalendarFeed["error"]>();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    const failed = await addCalendarFeed(url, name);
    setBusy(false);
    if (failed) return setError(failed);
    setName("");
    setUrl("");
    toast(t("calendar.feedAdded"));
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={t("calendar.feedsTitle")} description={t("calendar.feedsHint")} className="max-w-lg">
      <ul className="flex flex-col gap-1.5" aria-label={t("calendar.feeds")}>
        {feeds.length === 0 && <li className="rounded-xl border border-dashed border-hairline-strong px-3 py-4 text-center text-sm text-fg-muted">{t("calendar.feedsEmpty")}</li>}
        {feeds.map((feed) => (
          <li key={feed.id} className="flex items-center gap-3 rounded-xl bg-fill px-3 py-2.5">
            <span className="size-2.5 shrink-0 rounded-full" style={{ background: feed.color, boxShadow: `0 0 0 4px color-mix(in oklab, ${feed.color} 18%, transparent)` }} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] font-medium">{feed.name}</span>
              <span className={cn("block truncate text-xs", feed.error ? "text-warning" : "text-fg-subtle")}>
                {feed.error ? t(`calendar.feedError.${feed.error}`) : feed.fetchedAt ? t("calendar.feedUpdated", { time: formatRelativeTime(locale, feed.fetchedAt) }) : ""}
              </span>
            </span>
            <Button size="icon-sm" variant="ghost" aria-label={`${t("calendar.feedRemove")}: ${feed.name}`} title={t("calendar.feedRemove")} onClick={() => void removeCalendarFeed(feed.id)}><Trash /></Button>
          </li>
        ))}
      </ul>
      {feeds.length > 0 && (
        <Button size="sm" variant="ghost" className="mt-2" disabled={!online || refreshing} onClick={() => void refreshCalendarFeeds(true)}>
          <ArrowsClockwise className={cn(refreshing && "animate-spin")} />{t("calendar.feedRefresh")}
        </Button>
      )}
      <form onSubmit={submit} className="mt-4 flex flex-col gap-3 border-t border-hairline pt-4">
        <Field label={t("calendar.feedUrl")}>
          <Input type="url" inputMode="url" required autoComplete="off" spellCheck={false} placeholder="https://calendar.google.com/calendar/ical/…/basic.ics" value={url} onChange={(e) => setUrl(e.target.value)} aria-invalid={!!error} />
        </Field>
        <Field label={t("calendar.feedName")}>
          <Input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Work" />
        </Field>
        {error && <p role="alert" className="text-sm text-danger">{t(`calendar.feedError.${error}`)}</p>}
        <div className="flex items-center gap-3">
          <p className="flex min-w-0 flex-1 items-center gap-1.5 text-xs text-fg-subtle"><Lock className="size-3.5 shrink-0" />{t("calendar.feedPrivate")}</p>
          <Button type="submit" variant="primary" disabled={busy || !online || !url.trim()}>{busy && <ArrowsClockwise className="animate-spin" />}{t("calendar.feedAdd")}</Button>
        </div>
      </form>
    </Dialog>
  );
}
