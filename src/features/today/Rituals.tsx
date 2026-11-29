"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ArrowBendUpRight, ArrowRight, Check, Hourglass, Moon, SunHorizon } from "@/components/icons";
import { ShellLink } from "@/components/shell/ShellLink";
import { Dialog } from "@/components/ui/overlays";
import { Button, CheckCircleMark, Field, Textarea } from "@/components/ui/primitives";
import { useFocus } from "@/features/focus/state";
import { addDays, dayKey } from "@/lib/dates";
import { focusTasks, MAX_FOCUS, suggestNext, unfinishedToday } from "@/lib/domain";
import { useLocale, useT } from "@/lib/i18n";
import { rise, spring, stagger } from "@/lib/motion";
import { ESTIMATE_PRESETS, formatEstimate, suggestEstimate } from "@/lib/planning";
import { navigateOffline } from "@/lib/pwa";
import { useStore } from "@/lib/store";
import type { DayKey, Task } from "@/lib/types";
import { useUI } from "@/lib/ui";
import { cn } from "@/lib/utils";
import { reflectionDraft, reviewSnapshot, reviewTag, shutdownSection, withShutdown } from "./reflection";
import { useRadarItems } from "./SmartRadar";
import { taskLength } from "./timeline";

type Ritual = "morning" | "evening";

/** Morning plan and Evening shutdown: two short guided rituals that bracket the day. */
export function Rituals({ today }: { today: DayKey }) {
  const t = useT();
  const reduce = useReducedMotion();
  const plannedOn = useStore((s) => s.settings.plannedOn);
  const shutdownOn = useStore((s) => s.settings.shutdownOn);
  const [open, setOpen] = useState<Ritual | null>(null);
  const evening = new Date().getHours() >= 15;
  const rituals = [
    { id: "morning" as const, icon: <SunHorizon weight="duotone" />, title: t("ritual.morning"), hint: t("ritual.morningHint"), done: plannedOn === today, due: !evening },
    { id: "evening" as const, icon: <Moon weight="duotone" />, title: t("ritual.evening"), hint: t("ritual.eveningHint"), done: shutdownOn === today, due: evening },
  ];
  return (
    <>
      <motion.div variants={stagger} initial={reduce ? false : "hidden"} animate="show" className="grid gap-3 sm:grid-cols-2 lg:col-span-12" data-testid="rituals">
        {rituals.map((r) => (
          <motion.button
            key={r.id}
            type="button"
            variants={rise}
            whileTap={{ scale: 0.98 }}
            transition={spring.snappy}
            data-testid={`ritual-${r.id}`}
            data-done={r.done || undefined}
            onClick={() => setOpen(r.id)}
            className={cn(
              "group glass relative flex items-center gap-3 overflow-hidden rounded-[22px] border px-4 py-3.5 text-left outline-none transition-[border-color,box-shadow] focus-visible:ring-2 focus-visible:ring-accent",
              r.due && !r.done ? "border-accent/35 shadow-[0_0_0_4px_color-mix(in_oklab,var(--accent)_8%,transparent)]" : "border-hairline",
            )}
          >
            <span className={cn("grid size-10 shrink-0 place-items-center rounded-2xl [&_svg]:size-5", r.id === "morning" ? "bg-warning/12 text-warning" : "bg-accent/12 text-accent-text")}>{r.icon}</span>
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-semibold tracking-tight">{r.title}</span>
              <span className="block truncate text-[12.5px] text-fg-muted">{r.done ? t("ritual.doneLabel") : r.hint}</span>
            </span>
            {r.done ? <CheckCircleMark checked size={22} /> : <ArrowRight className="size-4 shrink-0 text-fg-subtle transition-transform group-hover:translate-x-0.5" />}
          </motion.button>
        ))}
      </motion.div>
      <MorningPlan open={open === "morning"} onOpenChange={(o) => setOpen(o ? "morning" : null)} today={today} />
      <EveningShutdown open={open === "evening"} onOpenChange={(o) => setOpen(o ? "evening" : null)} today={today} />
    </>
  );
}

function Step({ n, title, aside, children }: { n: number; title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <motion.section variants={rise} className="flex flex-col gap-2.5">
      <h3 className="flex items-center gap-2 text-[13px] font-semibold text-fg">
        <span className="tabular grid size-5 place-items-center rounded-full bg-fill text-[11px] text-fg-muted">{n}</span>
        <span className="flex-1">{title}</span>
        {aside}
      </h3>
      {children}
    </motion.section>
  );
}

/** Preset estimates with the history-based suggestion marked; picking the current value clears it. */
function EstimatePicker({ task, suggestion }: { task: Task; suggestion?: number }) {
  const t = useT();
  const presets = suggestion && !(ESTIMATE_PRESETS as readonly number[]).includes(suggestion) ? [...ESTIMATE_PRESETS, suggestion].sort((a, b) => a - b) : ESTIMATE_PRESETS;
  return (
    <div role="group" aria-label={t("plan.estimate")} className="flex flex-wrap items-center gap-1">
      {presets.map((m) => {
        const active = task.estimateMin === m;
        return (
          <button
            key={m}
            type="button"
            aria-pressed={active}
            title={m === suggestion ? t("plan.suggested") : undefined}
            onClick={() => useStore.getState().updateTask(task.id, { estimateMin: active ? undefined : m })}
            className={cn("tabular relative rounded-lg px-2 py-1 text-[11.5px] font-medium transition-colors", active ? "bg-accent text-accent-fg" : "bg-fill text-fg-muted hover:text-fg", m === suggestion && !active && "ring-1 ring-accent/50 ring-inset")}
          >
            {formatEstimate(m)}
            {m === suggestion && <span className="absolute -top-1 -right-1 size-2 rounded-full bg-accent" aria-hidden />}
          </button>
        );
      })}
    </div>
  );
}

function MorningPlan({ open, onOpenChange, today }: { open: boolean; onOpenChange: (open: boolean) => void; today: DayKey }) {
  const t = useT();
  const tasks = useStore((s) => s.tasks);
  const entries = useStore((s) => s.timeEntries);
  const focusMinutes = useFocus((s) => s.taskMinutes);
  const radarNow = useRadarItems(today).filter((item) => item.urgency === "now");
  const focus = useMemo(() => focusTasks(tasks, today), [tasks, today]);
  const candidates = useMemo(() => suggestNext(tasks.filter((x) => x.focus !== today), today, 5), [tasks, today]);
  const planned = focus.reduce((sum, task) => sum + taskLength(task), 0);

  const toggle = (task: Task) => {
    if (!useStore.getState().toggleFocus(task.id)) toast(t("today.focusFull"));
    else if (task.focus !== today && task.estimateMin === undefined) {
      const suggestion = suggestEstimate(task, tasks, entries, focusMinutes);
      if (suggestion) useStore.getState().updateTask(task.id, { estimateMin: suggestion });
    }
  };
  const finish = () => {
    useStore.getState().setSettings({ plannedOn: today });
    onOpenChange(false);
    toast(t("ritual.morningSaved"), { description: t("ritual.morningSavedHint") });
    requestAnimationFrame(() => document.querySelector("[data-testid=day-timeline]")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={t("ritual.morning")} description={t("ritual.morningIntro")} className="sm:max-w-xl">
      <motion.div variants={stagger} initial="hidden" animate="show" className="flex flex-col gap-6" data-testid="morning-plan">
        <Step n={1} title={t("ritual.pickTop3")} aside={<span className="tabular text-xs text-fg-subtle">{focus.length}/{MAX_FOCUS}</span>}>
          <ul className="flex flex-col gap-1.5">
            <AnimatePresence initial={false}>
              {focus.map((task) => (
                <motion.li key={task.id} layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97 }} transition={spring.gentle} className="flex flex-col gap-2 rounded-2xl border border-accent/25 bg-accent/[0.05] p-2.5" data-testid="morning-top3">
                  <span className="flex items-center gap-2">
                    <button type="button" onClick={() => toggle(task)} aria-label={t("today.unfocus")}><CheckCircleMark checked /></button>
                    <span className="min-w-0 flex-1 truncate text-[14px] font-medium">{task.title}</span>
                  </span>
                  <EstimatePicker task={task} suggestion={suggestEstimate(task, tasks, entries, focusMinutes)} />
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
          {focus.length < MAX_FOCUS && candidates.length > 0 && (
            <ul className="flex flex-col">
              {candidates.map((task) => (
                <li key={task.id}>
                  <button type="button" onClick={() => toggle(task)} className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-[14px] transition-colors hover:bg-fill" data-testid="morning-candidate">
                    <CheckCircleMark checked={false} />
                    <span className="min-w-0 flex-1 truncate">{task.title}</span>
                    {task.estimateMin && <span className="tabular text-xs text-fg-subtle">{formatEstimate(task.estimateMin)}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {focus.length === 0 && candidates.length === 0 && <p className="text-sm text-fg-subtle">{t("ritual.nothingOpen")}</p>}
        </Step>

        <Step n={2} title={t("ritual.radarNow")} aside={<span className="tabular text-xs text-fg-subtle">{radarNow.length}</span>}>
          {radarNow.length === 0 ? (
            <p className="flex items-center gap-2 text-sm text-fg-subtle"><Check className="size-4 text-success" />{t("ritual.radarClear")}</p>
          ) : (
            <ul className="flex flex-col gap-1" data-testid="morning-radar">
              {radarNow.slice(0, 5).map((item) => (
                <li key={item.id}>
                  <ShellLink href={item.href} onClick={() => onOpenChange(false)} className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-[14px] transition-colors hover:bg-fill">
                    <span className="size-2 shrink-0 rounded-full bg-danger" aria-hidden />
                    <span className="min-w-0 flex-1 truncate">{item.titleKey ? t(item.titleKey) : item.title}</span>
                    <ArrowRight className="size-3.5 text-fg-subtle" />
                  </ShellLink>
                </li>
              ))}
            </ul>
          )}
        </Step>

        <motion.div variants={rise} className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-4">
          <span className="tabular flex items-center gap-1.5 text-[13px] text-fg-muted"><Hourglass className="size-4" />{t("ritual.planned", { time: formatEstimate(planned) })}</span>
          <Button variant="primary" onClick={finish} data-testid="morning-finish">{t("ritual.toTimeline")}<ArrowRight /></Button>
        </motion.div>
      </motion.div>
    </Dialog>
  );
}

function EveningShutdown({ open, onOpenChange, today }: { open: boolean; onOpenChange: (open: boolean) => void; today: DayKey }) {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const tasks = useStore((s) => s.tasks);
  const done = useMemo(() => tasks.filter((x) => x.completedAt && dayKey(new Date(x.completedAt)) === today), [tasks, today]);
  const open_ = useMemo(() => [...new Map([...unfinishedToday(tasks, today), ...focusTasks(tasks, today).filter((x) => x.status !== "done")].map((x) => [x.id, x])).values()], [tasks, today]);
  const [skip, setSkip] = useState<Set<string>>(new Set());
  const [win, setWin] = useState("");
  const [next, setNext] = useState("");
  const tomorrow = addDays(today, 1);

  const save = () => {
    const store = useStore.getState();
    const carried = open_.filter((task) => !skip.has(task.id));
    for (const task of carried) store.updateTask(task.id, { due: tomorrow, time: undefined, focus: undefined });
    const section = shutdownSection(today, { done: done.map((x) => x.title), carried: carried.map((x) => x.title), win, next }, locale);
    const existing = store.notes.find((note) => note.tags.includes(reviewTag(today)));
    const note = existing ?? store.addNote(reflectionDraft(reviewSnapshot(store.tasks, store.habits, useFocus.getState().log, today), locale));
    store.updateNote(note.id, { body: withShutdown(note.body, section) });
    store.setSettings({ shutdownOn: today });
    onOpenChange(false);
    setWin(""); setNext(""); setSkip(new Set());
    toast(t("ritual.shutdownSaved"), {
      description: carried.length ? t("ritual.carriedCount", { n: carried.length }) : undefined,
      action: {
        label: t("ritual.openReflection"),
        onClick: () => {
          useUI.getState().openNote(note.id);
          const url = `/notes#note=${encodeURIComponent(note.id)}`;
          if (!navigateOffline(url)) router.push(url);
        },
      },
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={t("ritual.evening")} description={t("ritual.eveningIntro")} className="sm:max-w-xl">
      <motion.div variants={stagger} initial="hidden" animate="show" className="flex flex-col gap-6" data-testid="evening-shutdown">
        <Step n={1} title={t("ritual.doneToday")} aside={<span className="tabular text-xs text-fg-subtle">{done.length}</span>}>
          {done.length === 0 ? <p className="text-sm text-fg-subtle">{t("ritual.noneDone")}</p> : (
            <ul className="flex flex-wrap gap-1.5">
              {done.map((task) => <li key={task.id} className="flex max-w-full items-center gap-1.5 rounded-full bg-success/10 px-2.5 py-1 text-[12.5px] text-success"><Check weight="bold" className="size-3 shrink-0" /><span className="truncate">{task.title}</span></li>)}
            </ul>
          )}
        </Step>

        <Step n={2} title={t("ritual.carryTitle")} aside={<span className="tabular text-xs text-fg-subtle">{open_.length - skip.size}/{open_.length}</span>}>
          {open_.length === 0 ? <p className="flex items-center gap-2 text-sm text-fg-subtle"><Check className="size-4 text-success" />{t("ritual.allClear")}</p> : (
            <ul className="flex flex-col">
              {open_.map((task) => {
                const carry = !skip.has(task.id);
                return (
                  <li key={task.id}>
                    <button
                      type="button"
                      aria-pressed={carry}
                      data-testid="shutdown-carry"
                      onClick={() => setSkip((s) => { const n = new Set(s); if (carry) n.add(task.id); else n.delete(task.id); return n; })}
                      className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-[14px] transition-colors hover:bg-fill"
                    >
                      <CheckCircleMark checked={carry} />
                      <span className={cn("min-w-0 flex-1 truncate", !carry && "text-fg-subtle")}>{task.title}</span>
                      <span className={cn("flex items-center gap-1 text-xs transition-opacity", carry ? "text-accent-text" : "opacity-0")}><ArrowBendUpRight className="size-3.5" />{t("due.tomorrow")}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Step>

        <Step n={3} title={t("ritual.reflect")}>
          <Field label={t("ritual.win")}><Textarea rows={2} value={win} onChange={(e) => setWin(e.target.value)} data-testid="shutdown-win" /></Field>
          <Field label={t("ritual.next")}><Textarea rows={2} value={next} onChange={(e) => setNext(e.target.value)} /></Field>
        </Step>

        <motion.div variants={rise} className="flex flex-wrap items-center justify-end gap-3 border-t border-hairline pt-4">
          <Button variant="primary" onClick={save} data-testid="shutdown-save"><Moon />{t("ritual.saveShutdown")}</Button>
        </motion.div>
      </motion.div>
    </Dialog>
  );
}
