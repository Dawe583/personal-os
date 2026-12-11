import { addDays, dayKey, dueLabelKind, isClockTime, nextDue } from "./dates";
import type { AppData, DayKey, Goal, Habit, ID, Note, Priority, Recurrence, Subtask, Task, TaskStatus } from "./types";
import { derivedId, uid } from "./utils";
import { mapWikiLinks, normalizeTitle } from "./wiki";

/** Pure state transitions. The store and the assistant both go through these, so behaviour stays in one place. */

export const MAX_FOCUS = 3;

export function patchGoal(goal: Goal, patch: Partial<Goal>): Goal {
  const next = { ...goal, ...patch };
  if (patch.target !== undefined) next.current = Math.min(next.current, next.target);
  return next;
}

export function nextOrder(tasks: Task[], status: TaskStatus): number {
  const inColumn = tasks.filter((t) => t.status === status);
  return inColumn.length === 0 ? 0 : Math.max(...inColumn.map((t) => t.order)) + 1;
}

export interface NewTask {
  title: string;
  note?: string;
  status?: TaskStatus;
  priority?: Priority;
  projectId?: ID;
  goalId?: ID;
  due?: DayKey;
  time?: string;
  focus?: DayKey;
  subtasks?: Subtask[];
  recurrence?: Recurrence;
  recurrenceDay?: number;
  estimateMin?: number;
  radarSource?: Task["radarSource"];
}

export function createTask(tasks: Task[], input: NewTask, now: Date = new Date()): Task {
  const status = input.status ?? "todo";
  const recurrenceDay = input.recurrenceDay ?? (input.due ? Number(input.due.slice(-2)) : undefined);
  return {
    id: uid(),
    title: input.title.trim(),
    note: input.note,
    status,
    priority: input.priority ?? 0,
    projectId: input.projectId,
    ...(input.goalId ? { goalId: input.goalId } : {}),
    due: input.due,
    ...(input.due && isClockTime(input.time) ? { time: input.time } : {}),
    focus: input.focus,
    createdAt: now.toISOString(),
    completedAt: status === "done" ? now.toISOString() : undefined,
    order: nextOrder(tasks, status),
    ...(input.subtasks?.length ? { subtasks: input.subtasks } : {}),
    ...(isRecurring(input) ? { recurrence: input.recurrence } : {}),
    ...(input.recurrence === "monthly" && recurrenceDay && Number.isInteger(recurrenceDay) && recurrenceDay <= 31 ? { recurrenceDay } : {}),
    ...(input.estimateMin ? { estimateMin: input.estimateMin } : {}),
    ...(input.radarSource ? { radarSource: input.radarSource } : {}),
  };
}

export function isRecurring(task: Pick<Task, "recurrence">): boolean {
  return !!task.recurrence && task.recurrence !== "none";
}

/** Finished and total subtasks, or `null` for a task without a checklist. */
export function subtaskProgress(task: Pick<Task, "subtasks">): { done: number; total: number } | null {
  const total = task.subtasks?.length ?? 0;
  return total === 0 ? null : { done: task.subtasks!.filter((s) => s.done).length, total };
}

export function addSubtask(task: Task, title: string): Task {
  const clean = title.trim();
  return clean ? { ...task, subtasks: [...(task.subtasks ?? []), { id: uid(), title: clean, done: false }] } : task;
}

export function patchSubtask(task: Task, id: ID, patch: Partial<Pick<Subtask, "title" | "done">>): Task {
  return { ...task, subtasks: (task.subtasks ?? []).map((s) => (s.id === id ? { ...s, ...patch } : s)) };
}

export function removeSubtask(task: Task, id: ID): Task {
  const subtasks = (task.subtasks ?? []).filter((s) => s.id !== id);
  return { ...task, subtasks: subtasks.length ? subtasks : undefined };
}

/** The occurrence that follows a repeating task finished on `now`: same task, next due date, checklist cleared. */
export function nextOccurrence(tasks: Task[], task: Task, now: Date = new Date()): Task | undefined {
  if (!isRecurring(task)) return undefined;
  // Derived from the finished task, so two devices completing the same occurrence file the same next one.
  const id = derivedId(`next:${task.id}`);
  const next = createTask(
    tasks,
    {
      title: task.title,
      note: task.note,
      priority: task.priority,
      projectId: task.projectId,
      goalId: task.goalId,
      due: nextDue(task.recurrence, task.due, dayKey(now), task.recurrenceDay),
      time: task.time,
      estimateMin: task.estimateMin,
      subtasks: task.subtasks?.map((s) => ({ id: derivedId(`${id}:${s.id}`), title: s.title, done: false })),
    },
    now,
  );
  return {
    ...next,
    id,
    recurrence: task.recurrence,
    ...(task.recurrence === "monthly" && task.recurrenceDay !== undefined ? { recurrenceDay: task.recurrenceDay } : {}),
  };
}

/**
 * Finishes the bookkeeping after task `before` changed status inside `tasks`. When a repeating task was just
 * completed, the series moves on: the next occurrence is appended and the finished one stops repeating, so
 * reopening and completing it again cannot file a duplicate. Returns the list and the new occurrence, if any.
 */
export function rollOver(tasks: Task[], before: Task | undefined, now: Date = new Date()): { tasks: Task[]; next?: Task } {
  const after = before && tasks.find((t) => t.id === before.id);
  if (!before || !after || before.status === "done" || after.status !== "done") return { tasks };
  const next = nextOccurrence(tasks, before, now);
  if (!next) return { tasks };
  return { tasks: [...tasks.map((t) => (t.id === before.id ? { ...t, recurrence: undefined, recurrenceDay: undefined } : t)), next], next };
}

/** Sets a task's status; completing a repeating task also files its next occurrence. */
export function changeStatus(tasks: Task[], id: ID, status: TaskStatus, now: Date = new Date()): { tasks: Task[]; next?: Task } {
  const before = tasks.find((t) => t.id === id);
  return rollOver(tasks.map((t) => (t.id === id ? setTaskStatus(t, status, now) : t)), before, now);
}

/** Undo for a completion: puts `previous` back as it was and removes the occurrence the completion filed. */
export function undoCompletion(tasks: Task[], previous: Task, nextId?: ID): Task[] {
  return tasks
    .filter((t) => t.id !== nextId)
    .map((t) => (t.id === previous.id ? { ...t, status: previous.status, completedAt: previous.completedAt, recurrence: previous.recurrence, recurrenceDay: previous.recurrenceDay } : t));
}

export function setTaskStatus(task: Task, status: TaskStatus, now: Date = new Date()): Task {
  if (task.status === status) return task;
  return {
    ...task,
    status,
    completedAt: status === "done" ? now.toISOString() : undefined,
  };
}

/** Move a task to `status` at position `index` of that column and renumber the column. */
export function moveTask(tasks: Task[], id: ID, status: TaskStatus, index: number, now: Date = new Date()): Task[] {
  const task = tasks.find((t) => t.id === id);
  if (!task) return tasks;
  const column = tasks
    .filter((t) => t.status === status && t.id !== id)
    .sort((a, b) => a.order - b.order);
  const at = Math.max(0, Math.min(index, column.length));
  column.splice(at, 0, setTaskStatus(task, status, now));
  const renumbered = new Map(column.map((t, i) => [t.id, { ...t, order: i }]));
  return tasks.map((t) => renumbered.get(t.id) ?? t);
}

/** Open tasks due today or earlier: what is left of the day's plan. */
export function unfinishedToday(tasks: Task[], today: DayKey = dayKey()): Task[] {
  return tasks.filter((t) => t.status !== "done" && !!t.due && t.due <= today);
}

/** A due date changed by rolling the day over, kept so the change can be undone. */
export interface DueChange {
  id: ID;
  from: DayKey;
  to: DayKey;
}

/** Moves every unfinished task due today or earlier to tomorrow. Returns the list and what was changed. */
export function rollToTomorrow(tasks: Task[], today: DayKey = dayKey()): { tasks: Task[]; moved: DueChange[] } {
  const to = addDays(today, 1);
  const moved: DueChange[] = unfinishedToday(tasks, today).map((t) => ({ id: t.id, from: t.due!, to }));
  if (moved.length === 0) return { tasks, moved };
  const ids = new Set(moved.map((m) => m.id));
  return { tasks: tasks.map((t) => (ids.has(t.id) ? { ...t, due: to } : t)), moved };
}

/** Undo for `rollToTomorrow`: puts the old due dates back, except on tasks whose date was changed again since. */
export function restoreDue(tasks: Task[], moved: DueChange[]): Task[] {
  const byId = new Map(moved.map((m) => [m.id, m]));
  return tasks.map((t) => {
    const change = byId.get(t.id);
    return change && t.due === change.to ? { ...t, due: change.from } : t;
  });
}

export function focusTasks(tasks: Task[], today: DayKey = dayKey()): Task[] {
  return tasks.filter((t) => t.focus === today).sort((a, b) => a.order - b.order);
}

/** Returns the updated list, or `null` when the day already holds three priorities. */
export function toggleFocus(tasks: Task[], id: ID, today: DayKey = dayKey()): Task[] | null {
  const task = tasks.find((t) => t.id === id);
  if (!task) return tasks;
  const on = task.focus === today;
  if (!on && focusTasks(tasks, today).length >= MAX_FOCUS) return null;
  return tasks.map((t) => (t.id === id ? { ...t, focus: on ? undefined : today } : t));
}

const priorityRank = (t: Task) => 3 - t.priority;

/** Open tasks worth doing next: overdue first, then due today, then by priority. */
export function suggestNext(tasks: Task[], today: DayKey = dayKey(), limit = 5): Task[] {
  const rank = (t: Task) => {
    const kind = dueLabelKind(t.due, today);
    return kind === "overdue" ? 0 : kind === "today" ? 1 : kind === "tomorrow" ? 2 : kind === "later" ? 3 : 4;
  };
  return tasks
    .filter((t) => t.status !== "done")
    .sort((a, b) => rank(a) - rank(b) || priorityRank(a) - priorityRank(b) || (a.due ?? "~").localeCompare(b.due ?? "~") || a.order - b.order)
    .slice(0, limit);
}

export function toggleHabitDay(habit: Habit, day: DayKey): Habit {
  const has = habit.log.includes(day);
  return { ...habit, log: has ? habit.log.filter((d) => d !== day) : [...habit.log, day].sort() };
}

export function extractLinks(body: string): string[] {
  const links = new Set<string>();
  mapWikiLinks(body, (title, original) => {
    if (title) links.add(title);
    return original;
  });
  return [...links];
}

const norm = normalizeTitle;

export function findNoteByTitle(notes: Note[], title: string): Note | undefined {
  const key = norm(title);
  return notes.find((n) => norm(n.title) === key) ?? notes.find((n) => fold(n.title.trim()) === fold(key));
}

export function backlinksOf(notes: Note[], note: Note): Note[] {
  const key = norm(note.title);
  if (!key) return [];
  return notes.filter((n) => n.id !== note.id && extractLinks(n.body).some((l) => findNoteByTitle(notes, l)?.id === note.id));
}

export function allTags(notes: Note[]): { tag: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const n of notes) for (const tag of n.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  return [...counts.entries()].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

export const fold = (s: string) => s.toLocaleLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** Diacritics-insensitive full-text search over title, body, tags and URL; every query word must match. */
export function searchNotes(notes: Note[], query: string): Note[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return notes;
  const scored: { note: Note; score: number }[] = [];
  for (const note of notes) {
    const title = fold(note.title);
    const rest = fold(`${note.body} ${note.tags.join(" ")} ${note.url ?? ""}`);
    let score = 0;
    let ok = true;
    for (const w of words) {
      if (title.includes(w)) score += 3;
      else if (rest.includes(w)) score += 1;
      else {
        ok = false;
        break;
      }
    }
    if (ok) scored.push({ note, score });
  }
  return scored.sort((a, b) => b.score - a.score || b.note.updatedAt.localeCompare(a.note.updatedAt)).map((s) => s.note);
}

export function matches(text: string, query: string): boolean {
  return fold(text).includes(fold(query));
}

export function parseTags(input: string): string[] {
  return [...new Set(input.split(/[,\s]+/).map((t) => t.replace(/^#/, "").trim().toLocaleLowerCase()).filter(Boolean))];
}

/** Tasks completed per day for the given days. */
export function completedPerDay(tasks: Task[], days: DayKey[]): { day: DayKey; count: number }[] {
  const counts = new Map(days.map((d) => [d, 0]));
  for (const t of tasks) {
    if (!t.completedAt) continue;
    const key = dayKey(new Date(t.completedAt));
    if (counts.has(key)) counts.set(key, counts.get(key)! + 1);
  }
  return days.map((day) => ({ day, count: counts.get(day)! }));
}

export function isAppData(value: unknown): value is AppData {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    ["projects", "tasks", "notes", "habits", "goals"].every((k) => Array.isArray(v[k])) &&
    typeof v.settings === "object" &&
    v.settings !== null
  );
}
