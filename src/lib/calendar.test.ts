import { describe, expect, it } from "vitest";
import { addMonths, isOverdueDay, monthGrid, monthOf, moveDay, shiftMonth, tasksByDue } from "./calendar";
import { createTask } from "./domain";
import type { Task } from "./types";

const task = (title: string, patch: Partial<Task> = {}): Task => ({ ...createTask([], { title }), ...patch });

describe("calendar", () => {
  it("lays November 2026 out in whole weeks from Monday", () => {
    const days = monthGrid("2026-11", 1);
    expect(days).toHaveLength(42);
    expect(days[0]).toBe("2026-10-26");
    expect(days[6]).toBe("2026-11-01");
    expect(days.at(-1)).toBe("2026-12-06");
  });

  it("starts the same month on Sunday when the week does", () => {
    const days = monthGrid("2026-11", 0);
    expect(days).toHaveLength(35);
    expect(days[0]).toBe("2026-11-01");
    expect(days.at(-1)).toBe("2026-12-05");
  });

  it("needs only four weeks for a February that fits them exactly", () => {
    expect(monthGrid("2027-02", 1)).toHaveLength(28);
    expect(monthGrid("2027-02", 1)[0]).toBe("2027-02-01");
  });

  it("includes 29 February in a leap year", () => {
    expect(monthGrid("2028-02", 1)).toContain("2028-02-29");
  });

  it("steps months across a year boundary", () => {
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2026-01", -1)).toBe("2025-12");
    expect(addMonths("2026-11", 14)).toBe("2028-01");
    expect(monthOf("2026-11-20")).toBe("2026-11");
  });

  it("groups tasks by due date: open by priority first, finished last, undated left out", () => {
    const tasks = [
      task("low", { id: "a", due: "2026-11-20", priority: 1, order: 0 }),
      task("done", { id: "b", due: "2026-11-20", priority: 3, status: "done", order: 1 }),
      task("high", { id: "c", due: "2026-11-20", priority: 3, order: 2 }),
      task("other day", { id: "d", due: "2026-11-21" }),
      task("no date", { id: "e" }),
    ];
    const byDue = tasksByDue(tasks);
    expect(byDue.get("2026-11-20")!.map((t) => t.id)).toEqual(["c", "a", "b"]);
    expect(byDue.get("2026-11-21")!.map((t) => t.id)).toEqual(["d"]);
    expect([...byDue.keys()].sort()).toEqual(["2026-11-20", "2026-11-21"]);
  });

  it("puts timed tasks first in time order, ahead of priority", () => {
    const tasks = [
      task("urgent, untimed", { id: "a", due: "2026-11-20", priority: 3 }),
      task("afternoon", { id: "b", due: "2026-11-20", time: "14:30" }),
      task("morning", { id: "c", due: "2026-11-20", time: "08:00" }),
    ];
    expect(tasksByDue(tasks).get("2026-11-20")!.map((t) => t.id)).toEqual(["c", "b", "a"]);
  });

  it("marks only past days with unfinished work as overdue", () => {
    const open = [task("open", { due: "2026-11-18" })];
    const done = [task("done", { due: "2026-11-18", status: "done" })];
    expect(isOverdueDay(open, "2026-11-18", "2026-11-20")).toBe(true);
    expect(isOverdueDay(done, "2026-11-18", "2026-11-20")).toBe(false);
    expect(isOverdueDay(open, "2026-11-20", "2026-11-20")).toBe(false);
    expect(isOverdueDay(open, "2026-11-22", "2026-11-20")).toBe(false);
    expect(isOverdueDay(undefined, "2026-11-18", "2026-11-20")).toBe(false);
  });

  it("moves the selection with the keyboard", () => {
    expect(moveDay("2026-11-30", "ArrowRight", 1)).toBe("2026-12-01");
    expect(moveDay("2026-11-01", "ArrowLeft", 1)).toBe("2026-10-31");
    expect(moveDay("2026-11-20", "ArrowUp", 1)).toBe("2026-11-13");
    expect(moveDay("2026-11-20", "ArrowDown", 1)).toBe("2026-11-27");
    // 20 November 2026 is a Friday.
    expect(moveDay("2026-11-20", "Home", 1)).toBe("2026-11-16");
    expect(moveDay("2026-11-20", "End", 1)).toBe("2026-11-22");
    expect(moveDay("2026-11-20", "Home", 0)).toBe("2026-11-15");
    expect(moveDay("2026-11-20", "End", 0)).toBe("2026-11-21");
    expect(moveDay("2026-11-20", "PageDown", 1)).toBe("2026-12-20");
    expect(moveDay("2026-11-20", "a", 1)).toBeNull();
  });

  it("clamps to the last day when the next month is shorter", () => {
    expect(shiftMonth("2027-01-31", 1)).toBe("2027-02-28");
    expect(shiftMonth("2028-03-31", -1)).toBe("2028-02-29");
  });
});
