import { describe, expect, it } from "vitest";
import { addSubtask, allTags, backlinksOf, changeStatus, completedPerDay, createTask, extractLinks, findNoteByTitle, focusTasks, isAppData, isRecurring, moveTask, nextOccurrence, parseTags, patchGoal, patchSubtask, removeSubtask, restoreDue, rollOver, rollToTomorrow, searchNotes, setTaskStatus, subtaskProgress, suggestNext, toggleFocus, toggleHabitDay, undoCompletion, unfinishedToday } from "./domain";
import { emptyData, seedData } from "./seed";
import type { Goal, Note, Task } from "./types";

const TODAY = "2026-11-19";
const NOW = new Date(2026, 10, 19, 10);

function task(id: string, patch: Partial<Task> = {}): Task {
  return { id, title: id, status: "todo", priority: 0, createdAt: NOW.toISOString(), order: 0, ...patch };
}
function note(id: string, title: string, body = "", tags: string[] = []): Note {
  return { id, title, body, tags, createdAt: NOW.toISOString(), updatedAt: NOW.toISOString() };
}

describe("tasks", () => {
  it("creates a trimmed task at the end of its column", () => {
    const existing = [task("a", { order: 0 }), task("b", { order: 4 }), task("c", { status: "done", order: 9 })];
    const created = createTask(existing, { title: "  Pay rent  " }, NOW);
    expect(created).toMatchObject({ title: "Pay rent", status: "todo", priority: 0, order: 5 });
    expect(created.completedAt).toBeUndefined();
  });

  it("stamps and clears completion time with status", () => {
    const done = setTaskStatus(task("a"), "done", NOW);
    expect(done.completedAt).toBe(NOW.toISOString());
    expect(setTaskStatus(done, "doing", NOW).completedAt).toBeUndefined();
    expect(setTaskStatus(done, "done", NOW)).toBe(done);
  });

  it("moves a task between columns and renumbers the target column", () => {
    const tasks = [task("a", { order: 0 }), task("b", { order: 1 }), task("c", { status: "doing", order: 0 }), task("d", { status: "doing", order: 1 })];
    const moved = moveTask(tasks, "a", "doing", 1, NOW);
    const doing = moved.filter((t) => t.status === "doing").sort((x, y) => x.order - y.order);
    expect(doing.map((t) => t.id)).toEqual(["c", "a", "d"]);
    expect(doing.map((t) => t.order)).toEqual([0, 1, 2]);
    expect(moved.find((t) => t.id === "b")).toEqual(tasks[1]);
  });

  it("reorders inside a column and clamps the index", () => {
    const tasks = [task("a", { order: 0 }), task("b", { order: 1 }), task("c", { order: 2 })];
    const order = (list: Task[]) => [...list].sort((x, y) => x.order - y.order).map((t) => t.id);
    expect(order(moveTask(tasks, "a", "todo", 2))).toEqual(["b", "c", "a"]);
    expect(order(moveTask(tasks, "c", "todo", 0))).toEqual(["c", "a", "b"]);
    expect(order(moveTask(tasks, "a", "todo", 99))).toEqual(["b", "c", "a"]);
    expect(moveTask(tasks, "missing", "todo", 0)).toBe(tasks);
  });

  it("marks a task done when it is dropped in the done column", () => {
    const moved = moveTask([task("a")], "a", "done", 0, NOW);
    expect(moved[0]).toMatchObject({ status: "done", completedAt: NOW.toISOString() });
  });

  it("allows at most three priorities per day and lets one be removed", () => {
    let tasks = [task("a"), task("b"), task("c"), task("d", { focus: "2026-11-18" })];
    for (const id of ["a", "b", "c"]) tasks = toggleFocus(tasks, id, TODAY)!;
    expect(focusTasks(tasks, TODAY).map((t) => t.id)).toEqual(["a", "b", "c"]);
    expect(toggleFocus(tasks, "d", TODAY)).toBeNull();
    tasks = toggleFocus(tasks, "b", TODAY)!;
    expect(focusTasks(tasks, TODAY).map((t) => t.id)).toEqual(["a", "c"]);
    expect(toggleFocus(tasks, "d", TODAY)).not.toBeNull();
  });

  it("keeps completed priorities in the daily three until explicitly removed", () => {
    let tasks = [task("a", { focus: TODAY }), task("b", { focus: TODAY }), task("c", { focus: TODAY }), task("d")];
    tasks = tasks.map((t) => (t.id === "a" ? setTaskStatus(t, "done", NOW) : t));
    expect(focusTasks(tasks, TODAY)).toHaveLength(3);
    expect(toggleFocus(tasks, "d", TODAY)).toBeNull();

    const withoutCompleted = toggleFocus(tasks, "a", TODAY)!;
    const updated = toggleFocus(withoutCompleted, "d", TODAY)!;
    expect(focusTasks(updated, TODAY).map((t) => t.id)).toEqual(["b", "c", "d"]);
    expect(updated[0].status).toBe("done");
  });

  it("suggests overdue first, then today, then by priority, and never done tasks", () => {
    const tasks = [
      task("someday", { priority: 3 }),
      task("today-low", { due: TODAY, priority: 1 }),
      task("today-high", { due: TODAY, priority: 3 }),
      task("overdue", { due: "2026-11-10" }),
      task("done", { due: "2026-11-01", status: "done" }),
      task("later", { due: "2026-12-24" }),
    ];
    expect(suggestNext(tasks, TODAY, 10).map((t) => t.id)).toEqual(["overdue", "today-high", "today-low", "later", "someday"]);
    expect(suggestNext(tasks, TODAY, 2)).toHaveLength(2);
  });

  it("counts completions per local day", () => {
    const tasks = [
      task("a", { status: "done", completedAt: new Date(2026, 10, 19, 23, 30).toISOString() }),
      task("b", { status: "done", completedAt: new Date(2026, 10, 19, 0, 5).toISOString() }),
      task("c", { status: "done", completedAt: new Date(2026, 10, 17, 12).toISOString() }),
      task("d"),
    ];
    expect(completedPerDay(tasks, ["2026-11-17", "2026-11-18", "2026-11-19"]).map((d) => d.count)).toEqual([1, 0, 2]);
  });
});

describe("habits", () => {
  it("toggles a day and keeps the log sorted", () => {
    const habit = { id: "h", name: "Read", emoji: "📚", color: "#000", days: [1], log: ["2026-11-10", "2026-11-18"], createdAt: "" };
    const on = toggleHabitDay(habit, "2026-11-12");
    expect(on.log).toEqual(["2026-11-10", "2026-11-12", "2026-11-18"]);
    expect(toggleHabitDay(on, "2026-11-12").log).toEqual(habit.log);
  });
});

describe("goals", () => {
  const goal: Goal = { id: "g", title: "Read", target: 10, current: 8, unit: "books", color: "#000", milestones: [], createdAt: NOW.toISOString() };

  it("clamps progress when saving a lower target without mutating the original", () => {
    expect(patchGoal(goal, { target: 5 })).toMatchObject({ target: 5, current: 5 });
    expect(goal.current).toBe(8);
  });

  it("preserves progress for higher targets, unrelated edits, and empty progress", () => {
    expect(patchGoal(goal, { target: 20 }).current).toBe(8);
    expect(patchGoal(goal, { title: "Books" }).current).toBe(8);
    expect(patchGoal({ ...goal, current: 0 }, { target: 5 }).current).toBe(0);
    expect(patchGoal(goal, {}).current).toBe(8);
  });
});

describe("notes", () => {
  const notes = [
    note("1", "Weekly review", "Related to [[Goals 2027]] and [[goals 2027]].", ["review"]),
    note("2", "Goals 2027", "Launch [[Client portal]].", ["goals"]),
    note("3", "Příliš žluťoučký kůň", "Úpěl ďábelské ódy", ["review", "česky"]),
  ];

  it("extracts unique wiki links", () => {
    expect(extractLinks("[[A]] then [[ B ]] and [[A]] but not [[]] or [single]")).toEqual(["A", "B"]);
  });

  it("resolves titles case-insensitively and finds backlinks", () => {
    expect(findNoteByTitle(notes, "  goals 2027 ")?.id).toBe("2");
    expect(backlinksOf(notes, notes[1]).map((n) => n.id)).toEqual(["1"]);
    expect(backlinksOf(notes, notes[0])).toEqual([]);
    expect(backlinksOf(notes, note("x", ""))).toEqual([]);
  });

  it("searches without diacritics, requires every word and ranks title hits first", () => {
    expect(searchNotes(notes, "zlutoucky kun").map((n) => n.id)).toEqual(["3"]);
    expect(searchNotes(notes, "ODY").map((n) => n.id)).toEqual(["3"]);
    expect(searchNotes(notes, "goals").map((n) => n.id)).toEqual(["2", "1"]);
    expect(searchNotes(notes, "goals nothing")).toEqual([]);
    expect(searchNotes(notes, "review").map((n) => n.id)).toEqual(["1", "3"]);
    expect(searchNotes(notes, "   ")).toBe(notes);
  });

  it("counts and parses tags", () => {
    expect(allTags(notes)[0]).toEqual({ tag: "review", count: 2 });
    expect(parseTags("#Work, ideas  #work česky")).toEqual(["work", "ideas", "česky"]);
    expect(parseTags("  ")).toEqual([]);
  });
});

describe("workspace data", () => {
  it("validates imported backups", () => {
    expect(isAppData(emptyData())).toBe(true);
    expect(isAppData({ ...emptyData(), tasks: undefined })).toBe(false);
    expect(isAppData({ tasks: [] })).toBe(false);
    expect(isAppData(null)).toBe(false);
    expect(isAppData("[]")).toBe(false);
  });

  it.each(["cs", "en"] as const)("seeds a consistent %s workspace", (locale) => {
    const data = seedData(locale, NOW);
    expect(isAppData(data)).toBe(true);
    expect(data.settings.locale).toBe(locale);
    const projectIds = new Set(data.projects.map((p) => p.id));
    expect(data.tasks.every((t) => !t.projectId || projectIds.has(t.projectId))).toBe(true);
    expect(new Set(data.tasks.map((t) => t.id)).size).toBe(data.tasks.length);
    expect(focusTasks(data.tasks, TODAY).length).toBeLessThanOrEqual(3);
    // Sample habits never claim today or the future as done.
    expect(data.habits.every((h) => h.log.every((d) => d < TODAY))).toBe(true);
    // Every wiki link in the sample notes resolves to a sample note.
    for (const n of data.notes) for (const link of extractLinks(n.body)) {
      if (link === "Název poznámky" || link === "Note title") continue;
      expect(findNoteByTitle(data.notes, link), `${n.title} → ${link}`).toBeDefined();
    }
  });
});

describe("subtasks", () => {
  it("adds, renames, toggles and removes checklist items and counts progress", () => {
    let t = task("a");
    expect(subtaskProgress(t)).toBeNull();
    expect(addSubtask(t, "   ")).toBe(t);
    t = addSubtask(addSubtask(t, "  Buy milk "), "Call Jana");
    expect(t.subtasks?.map((s) => [s.title, s.done])).toEqual([["Buy milk", false], ["Call Jana", false]]);
    const [first, second] = t.subtasks!;
    t = patchSubtask(patchSubtask(t, first.id, { done: true }), second.id, { title: "Call Petr" });
    expect(subtaskProgress(t)).toEqual({ done: 1, total: 2 });
    expect(t.subtasks?.[1]).toEqual({ id: second.id, title: "Call Petr", done: false });
    t = removeSubtask(t, first.id);
    expect(subtaskProgress(t)).toEqual({ done: 0, total: 1 });
    expect(removeSubtask(t, second.id).subtasks).toBeUndefined();
  });
});

describe("repeating tasks", () => {
  const repeating = task("r", {
    title: "Water the plants",
    note: "Balcony too",
    priority: 2,
    projectId: "home",
    due: TODAY,
    focus: TODAY,
    recurrence: "weekly",
    subtasks: [{ id: "s1", title: "Ficus", done: true }, { id: "s2", title: "Basil", done: false }],
  });

  it("keeps a valid time only on a dated task, and on the next occurrence", () => {
    expect(createTask([], { title: "Call", due: TODAY, time: "09:30" }).time).toBe("09:30");
    expect("time" in createTask([], { title: "Call", time: "09:30" })).toBe(false);
    expect("time" in createTask([], { title: "Call", due: TODAY, time: "9:30" })).toBe(false);
    const { next } = changeStatus([{ ...repeating, time: "18:00" }], "r", "done", NOW);
    expect(next).toMatchObject({ due: "2026-11-26", time: "18:00" });
  });

  it("carries the estimate to the next occurrence", () => {
    const { next } = changeStatus([{ ...repeating, estimateMin: 45 }], "r", "done", NOW);
    expect(next?.estimateMin).toBe(45);
    expect("estimateMin" in createTask([], { title: "Call" })).toBe(false);
  });

  it("treats a missing recurrence and \"none\" the same", () => {
    expect(isRecurring(task("a"))).toBe(false);
    expect(isRecurring(task("a", { recurrence: "none" }))).toBe(false);
    expect(isRecurring(repeating)).toBe(true);
    expect(nextOccurrence([], task("a", { recurrence: "none" }), NOW)).toBeUndefined();
  });

  it("files the next occurrence with the next due date and a cleared checklist", () => {
    const { tasks, next } = changeStatus([task("x", { order: 3 }), repeating], "r", "done", NOW);
    expect(next).toMatchObject({ title: "Water the plants", note: "Balcony too", priority: 2, projectId: "home", status: "todo", due: "2026-11-26", recurrence: "weekly", order: 4 });
    expect(next?.id).not.toBe("r");
    expect(next?.focus).toBeUndefined();
    expect(next?.completedAt).toBeUndefined();
    expect(next?.subtasks?.map((s) => [s.title, s.done])).toEqual([["Ficus", false], ["Basil", false]]);
    expect(next?.subtasks?.some((s) => s.id === "s1" || s.id === "s2")).toBe(false);
    expect(tasks).toHaveLength(3);
    // The finished occurrence keeps its checklist as it was and stops repeating.
    const done = tasks.find((t) => t.id === "r")!;
    expect(done).toMatchObject({ status: "done", completedAt: NOW.toISOString(), subtasks: repeating.subtasks });
    expect(isRecurring(done)).toBe(false);
  });

  it("keeps the original monthly day after a short-month occurrence", () => {
    const jan31 = createTask([], { title: "Month end", due: "2027-01-31", recurrence: "monthly" }, new Date(2027, 0, 1));
    expect(jan31.recurrenceDay).toBe(31);
    const feb = changeStatus([jan31], jan31.id, "done", new Date(2027, 0, 31, 10)).next!;
    expect(feb.due).toBe("2027-02-28");

    const mar = changeStatus([feb], feb.id, "done", new Date(2027, 1, 28, 10)).next!;
    expect(mar.due).toBe("2027-03-31");
    expect(mar.recurrenceDay).toBe(31);
  });

  it("does not infer a monthly anchor for a legacy task that has none", () => {
    const legacy = task("legacy-month", { due: "2027-01-31", recurrence: "monthly" });
    const feb = changeStatus([legacy], legacy.id, "done", new Date(2027, 0, 31, 10)).next!;
    expect(feb).not.toHaveProperty("recurrenceDay");
    const mar = changeStatus([feb], feb.id, "done", new Date(2027, 1, 28, 10)).next!;
    expect(mar.due).toBe("2027-03-28");
    expect(mar).not.toHaveProperty("recurrenceDay");
  });

  it("drops the monthly anchor when an occurrence is completed and restores it on undo", () => {
    const jan31 = task("month-end", { due: "2027-01-31", recurrence: "monthly", recurrenceDay: 31 });
    const completed = changeStatus([jan31], jan31.id, "done", new Date(2027, 0, 31, 10));
    expect(completed.tasks.find((item) => item.id === jan31.id)?.recurrenceDay).toBeUndefined();
    expect(undoCompletion(completed.tasks, jan31, completed.next?.id).find((item) => item.id === jan31.id)?.recurrenceDay).toBe(31);
  });

  it("files the same next occurrence on two devices that complete the same task", () => {
    const phone = changeStatus([repeating], "r", "done", NOW).next!;
    const laptop = changeStatus([task("other", { order: 9 }), repeating], "r", "done", new Date(NOW.getTime() + 3_600_000)).next!;
    expect(laptop.id).toBe(phone.id);
    expect(laptop.subtasks?.map((s) => s.id)).toEqual(phone.subtasks?.map((s) => s.id));
    expect(new Set([phone.id, ...phone.subtasks!.map((s) => s.id)]).size).toBe(3);
    expect(changeStatus([{ ...repeating, id: "r2" }], "r2", "done", NOW).next!.id).not.toBe(phone.id);
  });

  it("does not file a second occurrence when a finished task is reopened and completed again", () => {
    const first = changeStatus([repeating], "r", "done", NOW);
    const reopened = changeStatus(first.tasks, "r", "todo", NOW);
    expect(reopened.next).toBeUndefined();
    const again = changeStatus(reopened.tasks, "r", "done", NOW);
    expect(again.next).toBeUndefined();
    expect(again.tasks).toHaveLength(2);
  });

  it("leaves ordinary tasks and other status changes alone", () => {
    expect(changeStatus([task("a")], "a", "done", NOW).tasks).toHaveLength(1);
    const started = changeStatus([repeating], "r", "doing", NOW);
    expect(started.next).toBeUndefined();
    expect(started.tasks).toEqual([{ ...repeating, status: "doing" }]);
    expect(changeStatus([repeating], "missing", "done", NOW)).toEqual({ tasks: [repeating] });
  });

  it("rolls over when a board move completes the task", () => {
    const before = [repeating, task("d", { status: "done", order: 0 })];
    const { tasks, next } = rollOver(moveTask(before, "r", "done", 0, NOW), repeating, NOW);
    expect(next?.due).toBe("2026-11-26");
    expect(tasks.filter((t) => t.status === "done").sort((a, b) => a.order - b.order).map((t) => t.id)).toEqual(["r", "d"]);
    expect(tasks.at(-1)).toBe(next);
  });

  it("undoes a completion together with the occurrence it filed", () => {
    const { tasks, next } = changeStatus([task("x"), repeating], "r", "done", NOW);
    expect(undoCompletion(tasks, repeating, next?.id)).toEqual([task("x"), repeating]);
    const plain = task("p", { status: "doing" });
    expect(undoCompletion(changeStatus([plain], "p", "done", NOW).tasks, plain)).toEqual([plain]);
  });
});

describe("rolling the day over", () => {
  const tasks = [
    task("late", { due: "2026-11-17" }),
    task("today", { due: TODAY, recurrence: "weekly", focus: TODAY }),
    task("tomorrow", { due: "2026-11-20" }),
    task("someday"),
    task("finished", { due: TODAY, status: "done" }),
  ];

  it("finds open tasks due today or earlier", () => {
    expect(unfinishedToday(tasks, TODAY).map((t) => t.id)).toEqual(["late", "today"]);
  });

  it("moves them to tomorrow and reports the old dates", () => {
    const { tasks: rolled, moved } = rollToTomorrow(tasks, TODAY);
    expect(moved).toEqual([
      { id: "late", from: "2026-11-17", to: "2026-11-20" },
      { id: "today", from: TODAY, to: "2026-11-20" },
    ]);
    expect(rolled.map((t) => t.due)).toEqual(["2026-11-20", "2026-11-20", "2026-11-20", undefined, TODAY]);
    // Nothing else about the task changes.
    expect(rolled[1]).toEqual({ ...tasks[1], due: "2026-11-20" });
    expect(unfinishedToday(rolled, TODAY)).toEqual([]);
  });

  it("returns the same list when there is nothing to move", () => {
    const calm = tasks.filter((t) => t.id !== "late" && t.id !== "today");
    const result = rollToTomorrow(calm, TODAY);
    expect(result.tasks).toBe(calm);
    expect(result.moved).toEqual([]);
  });

  it("crosses a month boundary", () => {
    expect(rollToTomorrow([task("a", { due: "2026-11-30" })], "2026-11-30").tasks[0].due).toBe("2026-12-01");
  });

  it("undoes the move, leaving tasks edited or deleted since alone", () => {
    const { tasks: rolled, moved } = rollToTomorrow(tasks, TODAY);
    expect(restoreDue(rolled, moved)).toEqual(tasks);
    const edited = rolled.filter((t) => t.id !== "late").map((t) => (t.id === "today" ? { ...t, due: "2026-11-25" } : t));
    expect(restoreDue(edited, moved).map((t) => [t.id, t.due])).toEqual([
      ["today", "2026-11-25"],
      ["tomorrow", "2026-11-20"],
      ["someday", undefined],
      ["finished", TODAY],
    ]);
  });
});
