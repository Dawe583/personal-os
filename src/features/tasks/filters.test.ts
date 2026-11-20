import { describe, expect, it } from "vitest";
import type { Task } from "@/lib/types";
import { matchesQuickFilter, QUICK_FILTERS, quickFilterCounts } from "./filters";

const TODAY = "2026-11-20";

function task(id: string, patch: Partial<Task> = {}): Task {
  return { id, title: id, status: "todo", priority: 0, createdAt: "2026-11-19T10:00:00.000Z", order: 0, ...patch };
}

const TASKS = [
  task("plain"),
  task("high", { priority: 3 }),
  task("medium", { priority: 2 }),
  task("weekly", { recurrence: "weekly", due: "2026-11-25" }),
  task("never", { recurrence: "none" }),
  task("checklist", { subtasks: [{ id: "s", title: "step", done: false }] }),
  task("emptyChecklist", { subtasks: [] }),
  task("late", { due: "2026-11-19", priority: 3 }),
  task("today", { due: TODAY }),
  task("lateDone", { due: "2026-11-01", status: "done", priority: 3 }),
];

const ids = (filter: (typeof QUICK_FILTERS)[number]) => TASKS.filter((t) => matchesQuickFilter(t, filter, TODAY)).map((t) => t.id);

describe("quick filters", () => {
  it("matches every task with All", () => {
    expect(ids("all")).toHaveLength(TASKS.length);
  });

  it("keeps only high priority, finished tasks included", () => {
    expect(ids("high")).toEqual(["high", "late", "lateDone"]);
  });

  it("treats a missing or `none` recurrence as not repeating", () => {
    expect(ids("recurring")).toEqual(["weekly"]);
  });

  it("needs at least one subtask", () => {
    expect(ids("subtasks")).toEqual(["checklist"]);
  });

  it("counts a task as overdue only while it is open and due before today", () => {
    expect(ids("overdue")).toEqual(["late"]);
  });

  it("counts open tasks per filter", () => {
    expect(quickFilterCounts(TASKS, TODAY)).toEqual({ all: 9, high: 2, recurring: 1, subtasks: 1, overdue: 1 });
  });
});
