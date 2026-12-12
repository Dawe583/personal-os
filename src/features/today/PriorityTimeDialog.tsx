"use client";

import { useState } from "react";
import { toast } from "sonner";
import { CalendarCheck, Check } from "@/components/icons";
import { Dialog } from "@/components/ui/overlays";
import { Button } from "@/components/ui/primitives";
import { FEED_TTL_MS, feedEventsBetween, useCalendarFeeds } from "@/lib/calendar-feeds";
import { addDays, dayKey, fromDayKey } from "@/lib/dates";
import { useT } from "@/lib/i18n";
import { DEFAULT_WORKDAY_END, formatEstimate } from "@/lib/planning";
import { useStore } from "@/lib/store";
import type { Task } from "@/lib/types";
import { canPlacePriority, prioritySlots } from "./priority-slots";
import { clock, taskLength } from "./timeline";

type Offer = { kind: "changed" | "unavailable" | "full" } | { kind: "ready"; slots: number[] };

/** Read the device calendar only. DayTimeline already owns refresh and caching. */
function openings(original: Task, selected?: number): Offer {
  const now = new Date();
  const today = dayKey(now);
  const { tasks, meetings, settings } = useStore.getState();
  const task = tasks.find((item) => item.id === original.id);
  if (!task || !canPlacePriority(task, today) || task.due !== original.due ||
    task.title !== original.title || task.estimateMin !== original.estimateMin) return { kind: "changed" };

  const { feeds, loaded, refreshing } = useCalendarFeeds.getState();
  const stale = feeds.some((feed) => {
    const age = feed.fetchedAt ? now.getTime() - Date.parse(feed.fetchedAt) : Infinity;
    return feed.error || !(age >= 0 && age <= FEED_TTL_MS);
  });
  if (!loaded || refreshing || stale || (feeds.length && !navigator.onLine)) return { kind: "unavailable" };

  const events = feedEventsBetween(feeds, fromDayKey(today).getTime(), fromDayKey(addDays(today, 1)).getTime());
  const slots = prioritySlots({ task, now, tasks, meetings, events, workdayEnd: settings.workdayEnd ?? DEFAULT_WORKDAY_END }, selected);
  return slots.length ? { kind: "ready", slots } : { kind: "full" };
}

export function PriorityTimeDialog({ task, onClose, restoreFocus }: { task: Task; onClose: () => void; restoreFocus: () => void }) {
  const t = useT();
  const [offer, setOffer] = useState(() => openings(task));
  const [choice, setChoice] = useState<number>();
  const [revised, setRevised] = useState(false);
  const duration = taskLength(task);
  const selected = offer.kind === "ready" ? choice ?? offer.slots[0] : undefined;

  const schedule = () => {
    if (selected === undefined) return;
    // The chosen interval must still be a live offer. Never silently substitute another time.
    const current = openings(task, selected);
    if (current.kind !== "ready" || !current.slots.includes(selected)) {
      setChoice(undefined);
      setOffer(current);
      setRevised(true);
      return;
    }
    const time = clock(selected);
    useStore.getState().updateTask(task.id, { time });
    onClose();
    toast(t("today.blocked", { time }), {
      description: task.title,
      action: {
        label: t("common.undo"),
        onClick: () => {
          const store = useStore.getState();
          const latest = store.tasks.find((item) => item.id === task.id);
          if (latest && latest.status !== "done" && latest.due === task.due && latest.time === time) {
            store.updateTask(task.id, { time: undefined });
          }
        },
      },
    });
  };

  return (
    <Dialog
      open
      onOpenChange={onClose}
      title={t("today.slot.title")}
      description={t("today.slot.hint")}
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        restoreFocus();
      }}
    >
      <div className="space-y-4">
        <div className="rounded-2xl border border-hairline bg-fill px-4 py-3">
          <p className="text-[15px] font-semibold tracking-tight wrap-anywhere">{task.title}</p>
          <p className="mt-1 flex items-center gap-1.5 text-xs text-fg-muted">
            <CalendarCheck aria-hidden className="size-4" />
            {t("due.today")} · {formatEstimate(duration)}{!task.estimateMin && ` · ${t("today.slot.default")}`}
          </p>
        </div>
        {offer.kind === "ready" ? (
          <fieldset className="space-y-2">
            <legend className="mb-1 text-[13px] font-medium">{t("today.slot.choose")}</legend>
            {revised && <p role="alert" className="text-sm text-fg-muted">{t("today.slot.revised")}</p>}
            {offer.slots.map((slot) => (
              <label key={slot} className="flex min-h-13 cursor-pointer items-center gap-3 rounded-xl border border-hairline px-3 text-sm font-medium transition-colors hover:bg-fill has-checked:border-accent has-checked:bg-accent-soft has-checked:text-accent-text">
                <input type="radio" name="priority-start" value={clock(slot)} checked={slot === selected}
                  onChange={() => { setChoice(slot); setRevised(false); }} className="size-4 accent-accent" />
                <span className="tabular">{clock(slot)} – {clock(slot + duration)}</span>
                {slot === selected && <Check aria-hidden weight="bold" className="ml-auto size-4" />}
              </label>
            ))}
          </fieldset>
        ) : <p role="status" className="text-sm leading-6 text-fg-muted">{t(`today.slot.${offer.kind}`)}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>{t(offer.kind === "ready" ? "common.cancel" : "common.close")}</Button>
          {offer.kind === "ready" && <Button variant="primary" onClick={schedule}>{t("today.slot.save")}</Button>}
          {offer.kind === "unavailable" && <Button onClick={() => setOffer(openings(task))}>{t("today.slot.retry")}</Button>}
        </div>
      </div>
    </Dialog>
  );
}
