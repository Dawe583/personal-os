import { dayKey, dueLabelKind } from "./dates";
import type { AppData, DayKey, Goal, Habit, ID, Note, Priority, Task, TaskStatus } from "./types";
import { uid } from "./utils";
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
  due?: DayKey;
  focus?: DayKey;
}

export function createTask(tasks: Task[], input: NewTask, now: Date = new Date()): Task {
  const status = input.status ?? "todo";
  return {
    id: uid(),
    title: input.title.trim(),
    note: input.note,
    status,
    priority: input.priority ?? 0,
    projectId: input.projectId,
    due: input.due,
    focus: input.focus,
    createdAt: now.toISOString(),
    completedAt: status === "done" ? now.toISOString() : undefined,
    order: nextOrder(tasks, status),
  };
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

const fold = (s: string) => s.toLocaleLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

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
