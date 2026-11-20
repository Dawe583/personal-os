"use client";

import { Pause, Play } from "@phosphor-icons/react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { toast } from "sonner";
import { ProgressRing } from "@/components/ui/primitives";
import { formatClock, progress, remainingMs, type Completion } from "@/lib/focus";
import { translate, useT } from "@/lib/i18n";
import { spring } from "@/lib/motion";
import { useStore } from "@/lib/store";
import { modeColor } from "./FocusCard";
import { FOCUS_KEY, useFocus, useFocusClock } from "./state";

function announce(done: Completion) {
  const { settings, tasks } = useStore.getState();
  const t = (key: Parameters<typeof translate>[1], vars?: Record<string, string | number>) => translate(settings.locale, key, vars);
  const next = done.timer.mode;
  const task = done.finished === "focus" ? tasks.find((x) => x.id === done.timer.taskId) : undefined;
  const hint = done.finished === "focus" ? t(next === "long" ? "focus.done.long" : "focus.done.short", { n: done.sessionsToday }) : t("focus.breakDone.hint");
  toast(done.finished === "focus" ? t("focus.done.title") : t("focus.breakDone.title"), {
    id: "focus-done",
    description: task ? `${task.title} · ${hint}` : hint,
    duration: 9000,
    action: { label: next === "focus" ? t("focus.startFocus") : t("focus.startBreak"), onClick: () => useFocus.getState().start() },
  });
}

/** Drives the countdown while a session runs and ends it on time. Mounted once, in the app shell. */
function useFocusTicker() {
  const running = useFocus((s) => s.status === "running");
  useEffect(() => {
    const tick = () => {
      useFocusClock.setState({ now: Date.now() });
      const done = useFocus.getState().finish();
      if (done) announce(done);
    };
    tick();
    if (!running) return;
    const id = setInterval(tick, 250);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [running]);

  // Another tab started, paused or finished the timer: follow it, so a session is never counted twice.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === FOCUS_KEY) void useFocus.persist.rehydrate();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
}

/** True while the floating timer pill is on screen. */
export function useFocusPillVisible() {
  const pathname = usePathname();
  return useFocus((s) => s.status !== "idle") && pathname !== "/";
}

/** Room at the end of a page so the last control can scroll clear of the pill above the phone dock. */
export function FocusPillSpacer() {
  return useFocusPillVisible() ? <div className="h-16 lg:hidden" aria-hidden /> : null;
}

/** Compact timer that floats over every route but Today while a session is running or paused. */
export function FocusPill() {
  useFocusTicker();
  const t = useT();
  const visible = useFocusPillVisible();
  const timer = useFocus();
  const now = useFocusClock((s) => s.now);
  const task = useStore((s) => s.tasks.find((x) => x.id === timer.taskId && x.status !== "done"));
  const clock = formatClock(remainingMs(timer, now));
  const running = timer.status === "running";

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 0, y: 14, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 14, scale: 0.94 }}
          transition={spring.snappy}
          className="glass-strong fixed right-3 bottom-[calc(var(--dock-h)+env(safe-area-inset-bottom)+22px)] z-30 flex h-12 max-w-[calc(100vw-24px)] items-center gap-1 rounded-full p-1.5 lg:right-6 lg:bottom-6"
        >
          <Link href="/" aria-label={t("focus.pill", { time: clock })} className="flex h-full min-w-0 items-center gap-2.5 rounded-full pr-2 pl-1 transition-colors hover:bg-fill">
            <ProgressRing value={progress(timer, now)} size={28} stroke={3.5} color={modeColor(timer.mode)} />
            <span className="tabular text-[15px] font-semibold tracking-tight">{clock}</span>
            <span className="hidden max-w-44 truncate text-[13px] text-fg-muted sm:inline">{task?.title ?? t(`focus.mode.${timer.mode}`)}</span>
          </Link>
          <motion.button
            type="button"
            whileTap={{ scale: 0.9 }}
            transition={spring.snappy}
            onClick={running ? timer.pause : timer.start}
            aria-label={running ? t("focus.pause") : t("focus.resume")}
            title={running ? t("focus.pause") : t("focus.resume")}
            className={running ? "grid size-9 shrink-0 place-items-center rounded-full bg-fill text-fg hover:bg-fill-strong" : "grid size-9 shrink-0 place-items-center rounded-full bg-accent text-accent-fg"}
          >
            {running ? <Pause weight="fill" className="size-4" /> : <Play weight="fill" className="size-4" />}
          </motion.button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
