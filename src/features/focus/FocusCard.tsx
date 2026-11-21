"use client";

import { ArrowCounterClockwise, Brain, CaretDown, Coffee, LinkBreak, LinkSimple, Pause, Play, Timer } from "@/components/icons";
import { AnimatePresence, motion } from "motion/react";
import { useMemo } from "react";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from "@/components/ui/overlays";
import { Button, Card, ProgressRing, Segmented } from "@/components/ui/primitives";
import { focusTasks, suggestNext } from "@/lib/domain";
import { durationMs, FOCUS_MINUTES, FOCUS_MODES, formatClock, LONG_BREAK_EVERY, progress, remainingMs, sessionsOn, type FocusMode } from "@/lib/focus";
import { useToday } from "@/lib/hooks";
import { plural, useLocale, useT } from "@/lib/i18n";
import { spring } from "@/lib/motion";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { useFocus, useFocusClock } from "./state";

export const modeColor = (mode: FocusMode) => (mode === "focus" ? "var(--accent)" : "var(--success)");

/** Pomodoro-style timer on Today: presets, start / pause / reset, an optional linked task and today's session count. */
export function FocusCard({ className }: { className?: string }) {
  const t = useT();
  const locale = useLocale();
  const today = useToday();
  const tasks = useStore((s) => s.tasks);
  const timer = useFocus();
  const now = useFocusClock((s) => s.now);

  const left = remainingMs(timer, now);
  const { status, mode } = timer;
  const pristine = status === "idle" && left === durationMs(mode);
  const day = sessionsOn(timer, today);
  const cycle = day.sessions > 0 && day.sessions % LONG_BREAK_EVERY === 0 ? LONG_BREAK_EVERY : day.sessions % LONG_BREAK_EVERY;

  const linked = tasks.find((x) => x.id === timer.taskId && x.status !== "done");
  const top3 = useMemo(() => focusTasks(tasks, today).filter((x) => x.status !== "done"), [tasks, today]);
  const suggestions = useMemo(() => suggestNext(tasks.filter((x) => x.focus !== today), today, 5), [tasks, today]);

  const statusLabel = status === "paused" ? t("focus.status.paused") : status === "idle" ? t("focus.status.idle") : mode === "focus" ? t("focus.status.focus") : t("focus.status.break");

  return (
    <Card id="focus-timer" tabIndex={-1} className={cn("grid scroll-mt-4 grid-cols-[auto_minmax(0,1fr)] items-center gap-x-5 gap-y-4 sm:grid-cols-[auto_minmax(0,1fr)_auto]", className)} aria-label={t("focus.title")}>
      <ProgressRing value={status === "idle" ? 0 : progress(timer, now)} size={104} stroke={8} color={modeColor(mode)} label={t("focus.remaining")} className="order-1">
        <div className="text-center">
          <p role="timer" aria-live="off" className="tabular text-[22px] leading-none font-semibold tracking-tight">
            {formatClock(left)}
          </p>
          <p className="mt-1 flex items-center justify-center gap-1 text-[11px] font-medium text-fg-muted [&_svg]:size-3">
            {mode === "focus" ? <Brain /> : <Coffee />}
            {t("focus.minutes", { n: FOCUS_MINUTES[mode] })}
          </p>
        </div>
      </ProgressRing>

      <div className="order-3 col-span-2 flex min-w-0 flex-col gap-3 sm:order-2 sm:col-span-1">
        <header className="flex min-h-8 flex-wrap items-center gap-x-3 gap-y-1">
          <h2 className="flex min-w-0 items-center gap-2 text-sm font-semibold tracking-tight text-fg">
            <span className="shrink-0 text-fg-subtle [&_svg]:size-[18px]">
              <Timer />
            </span>
            <span className="truncate">{t("focus.title")}</span>
          </h2>
          <AnimatePresence mode="wait" initial={false}>
            <motion.p key={statusLabel} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.14 }} className="text-[13px] text-fg-muted">
              {statusLabel}
            </motion.p>
          </AnimatePresence>
        </header>

        <Segmented<FocusMode>
          label={t("focus.preset")}
          value={mode}
          onChange={timer.setMode}
          className="h-auto w-full flex-wrap sm:w-fit sm:flex-nowrap [&>button]:h-8 [&>button]:min-w-max sm:[&>button]:flex-none"
          options={FOCUS_MODES.map((m) => ({
            value: m,
            label: (
              <>
                {t(`focus.mode.${m}`)} <span className="tabular text-fg-subtle">{FOCUS_MINUTES[m]}</span>
              </>
            ),
          }))}
        />

        <div className="flex min-w-0 items-center gap-2 text-[13px]">
          <Menu>
            <MenuTrigger asChild>
              <button
                type="button"
                className={cn(
                  "flex h-8 max-w-full min-w-0 items-center gap-1.5 rounded-full border px-3 font-medium transition-colors [&_svg]:size-3.5 [&_svg]:shrink-0",
                  linked ? "border-transparent bg-accent-soft text-accent-text" : "border-dashed border-hairline-strong text-fg-muted hover:border-accent hover:text-accent-text",
                )}
              >
                <LinkSimple weight="bold" />
                {linked ? (
                  <>
                    <span className="shrink-0 font-normal opacity-80">{t("focus.linkedTask")}</span>
                    <span className="truncate">{linked.title}</span>
                  </>
                ) : (
                  t("focus.linkTask")
                )}
                <CaretDown weight="bold" className="opacity-60" />
              </button>
            </MenuTrigger>
            <MenuContent align="start" className="w-[min(340px,calc(100vw-40px))]">
              {top3.length > 0 && <MenuLabel>{t("today.top3")}</MenuLabel>}
              {top3.map((x) => (
                <MenuItem key={x.id} onSelect={() => timer.linkTask(x.id)}>
                  <span className={cn("size-2 shrink-0 rounded-full", x.id === linked?.id ? "bg-accent" : "bg-warning")} />
                  <span className="truncate">{x.title}</span>
                </MenuItem>
              ))}
              {suggestions.length > 0 && <MenuLabel>{t("today.suggested")}</MenuLabel>}
              {suggestions.map((x) => (
                <MenuItem key={x.id} onSelect={() => timer.linkTask(x.id)}>
                  <span className={cn("size-2 shrink-0 rounded-full", x.id === linked?.id ? "bg-accent" : "bg-fg-subtle")} />
                  <span className="truncate">{x.title}</span>
                </MenuItem>
              ))}
              {top3.length + suggestions.length === 0 && <p className="px-2.5 py-2 text-sm text-fg-muted">{t("today.noSuggestions")}</p>}
              {linked && (
                <>
                  <MenuSeparator />
                  <MenuItem onSelect={() => timer.linkTask(null)}>
                    <LinkBreak />
                    {t("focus.noTask")}
                  </MenuItem>
                </>
              )}
            </MenuContent>
          </Menu>
        </div>
      </div>

      <div className="order-2 flex min-w-0 flex-col items-start gap-3 sm:order-3 sm:items-end">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-fg-muted">
          <span className="flex items-center gap-1" role="img" aria-label={t("focus.cycle", { n: cycle, total: LONG_BREAK_EVERY })}>
            {Array.from({ length: LONG_BREAK_EVERY }, (_, i) => (
              <motion.span
                key={i}
                initial={false}
                animate={{ scale: i < cycle ? 1 : 0.8, backgroundColor: i < cycle ? "var(--accent)" : "var(--fill-strong)" }}
                transition={spring.bouncy}
                className="size-2 rounded-full"
              />
            ))}
          </span>
          <span>
            <span className="tabular font-semibold text-fg">{day.sessions}</span> {plural(locale, day.sessions, [t("focus.sessions.one"), t("focus.sessions.few"), t("focus.sessions.many")])}
            {day.minutes > 0 && <span className="tabular text-fg-subtle"> · {t("focus.minutes", { n: day.minutes })}</span>}
          </span>
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {status === "running" ? (
            <Button variant="glass" onClick={timer.pause} className="min-w-28">
              <Pause weight="fill" />
              {t("focus.pause")}
            </Button>
          ) : (
            <Button variant="primary" onClick={timer.start} className="min-w-28">
              <Play weight="fill" />
              {status === "paused" ? t("focus.resume") : t("focus.start")}
            </Button>
          )}
          <Button variant="ghost" size="icon" onClick={timer.reset} disabled={pristine} aria-label={t("focus.reset")} title={t("focus.reset")}>
            <ArrowCounterClockwise />
          </Button>
        </div>
      </div>
    </Card>
  );
}
