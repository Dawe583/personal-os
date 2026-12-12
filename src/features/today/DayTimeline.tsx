"use client";

import { motion, useReducedMotion } from "motion/react";
import { DndContext, DragOverlay, KeyboardSensor, MouseSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type Active, type Announcements, type DragEndEvent, type KeyboardCoordinateGetter } from "@dnd-kit/core";
import { ArrowsClockwise, CalendarDots, CaretLeft, CaretRight, DotsSixVertical, MapPinSimple, UsersThree, WifiSlash } from "@/components/icons";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { toast } from "sonner";
import { Button, Card, CardHeader } from "@/components/ui/primitives";
import { FEED_TTL_MS, feedEventsBetween, refreshCalendarFeeds, useCalendarFeeds } from "@/lib/calendar-feeds";
import { addDays, fromDayKey, isClockTime } from "@/lib/dates";
import { formatLongDate } from "@/lib/format";
import { useOnline } from "@/lib/hooks";
import { useLocale, useT } from "@/lib/i18n";
import type { Meeting } from "@/lib/meetings";
import { useStore } from "@/lib/store";
import type { DayKey, Task } from "@/lib/types";
import { useUI } from "@/lib/ui";
import { cn } from "@/lib/utils";
import { CalendarFeedsDialog } from "./CalendarFeedsDialog";
import { TimeInput } from "@/components/ui/date-fields";
import { spring } from "@/lib/motion";
import { DEFAULT_WORKDAY_END, formatEstimate } from "@/lib/planning";
import { clock, dayLoad, dayTimeline, hourRange, layoutColumns, minutesOf, SLOT, snap, taskLength, type TimelineItem } from "./timeline";

const HOUR = 52;
const PX_PER_MIN = HOUR / 60;
const TRAY = "tray";
const GRID = "grid";

/** Arrow keys move a picked-up task by one slot, or across between the tray and the timeline. */
const keyboardCoordinates: KeyboardCoordinateGetter = (event, { currentCoordinates: c }) => {
  const step = { ArrowUp: [0, -SLOT * PX_PER_MIN], ArrowDown: [0, SLOT * PX_PER_MIN], ArrowLeft: [-48, 0], ArrowRight: [48, 0] }[event.code];
  if (!step) return undefined;
  event.preventDefault();
  return { x: c.x + step[0], y: c.y + step[1] };
};

function useNowMinutes() {
  const [now, setNow] = useState<number>();
  useEffect(() => {
    const tick = () => { const d = new Date(); setNow(d.getHours() * 60 + d.getMinutes()); };
    tick();
    const id = setInterval(tick, 30_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

function TaskChip({ task, time, dragging }: { task: Task; time?: string; dragging?: boolean }) {
  return (
    <span className={cn("flex min-w-0 items-center gap-2 rounded-xl border border-hairline bg-glass px-2.5 py-2 text-[13.5px] shadow-[inset_0_1px_0_var(--specular),0_1px_2px_rgb(0_0_0/0.05)]", dragging && "scale-[1.03] border-accent shadow-xl ring-4 ring-accent/15")}>
      <DotsSixVertical className="size-4 shrink-0 text-fg-subtle" />
      <span className="min-w-0 flex-1 truncate">{task.title}</span>
      {time ? <span className="tabular text-xs text-fg-muted">{time}</span> : <span className={cn("tabular shrink-0 rounded-md px-1.5 py-0.5 text-[11px]", task.estimateMin ? "bg-accent/10 text-accent" : "bg-fill text-fg-subtle")}>{formatEstimate(taskLength(task))}</span>}
    </span>
  );
}

function TrayTask({ task }: { task: Task }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: task.id, data: { task } });
  return (
    <li ref={setNodeRef} {...attributes} {...listeners} data-testid="timeline-tray-task" className={cn("touch-manipulation cursor-grab rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-accent max-lg:w-56 max-lg:shrink-0", isDragging && "opacity-35")}>
      <TaskChip task={task} />
    </li>
  );
}

function Block({ placed: { item, col, cols }, startHour, task }: { placed: { item: TimelineItem; col: number; cols: number }; startHour: number; task?: Task }) {
  const t = useT();
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: item.id, data: { task }, disabled: item.kind !== "task" || item.continues });
  const minutes = item.end - item.start;
  const color = item.kind === "task" ? "var(--accent)" : item.kind === "meeting" ? "#bf5af2" : item.color ?? "#0a84ff";
  const style: CSSProperties = {
    top: (item.start - startHour * 60) * PX_PER_MIN + 1,
    height: Math.max(22, minutes * PX_PER_MIN - 2),
    left: `calc(${(col / cols) * 100}% + 2px)`,
    width: `calc(${100 / cols}% - 4px)`,
    background: `color-mix(in oklab, ${color} ${item.kind === "event" ? 11 : 15}%, var(--bg-elevated, transparent))`,
    borderColor: color,
  };
  const compact = minutes < 40;
  const body = (
    <>
      <span className={cn("min-w-0 truncate font-medium leading-snug", compact ? "text-[12px]" : "shrink-0 text-[13px]")}>{item.title || "—"}</span>
      <span className={cn("tabular flex min-w-0 shrink-0 items-center gap-1 text-[11px] text-fg-muted", compact && "ml-1.5")}>
        {item.kind === "meeting" && !compact && <UsersThree className="size-3" />}
        <span className="whitespace-nowrap">{clock(item.start)}–{clock(item.end === 1440 ? 0 : item.end)}</span>
        {!compact && item.location && <span className="flex min-w-0 items-center gap-1 truncate text-fg-subtle"><MapPinSimple className="ml-1 size-3 shrink-0" /><span className="truncate">{item.location}</span></span>}
      </span>
    </>
  );
  const cls = cn("absolute overflow-hidden rounded-lg border-l-[3px] px-2 text-left backdrop-blur-sm transition-shadow", compact ? "flex items-center py-0.5" : "flex flex-col py-1", item.kind !== "event" && "hover:shadow-md");
  if (item.kind === "task" && item.continues)
    return (
      <button type="button" data-testid="timeline-task" style={style} className={cn(cls, "cursor-pointer focus-visible:ring-2 focus-visible:ring-accent")}
        title={t("today.timelineContinues")} onClick={() => useUI.getState().openTask(item.id)}>
        <span className="sr-only">{t("today.timelineContinues")}: </span>{body}
      </button>
    );
  if (item.kind === "task")
    return (
      <div ref={setNodeRef} {...attributes} {...listeners} data-testid="timeline-task" style={style} className={cn(cls, "cursor-grab touch-manipulation outline-none focus-visible:ring-2 focus-visible:ring-accent", isDragging && "opacity-35")} onClick={() => useUI.getState().openTask(item.id)}>
        {body}
      </div>
    );
  if (item.kind === "meeting")
    return <Link href="/meet" data-testid="timeline-meeting" style={style} className={cls} aria-label={`${t("today.timelineMeeting")}: ${item.title}`}>{body}</Link>;
  return <div data-testid="timeline-event" style={style} className={cn(cls, item.transparent && "border-dashed")} title={[item.title, item.location, item.transparent && t("today.timelineFree")].filter(Boolean).join(" · ")}>
    {item.transparent && <span className="sr-only">{t("today.timelineFree")}: </span>}{body}
  </div>;
}

function Grid({ startHour, endHour, children }: { startHour: number; endHour: number; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: GRID });
  return (
    <div className="relative flex" style={{ height: (endHour - startHour) * HOUR }}>
      <div className="relative w-11 shrink-0 select-none" aria-hidden>
        {Array.from({ length: endHour - startHour }, (_, i) => (
          <span key={i} className="tabular absolute right-2 -translate-y-1/2 text-[11px] text-fg-subtle" style={{ top: i * HOUR }}>{i === 0 ? "" : clock((startHour + i) * 60)}</span>
        ))}
      </div>
      <div ref={setNodeRef} data-testid="timeline-grid" className={cn("relative flex-1 rounded-xl transition-colors", isOver && "bg-accent/[0.04]")}>
        {Array.from({ length: endHour - startHour }, (_, i) => (
          <div key={i} aria-hidden className="pointer-events-none absolute inset-x-0 border-t border-hairline" style={{ top: i * HOUR }}>
            <div className="absolute inset-x-0 border-t border-dashed border-hairline opacity-60" style={{ top: HOUR / 2 }} />
          </div>
        ))}
        {children}
      </div>
    </div>
  );
}

export function DayTimeline({ tasks, meetings, today }: { tasks: Task[]; meetings: Meeting[]; today: DayKey }) {
  const t = useT();
  const locale = useLocale();
  const online = useOnline();
  const updateTask = useStore((s) => s.updateTask);
  const workdayEnd = useStore((s) => s.settings.workdayEnd) ?? DEFAULT_WORKDAY_END;
  const { feeds, refreshing } = useCalendarFeeds();
  // An offset from today, so the view follows midnight rollover.
  const [offset, setOffset] = useState(0);
  const day = addDays(today, offset);
  const [feedsOpen, setFeedsOpen] = useState(false);
  const [dragged, setDragged] = useState<Task>();
  const [preview, setPreview] = useState<number>();
  const gridRef = useRef<HTMLDivElement>(null);
  const now = useNowMinutes();
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: keyboardCoordinates }),
  );

  useEffect(() => {
    const refresh = () => void refreshCalendarFeeds();
    refresh();
    const timer = window.setInterval(refresh, FEED_TTL_MS);
    window.addEventListener("online", refresh);
    return () => { window.clearInterval(timer); window.removeEventListener("online", refresh); };
  }, []);

  const events = useMemo(() => feedEventsBetween(feeds, fromDayKey(day).getTime(), fromDayKey(addDays(day, 1)).getTime()), [feeds, day]);
  const { items, allDay, busy } = useMemo(() => dayTimeline(day, tasks, meetings, events), [day, tasks, meetings, events]);
  const placed = useMemo(() => layoutColumns(items), [items]);
  const [startHour, endHour] = hourRange(items);
  const byId = useMemo(() => new Map(tasks.map((task) => [task.id, task])), [tasks]);
  const unscheduled = useMemo(() => tasks.filter((task) => task.status !== "done" && !isClockTime(task.time) && (task.due === day || task.focus === day || (day === today && !!task.due && task.due < today))), [tasks, day, today]);

  /** Start minute under the dragged card's top edge; dnd-kit's translated rect already accounts for scrolling and is current, unlike the rendered overlay. */
  const minuteAt = (active: Active) => {
    const card = active.rect.current.translated;
    const grid = gridRef.current?.querySelector("[data-testid=timeline-grid]")?.getBoundingClientRect();
    if (!card || !grid) return;
    return snap(startHour * 60 + (card.top - grid.top) / PX_PER_MIN, taskLength(active.data.current?.task ?? {}));
  };

  const end = ({ active, over }: DragEndEvent) => {
    const task = active.data.current?.task as Task | undefined;
    const minute = minuteAt(active);
    setDragged(undefined);
    setPreview(undefined);
    if (!task || !over) return;
    if (over.id === GRID && minute !== undefined) {
      updateTask(task.id, { due: day, time: clock(minute) });
      toast(t("today.blocked", { time: clock(minute) }), { description: task.title });
    } else if (over.id === TRAY && task.time) {
      updateTask(task.id, { time: undefined });
      toast(t("today.unblocked"), { description: task.title });
    }
  };

  const announcements: Announcements = {
    onDragStart: ({ active }) => (active.data.current?.task as Task | undefined)?.title ?? "",
    onDragOver: ({ over }) => (over?.id === GRID && preview !== undefined ? clock(preview) : over?.id === TRAY ? t("today.unscheduled") : ""),
    onDragEnd: ({ over }) => (over?.id === GRID && preview !== undefined ? t("today.blocked", { time: clock(preview) }) : over?.id === TRAY ? t("today.unblocked") : ""),
    onDragCancel: () => "",
  };

  const failing = feeds.some((f) => f.error);
  const endMinute = minutesOf(workdayEnd);
  const load = useMemo(() => dayLoad(busy, unscheduled, day === today ? (now ?? 0) : day < today ? 24 * 60 : 0, endMinute), [busy, unscheduled, day, today, now, endMinute]);

  return (
    <Card className="lg:col-span-12" aria-label={t("today.timeline")} data-testid="day-timeline">
      <CardHeader
        icon={<CalendarDots />}
        title={t("today.timeline")}
        action={
          <Button size="sm" variant="ghost" onClick={() => setFeedsOpen(true)} data-testid="calendar-feeds">
            {refreshing ? <ArrowsClockwise className="animate-spin" /> : <CalendarDots />}{t("calendar.feeds")}{feeds.length > 0 && <span className="tabular text-fg-subtle">{feeds.length}</span>}
          </Button>
        }
      />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <p className="min-w-0 basis-full text-[15px] font-semibold wrap-anywhere sm:flex-1 sm:basis-auto" aria-live="polite" data-testid="timeline-date">{formatLongDate(locale, fromDayKey(day))}</p>
        <div className="flex items-center rounded-xl border border-hairline bg-fill p-0.5">
          <Button size="icon-sm" variant="ghost" aria-label={t("today.timelinePrev")} onClick={() => setOffset(offset - 1)}><CaretLeft /></Button>
          <Button size="sm" variant="ghost" disabled={offset === 0} onClick={() => setOffset(0)}>{t("due.today")}</Button>
          <Button size="icon-sm" variant="ghost" aria-label={t("today.timelineNext")} onClick={() => setOffset(offset + 1)}><CaretRight /></Button>
        </div>
        {feeds.length > 0 && (!online || failing) && (
          <span className="flex items-center gap-1.5 rounded-full bg-warning/10 px-2.5 py-1 text-xs text-warning" data-testid="calendar-offline">
            <WifiSlash className="size-3.5" />{!online ? t("calendar.feedOffline") : t("calendar.feedError.unreachable")}
          </span>
        )}
      </div>

      <LoadMeter load={load} workdayEnd={workdayEnd} past={day < today} />

      <DndContext
        sensors={sensors}
        accessibility={{ announcements, screenReaderInstructions: { draggable: t("today.dragInstructions") } }}
        onDragStart={({ active }) => setDragged(active.data.current?.task as Task | undefined)}
        onDragMove={({ active, over }) => setPreview(over?.id === GRID ? minuteAt(active) : undefined)}
        onDragEnd={end}
        onDragCancel={() => { setDragged(undefined); setPreview(undefined); }}
      >
        <div className="grid gap-4 lg:grid-cols-[minmax(0,17rem)_minmax(0,1fr)]">
          <Tray tasks={unscheduled} />
          <div ref={gridRef} className="min-w-0">
            {allDay.length > 0 && (
              <div className="mb-2 flex flex-wrap items-center gap-1.5 pl-11" data-testid="timeline-all-day">
                <span className="text-[11px] font-medium uppercase tracking-wide text-fg-subtle">{t("today.allDay")}</span>
                {allDay.map((e) => (
                  <span key={`${e.feedId}:${e.uid}:${e.start}`} className="max-w-full truncate rounded-md px-2 py-0.5 text-[12px] font-medium" style={{ background: `color-mix(in oklab, ${e.color} 16%, transparent)`, color: `color-mix(in oklab, ${e.color} 70%, var(--fg))` }}>{e.title}{e.transparent && ` · ${t("today.timelineFree")}`}</span>
                ))}
              </div>
            )}
            <Grid startHour={startHour} endHour={endHour}>
              {placed.map((p) => <Block key={p.item.key} placed={p} startHour={startHour} task={byId.get(p.item.id)} />)}
              {preview !== undefined && dragged && (
                <div className="pointer-events-none absolute inset-x-1 rounded-lg border-2 border-dashed border-accent bg-accent/10" style={{ top: (preview - startHour * 60) * PX_PER_MIN, height: taskLength(dragged) * PX_PER_MIN }}>
                  <span className="tabular absolute -top-2.5 left-2 rounded-md bg-accent px-1.5 text-[11px] font-semibold text-accent-fg shadow">{clock(preview)}</span>
                </div>
              )}
              {endMinute > startHour * 60 && endMinute < endHour * 60 && (
                <div data-testid="timeline-workday-end" aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 bg-[repeating-linear-gradient(135deg,transparent_0_6px,color-mix(in_oklab,var(--fg)_4%,transparent)_6px_7px)]" style={{ top: (endMinute - startHour * 60) * PX_PER_MIN }}>
                  <span className="absolute inset-x-0 top-0 border-t border-dashed border-warning/60" />
                </div>
              )}
              {day === today && now !== undefined && now >= startHour * 60 && now <= endHour * 60 && (
                <div className="pointer-events-none absolute inset-x-0 z-10 flex items-center" style={{ top: (now - startHour * 60) * PX_PER_MIN }} aria-label={t("today.now")}>
                  <span className="-ml-1 size-2.5 rounded-full bg-danger shadow-[0_0_0_3px_color-mix(in_oklab,var(--danger)_20%,transparent)]" />
                  <span className="h-px flex-1 bg-danger" />
                </div>
              )}
            </Grid>
          </div>
        </div>
        <DragOverlay dropAnimation={{ duration: 200, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" }}>
          {dragged && <div data-testid="timeline-drag-card" className="w-56"><TaskChip task={dragged} time={preview !== undefined ? clock(preview) : undefined} dragging /></div>}
        </DragOverlay>
      </DndContext>
      <CalendarFeedsDialog open={feedsOpen} onOpenChange={setFeedsOpen} />
    </Card>
  );
}

/** How the plan fits before the chosen end of the workday, with that end editable in place. */
function LoadMeter({ load, workdayEnd, past }: { load: ReturnType<typeof dayLoad>; workdayEnd: string; past: boolean }) {
  const t = useT();
  const reduce = useReducedMotion();
  const setSettings = useStore((s) => s.setSettings);
  const over = !past && load.over > 0;
  const fill = over ? 1 : load.free > 0 ? Math.min(1, load.demand / load.free) : 0;
  return (
    <div data-testid="day-load" data-over={over || undefined} className={cn("mb-4 flex flex-col gap-x-4 gap-y-3 rounded-2xl border px-3 py-2.5 transition-colors sm:flex-row sm:flex-wrap sm:items-center", over ? "border-danger/30 bg-danger/[0.06]" : "border-hairline bg-fill/60")}>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-[13px]">
          <motion.span key={over ? "over" : "fits"} initial={reduce ? false : { opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={spring.gentle} className={cn("font-semibold", over ? "text-danger" : "text-fg")} aria-live="polite" data-testid="day-load-status">
            {past ? t("plan.pastDay") : over ? t("plan.over", { time: formatEstimate(load.over) }) : t("plan.fits", { time: formatEstimate(Math.max(0, load.free - load.demand)) })}
          </motion.span>
          <span className="tabular text-fg-muted">{t("plan.load", { need: formatEstimate(load.demand), free: formatEstimate(load.free) })}</span>
          {load.late > 0 && <span className="tabular text-warning">{t("plan.late", { time: formatEstimate(load.late) })}</span>}
          {load.unestimated > 0 && <span className="text-fg-subtle">{t("plan.unestimated", { n: load.unestimated })}</span>}
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-hairline" aria-hidden>
          <motion.div className={cn("h-full rounded-full", over ? "bg-danger" : fill > 0.85 ? "bg-warning" : "bg-accent")} initial={false} animate={{ width: `${Math.round(fill * 100)}%` }} transition={reduce ? { duration: 0 } : spring.gentle} />
        </div>
      </div>
      <label className="flex items-center justify-between gap-2 text-xs text-fg-muted">
        {t("plan.workdayEnd")}
        <TimeInput className="w-24" aria-label={t("plan.workdayEnd")} value={workdayEnd} onChange={(v) => v && setSettings({ workdayEnd: v })} />
      </label>
    </div>
  );
}

function Tray({ tasks }: { tasks: Task[] }) {
  const t = useT();
  const { setNodeRef, isOver } = useDroppable({ id: TRAY });
  return (
    <div ref={setNodeRef} data-testid="timeline-tray" className={cn("flex min-w-0 flex-col gap-2 rounded-2xl border border-dashed border-hairline-strong p-3 transition-colors lg:self-start", isOver && "border-accent bg-accent/5")}>
      <p className="flex items-center justify-between text-xs font-medium text-fg-muted">{t("today.unscheduled")}<span className="tabular text-fg-subtle">{tasks.length}</span></p>
      {tasks.length === 0 ? (
        <p className="py-2 text-sm text-fg-subtle">{t("today.unscheduledEmpty")}</p>
      ) : (
        <ul className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 lg:max-h-[26rem] lg:flex-col lg:overflow-y-auto lg:overflow-x-visible">
          {tasks.map((task) => <TrayTask key={task.id} task={task} />)}
        </ul>
      )}
      <p className="text-[11.5px] leading-snug text-fg-subtle">{t("today.dragHint")}</p>
    </div>
  );
}
