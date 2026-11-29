import { addDays } from "./dates";
import type { DayKey, ID } from "./types";

/** Pure rules of the focus timer. The store, the Today card and the floating pill all go through these. */

export type FocusMode = "focus" | "short" | "long";
export type FocusStatus = "idle" | "running" | "paused";

export const FOCUS_MODES: FocusMode[] = ["focus", "short", "long"];
export const FOCUS_MINUTES: Record<FocusMode, number> = { focus: 25, short: 5, long: 15 };
/** A long break follows every fourth focus session of the day. */
export const LONG_BREAK_EVERY = 4;
const LOG_DAYS = 60;
const MAX_TASK_MINUTES = 300;

export interface FocusDay {
  sessions: number;
  minutes: number;
}

export type FocusHistory = { log: Record<DayKey, FocusDay> };

export interface FocusTimer extends FocusHistory {
  mode: FocusMode;
  status: FocusStatus;
  /** Epoch ms the running session ends at. Counting from a deadline keeps the clock right after a reload or a sleeping tab. */
  endsAt: number | null;
  /** Time left while idle or paused. */
  remainingMs: number;
  /** Task the session is for. */
  taskId: ID | null;
  /** Focus minutes finished per task, on this device only; feeds estimate suggestions. */
  taskMinutes?: Record<ID, number>;
}

export const durationMs = (mode: FocusMode) => FOCUS_MINUTES[mode] * 60_000;

export function initialTimer(): FocusTimer {
  return { mode: "focus", status: "idle", endsAt: null, remainingMs: durationMs("focus"), taskId: null, log: {} };
}

export function remainingMs(timer: FocusTimer, now: number): number {
  if (timer.status === "running" && timer.endsAt !== null) return Math.max(0, timer.endsAt - now);
  return Math.max(0, Math.min(timer.remainingMs, durationMs(timer.mode)));
}

/** Share of the session already spent, 0..1. */
export function progress(timer: FocusTimer, now: number): number {
  return 1 - remainingMs(timer, now) / durationMs(timer.mode);
}

export function start(timer: FocusTimer, now: number): FocusTimer {
  if (timer.status === "running") return timer;
  const left = remainingMs(timer, now) || durationMs(timer.mode);
  return { ...timer, status: "running", endsAt: now + left, remainingMs: left };
}

/** Start or resume work on a task without replacing a session or break already in progress. */
export function startTaskFocus(timer: FocusTimer, taskId: ID, now: number): FocusTimer | null {
  if (timer.status === "idle") return start({ ...setMode(timer, "focus"), taskId }, now);
  if (timer.mode !== "focus" || timer.taskId !== taskId) return null;
  return start(timer, now);
}

export function pause(timer: FocusTimer, now: number): FocusTimer {
  if (timer.status !== "running") return timer;
  return { ...timer, status: "paused", endsAt: null, remainingMs: remainingMs(timer, now) };
}

export function reset(timer: FocusTimer): FocusTimer {
  return { ...timer, status: "idle", endsAt: null, remainingMs: durationMs(timer.mode) };
}

/** Switching the preset always starts from a full, stopped clock. */
export function setMode(timer: FocusTimer, mode: FocusMode): FocusTimer {
  return reset({ ...timer, mode });
}

/** What one "start or pause" control does to this timer: pause a running clock, resume a paused focus session, or start a fresh one. */
export type FocusToggle = "start" | "pause" | "resume";

export function focusToggle(timer: Pick<FocusTimer, "mode" | "status">): FocusToggle {
  if (timer.status === "running") return "pause";
  return timer.status === "paused" && timer.mode === "focus" ? "resume" : "start";
}

export function sessionsOn(timer: FocusHistory, day: DayKey): FocusDay {
  return timer.log[day] ?? { sessions: 0, minutes: 0 };
}

export function nextMode(mode: FocusMode, sessionsToday: number): FocusMode {
  if (mode !== "focus") return "focus";
  return sessionsToday > 0 && sessionsToday % LONG_BREAK_EVERY === 0 ? "long" : "short";
}

function pruneLog(log: Record<DayKey, FocusDay>, today: DayKey): Record<DayKey, FocusDay> {
  const oldest = addDays(today, -LOG_DAYS);
  return Object.fromEntries(Object.entries(log).filter(([day]) => day >= oldest));
}

export interface Completion {
  timer: FocusTimer;
  /** The mode that just finished. */
  finished: FocusMode;
  sessionsToday: number;
}

/**
 * Ends a running session whose deadline has passed: a focus session is counted for `today`, and the clock moves
 * to the break (or back to focus) without starting it. Returns `null` when there is nothing to finish.
 */
export function complete(timer: FocusTimer, now: number, today: DayKey): Completion | null {
  if (timer.status !== "running" || timer.endsAt === null || now < timer.endsAt) return null;
  const finished = timer.mode;
  const before = sessionsOn(timer, today);
  const day = finished === "focus" ? { sessions: before.sessions + 1, minutes: before.minutes + FOCUS_MINUTES.focus } : before;
  const log = finished === "focus" ? pruneLog({ ...timer.log, [today]: day }, today) : timer.log;
  const mode = nextMode(finished, day.sessions);
  const taskMinutes = finished === "focus" && timer.taskId ? creditTask(timer.taskMinutes, timer.taskId) : timer.taskMinutes;
  return { finished, sessionsToday: day.sessions, timer: { ...timer, log, mode, status: "idle", endsAt: null, remainingMs: durationMs(mode), ...(taskMinutes ? { taskMinutes } : {}) } };
}

/** Adds one focus session to a task, dropping the oldest tasks past the cap. */
function creditTask(minutes: Record<ID, number> = {}, taskId: ID): Record<ID, number> {
  const { [taskId]: before = 0, ...rest } = minutes;
  return Object.fromEntries([...Object.entries(rest), [taskId, before + FOCUS_MINUTES.focus] as const].slice(-MAX_TASK_MINUTES));
}

/** `mm:ss`, rounded up so a fresh 25-minute clock reads 25:00 and the last second reads 00:01. */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

const isMode = (v: unknown): v is FocusMode => FOCUS_MODES.some((m) => m === v);
const isCount = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;

/** Stored timer state is untrusted input: keep only what this version understands. */
export function sanitizeTimer(value: unknown, now: number): FocusTimer {
  const base = initialTimer();
  if (!value || typeof value !== "object") return base;
  const v = value as Record<string, unknown>;
  const mode = isMode(v.mode) ? v.mode : base.mode;
  const full = durationMs(mode);
  const log: Record<DayKey, FocusDay> = {};
  if (v.log && typeof v.log === "object") {
    for (const [day, entry] of Object.entries(v.log as Record<string, unknown>)) {
      const e = entry as Partial<FocusDay> | null;
      if (/^\d{4}-\d{2}-\d{2}$/.test(day) && e && isCount(e.sessions) && isCount(e.minutes)) log[day] = { sessions: Math.floor(e.sessions), minutes: Math.floor(e.minutes) };
    }
  }
  const taskId = typeof v.taskId === "string" ? v.taskId : null;
  const minutes = v.taskMinutes && typeof v.taskMinutes === "object" ? Object.entries(v.taskMinutes as Record<string, unknown>).filter((e): e is [string, number] => e[0].length <= 100 && isCount(e[1])).slice(-MAX_TASK_MINUTES) : [];
  const extra = minutes.length ? { taskMinutes: Object.fromEntries(minutes.map(([id, m]) => [id, Math.floor(m)])) } : {};
  const left = isCount(v.remainingMs) && v.remainingMs > 0 ? Math.min(v.remainingMs, full) : full;
  // A deadline further away than a full session can only come from a changed clock; treat it as a fresh one.
  if (v.status === "running" && isCount(v.endsAt) && v.endsAt - now <= full) return { mode, status: "running", endsAt: v.endsAt, remainingMs: left, taskId, log, ...extra };
  if (v.status === "paused") return { mode, status: "paused", endsAt: null, remainingMs: left, taskId, log, ...extra };
  return { mode, status: "idle", endsAt: null, remainingMs: full, taskId, log, ...extra };
}
