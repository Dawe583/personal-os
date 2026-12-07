"use client";

import { CalendarBlank, CalendarClock, CalendarDots, CaretLeft, CaretRight, CheckSquareOffset, IdCard, PiggyBank, ReceiptText, Repeat, Target } from "@/components/icons";
import { motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Page } from "@/components/shell/Page";
import { Badge, Button, Card, EmptyState } from "@/components/ui/primitives";
import { addMonths, monthGrid, monthOf, moveDay, type MonthKey } from "@/lib/calendar";
import { feedEventsBetween, refreshCalendarFeeds, useCalendarFeeds, type CalendarFeed } from "@/lib/calendar-feeds";
import { addDays, addMonthsClamped, dayKey, fromDayKey } from "@/lib/dates";
import { formatDayMonth, formatLongDate, formatMonth, formatNumber, formatWeekday } from "@/lib/format";
import { plural, useLocale, useT } from "@/lib/i18n";
import { spring } from "@/lib/motion";
import { useStore } from "@/lib/store";
import { useUI } from "@/lib/ui";
import { useFxRates } from "@/features/finance/fx";
import { latestReliableNetWorth } from "@/features/finance/netWorth";
import { useNetWorth } from "@/features/finance/useNetWorth";
import type { DayKey } from "@/lib/types";
import { compareUnifiedEvents, resolveUnifiedGoalProgress, unifiedCalendarEvents, type UnifiedCalendarEvent, type UnifiedEventKind } from "@/lib/unified-calendar";
import { cn } from "@/lib/utils";

const MAX_CHIPS = 2;
const MAX_DOTS = 3;

const KIND_META: Record<UnifiedEventKind, { icon: ReactNode; color: string }> = {
  task: { icon: <CheckSquareOffset weight="duotone" />, color: "#0a84ff" },
  meeting: { icon: <CalendarClock weight="duotone" />, color: "#bf5af2" },
  habit: { icon: <Repeat weight="duotone" />, color: "#30d158" },
  invoice: { icon: <ReceiptText weight="duotone" />, color: "#ff9f0a" },
  subscription: { icon: <PiggyBank weight="duotone" />, color: "#ff6482" },
  document: { icon: <IdCard weight="duotone" />, color: "#64d2ff" },
  goal: { icon: <Target weight="duotone" />, color: "#ffd60a" },
  feed: { icon: <CalendarDots weight="duotone" />, color: "#8e8e93" },
};

const GRID_PRIORITY: Record<UnifiedEventKind, number> = {
  meeting: 0,
  task: 1,
  invoice: 2,
  subscription: 3,
  document: 4,
  goal: 5,
  feed: 6,
  habit: 7,
};

const prioritySort = (a: UnifiedCalendarEvent, b: UnifiedCalendarEvent) =>
  GRID_PRIORITY[a.kind] - GRID_PRIORITY[b.kind]
  || (a.time ?? "99:99").localeCompare(b.time ?? "99:99")
  || a.title.localeCompare(b.title);

const agendaSort = (a: UnifiedCalendarEvent, b: UnifiedCalendarEvent) =>
  (a.time ? 0 : 1) - (b.time ? 0 : 1)
  || (a.time ?? "").localeCompare(b.time ?? "")
  || prioritySort(a, b);

const eventColor = (event: UnifiedCalendarEvent) => event.color ?? KIND_META[event.kind].color;

function visibleDay(date: Date) {
  return dayKey(date);
}

/** Expand one feed occurrence onto every visible day it overlaps; all-day end times are exclusive. */
function feedCalendarEvents(feeds: CalendarFeed[], from: DayKey, to: DayKey): UnifiedCalendarEvent[] {
  const feedNames = new Map(feeds.map((feed) => [feed.id, feed.name]));
  const fromMs = fromDayKey(from).getTime();
  const toMs = fromDayKey(addDays(to, 1)).getTime();
  const events: UnifiedCalendarEvent[] = [];
  for (const occurrence of feedEventsBetween(feeds, fromMs, toMs)) {
    const first = visibleDay(new Date(occurrence.start));
    const endMs = occurrence.end === occurrence.start ? occurrence.start + 1 : occurrence.end;
    const last = visibleDay(new Date(endMs - 1));
    for (let date = first < from ? from : first; date <= last && date <= to; date = addDays(date, 1)) {
      events.push({
        id: `feed:${occurrence.feedId}:${occurrence.uid}:${date}:${occurrence.start}`,
        sourceId: occurrence.uid,
        kind: "feed",
        date,
        time: occurrence.allDay || date !== first ? undefined : `${String(new Date(occurrence.start).getHours()).padStart(2, "0")}:${String(new Date(occurrence.start).getMinutes()).padStart(2, "0")}`,
        title: occurrence.title,
        detail: occurrence.location ?? feedNames.get(occurrence.feedId),
        href: "/settings",
        color: occurrence.color,
      });
    }
  }
  return events;
}

function isAttentionEvent(event: UnifiedCalendarEvent, day: DayKey, today: DayKey) {
  return day < today && ["task", "invoice", "document", "goal"].includes(event.kind) && !event.done && !event.cancelled;
}

function DayCell({
  day,
  events,
  today,
  selected,
  outside,
  label,
  onSelect,
}: {
  day: DayKey;
  events: UnifiedCalendarEvent[];
  today: DayKey;
  selected: boolean;
  outside: boolean;
  label: string;
  onSelect: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  const isToday = day === today;
  const attention = events.some((event) => isAttentionEvent(event, day, today));
  const habits = events.filter((event) => event.kind === "habit");
  const chips = events.filter((event) => event.kind !== "habit").sort(prioritySort).map((event) => ({ key: event.id, title: event.title, color: eventColor(event), time: event.time, dimmed: event.done || event.cancelled, danger: isAttentionEvent(event, day, today), subtle: false, count: 1 }));
  if (habits.length > 0) {
    const habitWord = plural(locale, habits.length, [t("unified.habitCount.one"), t("unified.habitCount.few"), t("unified.habitCount.many")]);
    chips.push({ key: `habits:${day}`, title: `${habits.length} ${habitWord}`, color: KIND_META.habit.color, time: undefined, dimmed: false, danger: false, subtle: true, count: habits.length });
  }
  const hiddenCount = chips.slice(MAX_CHIPS).reduce((sum, chip) => sum + chip.count, 0);
  return (
    <div role="gridcell" aria-selected={selected} className="min-w-0">
      <button
        type="button"
        data-day={day}
        tabIndex={selected ? 0 : -1}
        aria-label={label}
        aria-current={isToday ? "date" : undefined}
        onClick={onSelect}
        className={cn(
          "relative flex h-full min-h-[54px] w-full flex-col items-center gap-1 rounded-[14px] border border-transparent p-1 text-left transition-colors sm:min-h-[96px] sm:items-stretch sm:p-1.5",
          selected ? "border-accent/45 bg-accent-soft" : "hover:bg-fill",
          outside && !selected && "opacity-45",
        )}
      >
        <span className={cn(
          "tabular grid size-6 shrink-0 place-items-center rounded-full text-xs font-medium",
          isToday ? "bg-accent font-semibold text-accent-fg" : attention ? "bg-danger/12 font-semibold text-danger" : "text-fg",
        )}>
          {Number(day.slice(8))}
        </span>

        <span className="hidden min-w-0 flex-col gap-0.5 sm:flex">
          {chips.slice(0, MAX_CHIPS).map((chip) => (
            <span key={chip.key} className={cn("flex h-[19px] items-center gap-1.5 rounded-md px-1.5 text-[11px] leading-none", chip.subtle ? "bg-transparent text-fg-subtle" : chip.danger ? "bg-danger/10 text-danger" : "bg-fill text-fg", chip.dimmed && "text-fg-subtle line-through")}>
              <span className="size-1.5 shrink-0 rounded-full" style={{ background: chip.color }} />
              {chip.time && <span className="tabular shrink-0 text-[10px] text-fg-subtle">{chip.time}</span>}
              <span className="min-w-0 flex-1 truncate">{chip.title}</span>
            </span>
          ))}
          {hiddenCount > 0 && <span className="tabular px-1.5 text-[11px] font-medium text-fg-muted">+{hiddenCount}</span>}
        </span>

        <span className="flex h-1.5 items-center gap-[3px] sm:hidden" aria-hidden>
          {chips.slice(0, MAX_DOTS).map((chip) => (
            <span key={chip.key} className={cn("size-1.5 rounded-full", (chip.dimmed || chip.subtle) && "opacity-45")} style={{ background: chip.color }} />
          ))}
          {chips.length > MAX_DOTS && <span className="size-1 rounded-full bg-fg-subtle" />}
        </span>
      </button>
    </div>
  );
}

function EventRow({ event, onOpen }: { event: UnifiedCalendarEvent; onOpen: () => void }) {
  const t = useT();
  const locale = useLocale();
  const meta = KIND_META[event.kind];
  const amount = event.amount !== undefined && event.currency ? formatNumber(locale, event.amount, { style: "currency", currency: event.currency }) : undefined;
  return (
    <motion.li initial={{ opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} transition={spring.gentle}>
      <button type="button" onClick={onOpen} className="group flex w-full items-start gap-3 rounded-2xl border border-transparent px-2.5 py-2.5 text-left transition-colors hover:border-hairline hover:bg-fill/60">
        <span aria-hidden className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl [&_svg]:size-[18px]" style={{ color: eventColor(event), background: `color-mix(in oklab, ${eventColor(event)} 14%, transparent)` }}>
          {meta.icon}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-baseline gap-2">
            {event.time && <span className="tabular shrink-0 text-xs font-semibold text-fg-muted">{event.time}</span>}
            <span className={cn("min-w-0 flex-1 truncate text-sm font-medium text-fg", (event.done || event.cancelled) && "text-fg-subtle line-through")}>{event.title}</span>
            {amount && <span className="tabular shrink-0 text-xs font-medium text-fg-muted">{amount}</span>}
          </span>
          <span className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-fg-subtle">
            <span>{t(`unified.kind.${event.kind}`)}</span>
            {event.detail && <><span aria-hidden>·</span><span className="min-w-0 truncate">{event.detail}</span></>}
          </span>
        </span>
      </button>
    </motion.li>
  );
}

/** `/calendar`: one read-only month command surface across internal deadlines and subscribed calendars. */
function UnifiedCalendarContent({ netWorth, fxRates }: { netWorth: number | null; fxRates?: Record<string, number> }) {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const tasks = useStore((s) => s.tasks);
  const meetings = useStore((s) => s.meetings);
  const habits = useStore((s) => s.habits);
  const invoices = useStore((s) => s.invoices);
  const subscriptions = useStore((s) => s.budget.subscriptions);
  const documents = useStore((s) => s.documents);
  const goals = useStore((s) => s.goals);
  const budget = useStore((s) => s.budget);
  const weekStartsOn = useStore((s) => s.settings.weekStartsOn);
  const feeds = useCalendarFeeds((s) => s.feeds);

  const today = dayKey();
  const [selected, setSelected] = useState<DayKey>(today);
  const [month, setMonth] = useState<MonthKey>(() => monthOf(today));
  const [direction, setDirection] = useState(0);
  const [hiddenKinds, setHiddenKinds] = useState<UnifiedEventKind[]>(["habit"]);
  const grid = useRef<HTMLDivElement>(null);
  const focusAfterMove = useRef(false);

  useEffect(() => { void refreshCalendarFeeds(); }, []);

  const days = useMemo(() => monthGrid(month, weekStartsOn), [month, weekStartsOn]);
  const from = days[0];
  const to = days[days.length - 1];
  const calendarGoals = useMemo(() => resolveUnifiedGoalProgress(goals, budget, netWorth, today, fxRates), [goals, budget, netWorth, today, fxRates]);
  const allEvents = useMemo(() => {
    const internal = unifiedCalendarEvents({ tasks, meetings, habits, invoices, subscriptions, documents, goals: calendarGoals }, from, to);
    return [...internal, ...feedCalendarEvents(feeds, from, to)].sort(compareUnifiedEvents);
  }, [tasks, meetings, habits, invoices, subscriptions, documents, calendarGoals, feeds, from, to]);
  const events = useMemo(() => allEvents.filter((event) => !hiddenKinds.includes(event.kind)), [allEvents, hiddenKinds]);
  const byDay = useMemo(() => {
    const map = new Map<DayKey, UnifiedCalendarEvent[]>();
    for (const event of events) map.set(event.date, [...(map.get(event.date) ?? []), event]);
    return map;
  }, [events]);
  const selectedEvents = useMemo(() => [...(byDay.get(selected) ?? [])].sort(agendaSort), [byDay, selected]);
  const attention = selectedEvents.some((event) => isAttentionEvent(event, selected, today));
  const eventWord = (n: number) => plural(locale, n, [t("unified.events.one"), t("unified.events.few"), t("unified.events.many")]);

  const select = (day: DayKey) => {
    const next = monthOf(day);
    if (next !== month) {
      setDirection(next > month ? 1 : -1);
      setMonth(next);
    }
    setSelected(day);
  };
  const turn = (n: number) => {
    setDirection(n);
    setMonth((m) => addMonths(m, n));
    setSelected((day) => addMonthsClamped(day, n));
  };
  const toggleKind = (kind: UnifiedEventKind) => setHiddenKinds((hidden) => hidden.includes(kind) ? hidden.filter((x) => x !== kind) : [...hidden, kind]);
  const openEvent = (event: UnifiedCalendarEvent) => {
    if (event.kind === "task") {
      useUI.getState().openTask(event.sourceId);
      return;
    }
    router.push(event.href);
  };

  useEffect(() => {
    if (!focusAfterMove.current) return;
    focusAfterMove.current = false;
    grid.current?.querySelector<HTMLButtonElement>(`[data-day="${selected}"]`)?.focus();
  }, [selected]);

  return (
    <Page title={t("nav.calendar")} subtitle={t("unified.subtitle")}>
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Card strong className="p-3 sm:p-5" data-testid="unified-calendar">
          <header className="mb-3 flex flex-wrap items-center gap-2 px-1">
            <h2 className="w-full min-w-0 text-lg font-semibold tracking-tight sm:w-auto sm:flex-1" aria-live="polite">{formatMonth(locale, month)}</h2>
            <Button size="sm" onClick={() => select(today)} disabled={selected === today && month === monthOf(today)}>{t("calendar.today")}</Button>
            <Button variant="ghost" size="icon-sm" onClick={() => turn(-1)} aria-label={t("calendar.prev")} title={t("calendar.prev")}><CaretLeft weight="bold" /></Button>
            <Button variant="ghost" size="icon-sm" onClick={() => turn(1)} aria-label={t("calendar.next")} title={t("calendar.next")}><CaretRight weight="bold" /></Button>
          </header>

          <div className="mb-4 flex gap-1.5 overflow-x-auto px-1 pb-1" data-testid="calendar-kind-filter" aria-label={t("unified.filter")}>
            {(Object.keys(KIND_META) as UnifiedEventKind[]).map((kind) => {
              const hidden = hiddenKinds.includes(kind);
              const count = allEvents.filter((event) => event.kind === kind).length;
              if (!count && kind === "feed") return null;
              return (
                <button key={kind} type="button" aria-pressed={!hidden} onClick={() => toggleKind(kind)} className={cn("flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs font-medium transition-colors", hidden ? "border-hairline text-fg-subtle opacity-60" : "border-hairline bg-fill text-fg hover:bg-fill-strong")}>
                  <span className="size-2 rounded-full" style={{ background: KIND_META[kind].color }} />
                  {t(`unified.kind.${kind}`)}
                  <span className="tabular text-fg-subtle">{count}</span>
                </button>
              );
            })}
          </div>

          <div
            ref={grid}
            role="grid"
            aria-label={t("unified.grid")}
            onKeyDown={(event) => {
              if (event.metaKey || event.ctrlKey || event.altKey) return;
              const next = moveDay(selected, event.key, weekStartsOn);
              if (!next) return;
              event.preventDefault();
              focusAfterMove.current = true;
              select(next);
            }}
          >
            <div role="row" className="mb-1 grid grid-cols-7 gap-1">
              {days.slice(0, 7).map((day) => (
                <span key={day} role="columnheader" aria-label={formatWeekday(locale, day, "long")} className={cn("py-1 text-center text-[11px] font-semibold tracking-wide uppercase", [0, 6].includes(fromDayKey(day).getDay()) ? "text-fg-subtle" : "text-fg-muted")}>
                  {formatWeekday(locale, day)}
                </span>
              ))}
            </div>
            <motion.div key={month} initial={{ opacity: 0, x: direction * 18 }} animate={{ opacity: 1, x: 0 }} transition={spring.gentle} className="flex flex-col gap-1">
              {Array.from({ length: days.length / 7 }, (_, week) => (
                <div key={days[week * 7]} role="row" className="grid grid-cols-7 gap-1">
                  {days.slice(week * 7, week * 7 + 7).map((day) => {
                    const list = byDay.get(day) ?? [];
                    const label = [formatLongDate(locale, fromDayKey(day)), list.length > 0 && `${list.length} ${eventWord(list.length)}`].filter(Boolean).join(", ");
                    return <DayCell key={day} day={day} events={list} today={today} selected={day === selected} outside={monthOf(day) !== month} label={label} onSelect={() => select(day)} />;
                  })}
                </div>
              ))}
            </motion.div>
          </div>
        </Card>

        <Card data-testid="calendar-day-detail" className="px-2.5 sm:px-4" aria-live="polite">
          <header className="mb-2 flex min-h-8 items-center justify-between gap-3 px-2.5">
            <h2 className="min-w-0 flex-1 text-[15px] font-semibold tracking-tight">{formatLongDate(locale, fromDayKey(selected))}</h2>
            {attention ? <Badge className="shrink-0 bg-danger/10 text-danger">{t("calendar.overdue")}</Badge> : selected === today ? <Badge className="shrink-0 bg-accent-soft text-accent-text">{t("calendar.today")}</Badge> : null}
          </header>
          <motion.div key={selected} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={spring.gentle}>
            {selectedEvents.length === 0 ? (
              <EmptyState icon={<CalendarBlank weight="duotone" />} title={t("unified.empty")} hint={t("unified.emptyHint", { date: formatDayMonth(locale, selected) })} className="py-7" />
            ) : (
              <ul className="flex flex-col gap-1 pb-1" data-testid="calendar-event-list">
                {selectedEvents.map((event) => <EventRow key={event.id} event={event} onOpen={() => openEvent(event)} />)}
              </ul>
            )}
          </motion.div>
        </Card>
      </div>
    </Page>
  );
}

function UnifiedCalendarWithNetWorth() {
  const { result, fx } = useNetWorth();
  return <UnifiedCalendarContent netWorth={latestReliableNetWorth(result)} fxRates={fx.rates} />;
}

function UnifiedCalendarWithoutNetWorth() {
  const { rates } = useFxRates();
  return <UnifiedCalendarContent netWorth={null} fxRates={rates} />;
}

/** Reads net worth only when a goal actually uses it; account/category goals resolve without the market ledger. */
export function UnifiedCalendarView() {
  const needsNetWorth = useStore((s) => s.goals.some((goal) => goal.source?.kind === "netWorth"));
  const needsAccountRates = useStore((s) => s.goals.some((goal) => goal.source?.kind === "account" && (s.budget.accounts?.find((account) => account.id === goal.source?.refId)?.currency ?? s.budget.currency) !== s.budget.currency));
  if (needsNetWorth) return <UnifiedCalendarWithNetWorth />;
  return needsAccountRates ? <UnifiedCalendarWithoutNetWorth /> : <UnifiedCalendarContent netWorth={null} />;
}
