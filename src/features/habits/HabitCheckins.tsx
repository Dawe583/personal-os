import { useState } from "react";
import { CalendarCheck, DotsThree, Flame, Minus, PencilSimple, Trash } from "@/components/icons";
import { Dialog, Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/overlays";
import { Button, Card, CheckCircleMark, Segmented } from "@/components/ui/primitives";
import { bestStreak, currentStreak } from "@/lib/dates";
import { formatDue, formatShortDay, formatWeekday } from "@/lib/format";
import { useLocale, useT } from "@/lib/i18n";
import type { DayKey, Habit } from "@/lib/types";
import { cn } from "@/lib/utils";
import { HabitIcon } from "./HabitIcon";
import { habitDay, type checkinsForToday } from "./checkins";

type Actions = {
  onEdit: (habit: Habit) => void;
  onDelete: (id: string) => void;
  onToggle: (id: string, day: DayKey) => void;
};

function WeekChecks({ habit, week, today, onToggle }: Pick<Actions, "onToggle"> & {
  habit: Habit; week: DayKey[]; today: DayKey;
}) {
  const locale = useLocale();
  const t = useT();
  return (
    <div className="grid grid-cols-7 px-[3px] pb-2 sm:px-3">
      {week.map((day) => {
        const state = habitDay(habit, day, today);
        const editable = state === "due" || state === "done";
        const scheduled = editable || state === "future";
        const date = formatShortDay(locale, day);
        const name = `${habit.name}, ${formatWeekday(locale, day, "long")} ${date}`;
        return (
          <button
            key={day}
            type="button"
            role="checkbox"
            aria-label={scheduled ? name : `${name}, ${t("habits.notScheduled")}`}
            aria-checked={state === "done"}
            aria-current={day === today ? "date" : undefined}
            disabled={!editable}
            onClick={() => onToggle(habit.id, day)}
            className={cn(
              "group/check tabular flex min-h-16 min-w-0 flex-col items-center justify-center gap-1.5 rounded-xl py-1.5 text-fg-muted focus-visible:-outline-offset-2",
              editable && "hover:bg-fill",
              day === today && "bg-accent-soft text-accent-text",
            )}
          >
            <span className="text-[11px] leading-none font-medium capitalize">{formatWeekday(locale, day)}</span>
            <span className={cn("text-xs leading-none", day === today && "font-bold underline underline-offset-2")}>{Number(day.slice(-2))}</span>
            {scheduled ? (
              <span className={cn(state === "future" && "opacity-40")}>
                <CheckCircleMark checked={state === "done"} color={habit.color} size={22} />
              </span>
            ) : <Minus aria-hidden className="size-[22px] p-1 text-fg-subtle" />}
          </button>
        );
      })}
    </div>
  );
}

function HabitSummary({ habit, today, next }: { habit: Habit; today: DayKey; next?: DayKey | null }) {
  const t = useT();
  const locale = useLocale();
  const streak = currentStreak(habit, today);
  return (
    <>
      <span className="grid size-9 shrink-0 place-items-center rounded-xl" style={{ color: habit.color, background: `color-mix(in oklab, ${habit.color} 12%, transparent)` }}>
        <HabitIcon value={habit.emoji} />
      </span>
      <span className="min-w-0 flex-1 text-left">
        <span className="block text-[14.5px] leading-snug font-medium wrap-anywhere">{habit.name}</span>
        <span className="tabular mt-1 flex items-center gap-1 text-xs leading-snug text-fg-muted">
          {next === undefined ? (
            <>
              <Flame aria-hidden weight={streak > 0 ? "fill" : undefined} className={cn("size-3.5 shrink-0", streak > 0 && "text-warning")} />
              <span>{t("habits.streak", { n: streak })} · {t("habits.best", { n: bestStreak(habit) })}</span>
            </>
          ) : next ? t("habits.next", { date: formatDue(locale, next, today) }) : t("habits.notScheduled")}
        </span>
      </span>
    </>
  );
}

export function HabitCheckins({ habits, plan, today, week, onEdit, onDelete, onToggle }: Actions & {
  habits: Habit[]; plan: ReturnType<typeof checkinsForToday>; today: DayKey; week: DayKey[];
}) {
  const t = useT();
  const locale = useLocale();
  const [view, setView] = useState<"today" | "week">("today");
  const [deleting, setDeleting] = useState<string | null>(null);
  const pending = habits.find((habit) => habit.id === deleting);
  const weekly = view === "week";

  function row(habit: Habit, next?: DayKey | null) {
    const checked = habit.log.includes(today);
    const summary = <HabitSummary habit={habit} today={today} next={next} />;
    return (
      <div key={habit.id} role="group" aria-label={habit.name} className="border-t border-hairline">
        <div className="flex items-center gap-1 px-2 py-1.5 sm:px-3">
          {!weekly && next === undefined ? (
            <button
              type="button"
              role="checkbox"
              aria-checked={checked}
              aria-label={habit.name}
              onClick={() => onToggle(habit.id, today)}
              className={cn(
                "group/check flex min-h-14 min-w-0 flex-1 items-center gap-2.5 rounded-xl px-2 py-2 transition-colors sm:gap-3",
                checked ? "bg-success/10" : "hover:bg-fill",
              )}
            >
              {summary}
              <CheckCircleMark checked={checked} color={habit.color} size={26} />
            </button>
          ) : <div className="flex min-h-14 min-w-0 flex-1 items-center gap-2.5 px-2 py-2 sm:gap-3">{summary}</div>}
          <Menu>
            <MenuTrigger asChild>
              <Button variant="ghost" size="icon" aria-label={t("common.more")}><DotsThree /></Button>
            </MenuTrigger>
            <MenuContent align="end">
              <MenuItem onSelect={() => onEdit(habit)}><PencilSimple />{t("common.edit")}</MenuItem>
              <MenuItem danger onSelect={() => setDeleting(habit.id)}><Trash />{t("common.delete")}</MenuItem>
            </MenuContent>
          </Menu>
        </div>
        {weekly && <WeekChecks habit={habit} today={today} week={week} onToggle={onToggle} />}
      </div>
    );
  }

  return (
    <Card className="self-start p-0">
      <header className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-5">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <CalendarCheck aria-hidden className="size-5 text-accent-text" />
          {weekly ? `${formatShortDay(locale, week[0])} – ${formatShortDay(locale, week[6])}` : (
            <span className="first-letter:uppercase">{formatWeekday(locale, today, "long")}, {formatShortDay(locale, today)}</span>
          )}
        </h2>
        <Segmented
          className="h-12 max-sm:w-full"
          label={t("habits.checkinView")}
          value={view}
          onChange={setView}
          options={[{ value: "today", label: t("nav.today") }, { value: "week", label: t("habits.thisWeek") }]}
        />
      </header>
      {weekly ? habits.map((habit) => row(habit)) : (
        <>
          {plan.scheduled.map((habit) => row(habit))}
          {plan.rest.length > 0 && (
            <>
              <h3 className="border-t border-hairline bg-fill px-4 py-2 text-xs font-medium text-fg-muted sm:px-5">{t("habits.rest")}</h3>
              {plan.rest.map(({ habit, next }) => row(habit, next))}
            </>
          )}
        </>
      )}
      {pending && (
        <Dialog
          open
          onOpenChange={(open) => { if (!open) setDeleting(null); }}
          title={t("habits.deleteTitle")}
          description={t("habits.deleteHistory", { name: pending.name })}
        >
          <div className="flex flex-wrap justify-end gap-2">
            <Button onClick={() => setDeleting(null)}>{t("common.cancel")}</Button>
            <Button variant="danger" onClick={() => { onDelete(pending.id); setDeleting(null); }}>{t("common.delete")}</Button>
          </div>
        </Dialog>
      )}
    </Card>
  );
}
