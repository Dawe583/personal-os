"use client";

import { useRef, useState, type ReactNode } from "react";
import { CalendarCheck, CalendarDots, Flame, Play, Star, SunHorizon, Target, Timer } from "@/components/icons";
import { Card } from "@/components/ui/primitives";
import { useFocus } from "@/features/focus/state";
import { useT } from "@/lib/i18n";
import type { DayKey, Task } from "@/lib/types";
import { useUI } from "@/lib/ui";
import { canPlacePriority } from "./priority-slots";
import { PriorityTimeDialog } from "./PriorityTimeDialog";
import { DayPrint } from "./DayPrint";

interface DailyBriefProps {
  today: DayKey;
  night: boolean;
  lead?: Task;
  finished: boolean;
  emptyAction: ReactNode;
  progress: number;
  tasksDone: number;
  taskCount: number;
  habitsDone: number;
  habitCount: number;
  streak: number;
  onFocus: (id: string) => void;
}

export function DailyBrief({ today, night, lead, finished, emptyAction, progress, tasksDone, taskCount, habitsDone, habitCount, streak, onFocus }: DailyBriefProps) {
  const t = useT();
  const [planning, setPlanning] = useState<Task>();
  const scheduleButton = useRef<HTMLButtonElement>(null);
  const primaryButton = useRef<HTMLButtonElement>(null);
  const busy = useFocus((s) => s.status !== "idle");
  const percentage = Math.round(progress * 100);
  const bar = { role: "progressbar", "aria-label": t("today.dayProgress"), "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": percentage };
  const title = lead?.title ?? t(finished ? "today.brief.done" : "today.brief.start");

  return (
    <Card data-testid="daily-brief" className="daily-overview daily-brief lg:col-span-7">
      <div className="edition-scene">
        <DayPrint night={night} />
        <div className="edition-copy">
          <p className="edition-kicker">
            {lead ? <Star aria-hidden weight="fill" /> : <SunHorizon aria-hidden weight="duotone" />}
            {t(lead ? "today.brief.next" : "today.brief.plan")}
          </p>
          <h2 className="edition-title" title={title}>{title}</h2>
          <div className="edition-actions">
            {lead ? (
              <>
                <button ref={primaryButton} className="edition-primary" type="button" onClick={() => onFocus(lead.id)}>
                  {busy ? <Timer aria-hidden /> : <Play aria-hidden weight="fill" />}
                  {t(busy ? "today.brief.timer" : "focus.startFocus")}
                </button>
                {canPlacePriority(lead, today) ? (
                  <button ref={scheduleButton} type="button" onClick={() => setPlanning(lead)} aria-haspopup="dialog">
                    <CalendarDots aria-hidden />{t("today.slot.action")}
                  </button>
                ) : lead.time && lead.due === today && (
                  <button ref={scheduleButton} type="button" onClick={() => useUI.getState().openTask(lead.id)} aria-label={t("today.brief.edit", { time: lead.time })}>
                    <CalendarCheck aria-hidden />{lead.time}
                  </button>
                )}
              </>
            ) : emptyAction}
          </div>
        </div>
      </div>
      <div className="daily-mobile-progress" {...bar}><span style={{ width: `${percentage}%` }} /></div>
      <dl className="edition-metrics">
        <div>
          <dt>{t("today.brief.progress")}</dt>
          <dd>{percentage}%<span className="edition-meter" {...bar}><span style={{ width: `${percentage}%` }} /></span></dd>
        </div>
        {[
          { icon: <CalendarCheck />, label: t("today.stat.tasks"), value: tasksDone, total: taskCount },
          { icon: <Target />, label: t("today.stat.habits"), value: habitsDone, total: habitCount },
          { icon: <Flame />, label: t("today.stat.streak"), value: streak },
        ].map((item) => (
          <div key={item.label}>
            <dt><span aria-hidden>{item.icon}</span>{item.label}</dt>
            <dd>{item.value}{item.total !== undefined && <span> / {item.total}</span>}</dd>
          </div>
        ))}
      </dl>
      {planning && (
        <PriorityTimeDialog
          task={planning}
          onClose={() => setPlanning(undefined)}
          restoreFocus={() => (scheduleButton.current ?? primaryButton.current)?.focus({ preventScroll: true })}
        />
      )}
    </Card>
  );
}
