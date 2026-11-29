import { describe, expect, it } from "vitest";
import { complete, durationMs, focusToggle, formatClock, initialTimer, nextMode, pause, progress, remainingMs, reset, sanitizeTimer, sessionsOn, setMode, start, startTaskFocus } from "./focus";

const T0 = new Date(2026, 10, 20, 9, 0, 0).getTime();
const MIN = 60_000;

describe("focus timer", () => {
  it("starts task work from an idle break and resumes it without replacing a different session", () => {
    const running = startTaskFocus(setMode(initialTimer(), "short"), "task", T0)!;
    expect(running).toMatchObject({ mode: "focus", taskId: "task", status: "running", endsAt: T0 + 25 * MIN });
    expect(startTaskFocus(running, "other", T0 + MIN)).toBeNull();
    expect(startTaskFocus(running, "task", T0 + MIN)).toBe(running);
    const paused = pause(running, T0 + MIN);
    expect(startTaskFocus(paused, "other", T0 + 3 * MIN)).toBeNull();
    expect(startTaskFocus(paused, "task", T0 + 3 * MIN)?.endsAt).toBe(T0 + 27 * MIN);
    expect(startTaskFocus(start(setMode(initialTimer(), "short"), T0), "task", T0 + MIN)).toBeNull();
  });
  it("starts from a full 25-minute clock and counts down from a deadline", () => {
    const running = start(initialTimer(), T0);
    expect(running.status).toBe("running");
    expect(running.endsAt).toBe(T0 + 25 * MIN);
    expect(remainingMs(running, T0 + 10 * MIN)).toBe(15 * MIN);
    expect(progress(running, T0 + 10 * MIN)).toBeCloseTo(0.4);
    expect(remainingMs(running, T0 + 40 * MIN)).toBe(0);
  });

  it("pauses with the time left and resumes from it", () => {
    const paused = pause(start(initialTimer(), T0), T0 + 7 * MIN);
    expect(paused).toMatchObject({ status: "paused", endsAt: null, remainingMs: 18 * MIN });
    expect(remainingMs(paused, T0 + 60 * MIN)).toBe(18 * MIN);
    const resumed = start(paused, T0 + 60 * MIN);
    expect(resumed.endsAt).toBe(T0 + 78 * MIN);
  });

  it("resets to a full clock and keeps the linked task and the log", () => {
    const timer = { ...start(initialTimer(), T0), taskId: "t1", log: { "2026-11-20": { sessions: 2, minutes: 50 } } };
    expect(reset(pause(timer, T0 + MIN))).toMatchObject({ status: "idle", remainingMs: 25 * MIN, taskId: "t1", log: timer.log });
  });

  it("switching the preset stops the clock at the new length", () => {
    const next = setMode(start(initialTimer(), T0), "short");
    expect(next).toMatchObject({ mode: "short", status: "idle", endsAt: null, remainingMs: 5 * MIN });
    expect(durationMs("long")).toBe(15 * MIN);
  });

  it("does not finish a session before its deadline or when it is not running", () => {
    const running = start(initialTimer(), T0);
    expect(complete(running, T0 + 24 * MIN, "2026-11-20")).toBeNull();
    expect(complete(pause(running, T0 + MIN), T0 + 60 * MIN, "2026-11-20")).toBeNull();
    expect(complete(initialTimer(), T0, "2026-11-20")).toBeNull();
  });

  it("counts a finished focus session for the day and offers a short break", () => {
    const done = complete(start(initialTimer(), T0), T0 + 25 * MIN, "2026-11-20")!;
    expect(done.finished).toBe("focus");
    expect(done.sessionsToday).toBe(1);
    expect(done.timer).toMatchObject({ mode: "short", status: "idle", endsAt: null, remainingMs: 5 * MIN });
    expect(sessionsOn(done.timer, "2026-11-20")).toEqual({ sessions: 1, minutes: 25 });
    expect(sessionsOn(done.timer, "2026-11-21")).toEqual({ sessions: 0, minutes: 0 });
    // Finishing is one-shot: a second tick finds nothing to end.
    expect(complete(done.timer, T0 + 26 * MIN, "2026-11-20")).toBeNull();
  });

  it("credits finished focus to the linked task and keeps it through a reload", () => {
    const done = complete(start({ ...initialTimer(), taskId: "t1" }, T0), T0 + 25 * MIN, "2026-11-20")!;
    expect(done.timer.taskMinutes).toEqual({ t1: 25 });
    expect(sanitizeTimer({ ...done.timer, taskMinutes: { ...done.timer.taskMinutes, bad: -1, worse: "x" } }, T0 + 26 * MIN).taskMinutes).toEqual({ t1: 25 });
  });

  it("offers a long break after every fourth session and does not count breaks", () => {
    const three = { ...initialTimer(), log: { "2026-11-20": { sessions: 3, minutes: 75 } } };
    const fourth = complete(start(three, T0), T0 + 25 * MIN, "2026-11-20")!;
    expect(fourth.sessionsToday).toBe(4);
    expect(fourth.timer.mode).toBe("long");
    const afterBreak = complete(start(fourth.timer, T0 + 30 * MIN), T0 + 45 * MIN, "2026-11-20")!;
    expect(afterBreak.finished).toBe("long");
    expect(afterBreak.timer.mode).toBe("focus");
    expect(sessionsOn(afterBreak.timer, "2026-11-20").sessions).toBe(4);
    expect(nextMode("focus", 5)).toBe("short");
    expect(nextMode("short", 4)).toBe("focus");
  });

  it("drops log entries older than two months", () => {
    const old = { ...initialTimer(), log: { "2026-01-05": { sessions: 6, minutes: 150 }, "2026-11-19": { sessions: 1, minutes: 25 } } };
    const done = complete(start(old, T0), T0 + 25 * MIN, "2026-11-20")!;
    expect(Object.keys(done.timer.log).sort()).toEqual(["2026-11-19", "2026-11-20"]);
  });

  it("formats the clock as mm:ss, rounding up", () => {
    expect(formatClock(25 * MIN)).toBe("25:00");
    expect(formatClock(24 * MIN + 59_001)).toBe("25:00");
    expect(formatClock(61_000)).toBe("01:01");
    expect(formatClock(1)).toBe("00:01");
    expect(formatClock(0)).toBe("00:00");
    expect(formatClock(-500)).toBe("00:00");
  });

  it("restores a stored timer and rejects what it does not understand", () => {
    const running = start({ ...initialTimer(), taskId: "t1" }, T0);
    expect(sanitizeTimer(JSON.parse(JSON.stringify(running)), T0 + MIN)).toEqual(running);
    expect(sanitizeTimer(null, T0)).toEqual(initialTimer());
    expect(sanitizeTimer({ mode: "nap", status: "running", endsAt: "soon", taskId: 4, log: { nope: { sessions: 1, minutes: 25 }, "2026-11-20": { sessions: -1, minutes: 0 } } }, T0)).toEqual(initialTimer());
    // A deadline further away than a full session means the device clock changed: start over.
    expect(sanitizeTimer({ ...running, endsAt: T0 + 90 * MIN }, T0).status).toBe("idle");
    expect(sanitizeTimer({ mode: "short", status: "paused", remainingMs: 99 * MIN }, T0)).toMatchObject({ mode: "short", status: "paused", remainingMs: 5 * MIN });
  });
});

describe("focus toggle", () => {
  it("pauses whatever is running", () => {
    expect(focusToggle({ mode: "focus", status: "running" })).toBe("pause");
    expect(focusToggle({ mode: "short", status: "running" })).toBe("pause");
  });

  it("resumes a paused focus session", () => {
    expect(focusToggle({ mode: "focus", status: "paused" })).toBe("resume");
  });

  it("starts a fresh focus session from an idle clock or a break", () => {
    expect(focusToggle({ mode: "focus", status: "idle" })).toBe("start");
    expect(focusToggle({ mode: "long", status: "idle" })).toBe("start");
    expect(focusToggle({ mode: "short", status: "paused" })).toBe("start");
  });
});
