"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ShellLink } from "@/components/shell/ShellLink";
import { Dialog } from "@/components/ui/overlays";
import { Button, Field, Input, Select } from "@/components/ui/primitives";
import { feedEventsBetween, loadCalendarFeeds, useCalendarFeeds } from "@/lib/calendar-feeds";
import { addDays, dayKey, fromDayKey } from "@/lib/dates";
import { formatDue } from "@/lib/format";
import { useLocale, useT } from "@/lib/i18n";
import { DEFAULT_WORKDAY_END, formatEstimate } from "@/lib/planning";
import type { RadarItem } from "@/lib/radar";
import { radarTaskSourceExists } from "@/lib/radar-task";
import { useStore } from "@/lib/store";
import type { DayKey } from "@/lib/types";
import { clock, dayTimeline, firstFreeSlot, minutesOf, TASK_MINUTES } from "./timeline";

function suggestion(day: DayKey, now: Date) {
  const today = dayKey(now);
  if (day < today) return;
  const { tasks, meetings, settings } = useStore.getState();
  const { feeds } = useCalendarFeeds.getState();
  const events = feedEventsBetween(feeds, fromDayKey(day).getTime(), fromDayKey(addDays(day, 1)).getTime());
  const { items, allDay } = dayTimeline(day, tasks, meetings, events.filter((event) => !event.transparent));
  if (allDay.length > 0) return;
  const from = day === today ? now.getHours() * 60 + now.getMinutes() + 1 : 0;
  return firstFreeSlot(items, from, minutesOf(settings.workdayEnd ?? DEFAULT_WORKDAY_END), TASK_MINUTES);
}

export function RadarPlanDialog({ item, title, today, onClose }: { item: RadarItem; title: string; today: DayKey; onClose: () => void }) {
  const t = useT();
  const locale = useLocale();
  const tomorrow = addDays(today, 1);
  const [day, setDay] = useState(today);
  const [name, setName] = useState(() => t("radar.plan.taskTitle", { title }));
  const [withoutTime, setWithoutTime] = useState(false);
  const [problem, setProblem] = useState<"changed" | "duplicate">();
  const [proposed, setProposed] = useState<number>();
  const loaded = useCalendarFeeds((s) => s.loaded);
  const sourceExists = useStore((s) => radarTaskSourceExists(item, s));

  useEffect(() => {
    let canceled = false;
    void loadCalendarFeeds().then(() => {
      if (canceled) return;
      const now = new Date();
      const firstToday = suggestion(today, now);
      const firstTomorrow = firstToday === undefined ? suggestion(tomorrow, now) : undefined;
      if (firstTomorrow !== undefined) setDay(tomorrow);
      setProposed(firstToday ?? firstTomorrow);
    });
    return () => { canceled = true; };
  }, [today, tomorrow]);

  const chooseDay = (next: DayKey) => {
    setDay(next);
    setProblem(undefined);
    setProposed(suggestion(next, new Date()));
  };

  return <Dialog open onOpenChange={onClose} title={t("radar.plan.title")} description={t("radar.plan.hint")}>
    <form className="space-y-4" onSubmit={(event) => {
      event.preventDefault();
      if (!loaded || !name.trim() || !sourceExists) return;
      const store = useStore.getState();
      if (store.tasks.some((task) => task.radarSource?.id === item.id)) {
        setProblem("duplicate");
        return;
      }
      const now = new Date();
      if (day < dayKey(now)) {
        chooseDay(dayKey(now));
        setProblem("changed");
        return;
      }
      if (!withoutTime && proposed !== undefined) {
        const current = suggestion(day, now);
        if (current !== proposed) {
          setProposed(current);
          setProblem("changed");
          return;
        }
      }
      const time = withoutTime || proposed === undefined ? undefined : clock(proposed);
      const task = store.addTask({ title: name, due: day, time, estimateMin: TASK_MINUTES, radarSource: { id: item.id, href: item.href } });
      onClose();
      toast(t("radar.plan.saved"), { action: { label: t("common.undo"), onClick: () => useStore.getState().deleteTask(task.id) } });
    }}>
      <Field label={t("tasks.titleField")}><Input value={name} onChange={(event) => setName(event.target.value)} required /></Field>
      <Field label={t("tasks.due")}>
        <Select value={day} onChange={(event) => chooseDay(event.target.value)} disabled={!loaded}>
          <option value={today}>{formatDue(locale, today, today)}</option>
          <option value={tomorrow}>{formatDue(locale, tomorrow, today)}</option>
        </Select>
      </Field>
      <p className="text-sm text-fg-muted" aria-live="polite" data-testid="radar-plan-slot">
        {!loaded ? t("radar.plan.loading") : withoutTime ? t("radar.plan.unscheduled") : proposed === undefined ? t("radar.plan.noSlot") :
          t("radar.plan.slot", { start: clock(proposed), end: clock(proposed + TASK_MINUTES), duration: formatEstimate(TASK_MINUTES) })}
      </p>
      {proposed !== undefined && <label className="flex min-h-9 items-center gap-2 text-sm">
        <input type="checkbox" checked={withoutTime} onChange={(event) => setWithoutTime(event.target.checked)} />{t("radar.plan.unscheduled")}
      </label>}
      {problem && <p className="text-sm text-danger" role="alert">{t(`radar.plan.${problem}`)}</p>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {sourceExists ? <ShellLink href={item.href} className="text-sm text-accent-text underline" onClick={onClose}>{t("radar.plan.source")}</ShellLink> :
          <p className="text-sm text-fg-muted">{t("radar.plan.sourceMissing")}</p>}
        <Button type="submit" variant="primary" disabled={!loaded || !name.trim() || !sourceExists || problem === "duplicate"}>{t("radar.plan.save")}</Button>
      </div>
    </form>
  </Dialog>;
}
