import { describe, expect, it } from "vitest";
import { moveTask } from "@/lib/domain";
import type { Task } from "@/lib/types";
import { columnOf, dropLayout, dropTarget, hoverLayout, isSamePlace, layoutOf, neighbourStatus } from "./board";

function task(id: string, patch: Partial<Task> = {}): Task {
  return { id, title: id, status: "todo", priority: 0, createdAt: "2026-11-19T10:00:00.000Z", order: 0, ...patch };
}

const TASKS = [
  task("a", { order: 0 }),
  task("b", { order: 1 }),
  task("c", { order: 2 }),
  task("d", { status: "doing", order: 0 }),
  task("e", { status: "doing", order: 1 }),
  task("f", { status: "done", order: 0 }),
];

describe("board layout", () => {
  it("lists each column in its stored order", () => {
    expect(layoutOf([...TASKS].reverse())).toEqual({ todo: ["a", "b", "c"], doing: ["d", "e"], done: ["f"] });
  });

  it("finds the column of a card and of a drop zone", () => {
    const layout = layoutOf(TASKS);
    expect(columnOf(layout, "e")).toBe("doing");
    expect(columnOf(layout, "col-done")).toBe("done");
    expect(columnOf(layout, "missing")).toBeUndefined();
    expect(columnOf(layout, "col-nope")).toBeUndefined();
  });

  it("moves a hovering card into another column at the hovered card", () => {
    const layout = layoutOf(TASKS);
    expect(hoverLayout(layout, "a", "e")).toEqual({ todo: ["b", "c"], doing: ["d", "a", "e"], done: ["f"] });
    expect(hoverLayout(layout, "a", "e", true)).toEqual({ todo: ["b", "c"], doing: ["d", "e", "a"], done: ["f"] });
  });

  it("appends a card hovering over a column, also an empty one", () => {
    const layout = layoutOf(TASKS);
    expect(hoverLayout(layout, "a", "col-doing").doing).toEqual(["d", "e", "a"]);
    expect(hoverLayout(layoutOf(TASKS.filter((t) => t.status !== "done")), "d", "col-done").done).toEqual(["d"]);
  });

  it("leaves the layout alone while a card hovers inside its own column", () => {
    const layout = layoutOf(TASKS);
    expect(hoverLayout(layout, "a", "c")).toBe(layout);
    expect(hoverLayout(layout, "a", "col-todo")).toBe(layout);
    expect(hoverLayout(layout, "missing", "d")).toBe(layout);
  });

  it("reorders inside a column on drop", () => {
    const layout = layoutOf(TASKS);
    expect(dropLayout(layout, "a", "c").todo).toEqual(["b", "c", "a"]);
    expect(dropLayout(layout, "a", "b").todo).toEqual(["b", "a", "c"]);
    expect(dropLayout(layout, "c", "a").todo).toEqual(["c", "a", "b"]);
    expect(dropLayout(layout, "a", "col-todo")).toBe(layout);
    expect(dropLayout(layout, "a", null)).toBe(layout);
    expect(dropLayout(layout, "a", "d")).toBe(layout);
  });
});

describe("drop target", () => {
  it("maps a drop to the status and index of the stored column", () => {
    const layout = hoverLayout(layoutOf(TASKS), "a", "e");
    expect(dropTarget(layout, "a", TASKS)).toEqual({ status: "doing", index: 1 });
    const moved = moveTask(TASKS, "a", "doing", 1);
    expect(layoutOf(moved)).toEqual({ todo: ["b", "c"], doing: ["d", "a", "e"], done: ["f"] });
  });

  it("keeps hidden tasks in place when the board is filtered", () => {
    // Only `a`, `c` and `e` are on screen; `b` and `d` are hidden by a filter.
    const visible = TASKS.filter((t) => ["a", "c", "e"].includes(t.id));
    const top = hoverLayout(layoutOf(visible), "c", "e");
    expect(top.doing).toEqual(["c", "e"]);
    // Above `e`, which follows the hidden `d` in the stored column.
    expect(dropTarget(top, "c", TASKS)).toEqual({ status: "doing", index: 1 });
    const bottom = hoverLayout(layoutOf(visible), "c", "e", true);
    expect(dropTarget(bottom, "c", TASKS)).toEqual({ status: "doing", index: 2 });
  });

  it("appends to a column whose visible part is empty", () => {
    const visible = TASKS.filter((t) => t.id === "a");
    const layout = hoverLayout(layoutOf(visible), "a", "col-doing");
    expect(dropTarget(layout, "a", TASKS)).toEqual({ status: "doing", index: 2 });
    expect(dropTarget(layout, "missing", TASKS)).toBeNull();
  });

  it("recognises a drop that changes nothing", () => {
    const layout = layoutOf(TASKS);
    expect(isSamePlace(layout, "a", TASKS)).toBe(true);
    expect(isSamePlace(dropLayout(layout, "a", "b"), "a", TASKS)).toBe(false);
    expect(isSamePlace(hoverLayout(layout, "a", "col-doing"), "a", TASKS)).toBe(false);
  });

  it("steps between neighbouring statuses", () => {
    expect(neighbourStatus("todo", 1)).toBe("doing");
    expect(neighbourStatus("done", -1)).toBe("doing");
    expect(neighbourStatus("todo", -1)).toBeUndefined();
    expect(neighbourStatus("done", 1)).toBeUndefined();
  });
});
