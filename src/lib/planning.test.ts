import { describe, expect, it } from "vitest";
import { cleanEstimate, formatEstimate, isEstimate, suggestEstimate, taskLength } from "./planning";
import type { Task } from "./types";

const task = (id: string, extra: Partial<Task> = {}): Task => ({ id, title: id, status: "done", priority: 0, order: 0, createdAt: "2026-11-01T00:00:00Z", ...extra });

describe("estimates", () => {
  it("cleans input to 5-minute steps inside the allowed range", () => {
    expect([cleanEstimate("42"), cleanEstimate(2), cleanEstimate(9999), cleanEstimate(""), cleanEstimate("x"), cleanEstimate(-5)]).toEqual([40, 5, 720, undefined, undefined, undefined]);
    expect([isEstimate(30), isEstimate(31.5), isEstimate(0), isEstimate("30")]).toEqual([true, false, false, false]);
  });

  it("reserves the actual estimate and falls back safely when it is absent or invalid", () => {
    expect([5, 15, 90, 720, undefined, 0, -30, NaN, 721].map((estimateMin) => taskLength({ estimateMin })))
      .toEqual([5, 15, 90, 720, 30, 30, 30, 30, 30]);
  });

  it("formats minutes and hours", () => {
    expect([formatEstimate(45), formatEstimate(60), formatEstimate(90), formatEstimate(0)]).toEqual(["45 min", "1 h", "1 h 30 min", "0 min"]);
  });

  it("suggests the median tracked time of finished peers, preferring the same project", () => {
    const tasks = [task("a", { projectId: "p" }), task("b", { projectId: "p" }), task("c"), task("open", { status: "todo" })];
    const entries = [{ taskId: "a", minutes: 40 }, { taskId: "a", minutes: 10 }, { taskId: "b", minutes: 70 }, { taskId: "c", minutes: 300 }, { taskId: "open", minutes: 500 }];
    expect(suggestEstimate({ id: "new", projectId: "p" }, tasks, entries)).toBe(60);
    expect(suggestEstimate({ id: "new" }, tasks, entries)).toBe(70);
    expect(suggestEstimate({ id: "new" }, tasks, [], { c: 25 })).toBe(25);
    expect(suggestEstimate({ id: "new" }, tasks, [])).toBeUndefined();
  });
});
