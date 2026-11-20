import { ACCENTS } from "./accents";
import { DEFAULT_SETTINGS, emptyData } from "./seed";
import type { AppData, ChatMessage, Goal, Habit, Milestone, Note, Project, Settings, Task } from "./types";

/** Versioned JSON backup of the whole workspace. `parseBackup` validates every record before anything is replaced. */

export const BACKUP_APP = "personal-os";
export const BACKUP_VERSION = 1;

export interface Backup {
  app: typeof BACKUP_APP;
  version: number;
  exportedAt: string;
  data: AppData;
}

export interface BackupSummary {
  tasks: number;
  projects: number;
  notes: number;
  bookmarks: number;
  habits: number;
  goals: number;
  chat: number;
}

export type BackupError = "json" | "app" | "version" | "shape";

export class BackupParseError extends Error {
  constructor(
    readonly reason: BackupError,
    /** Where the problem is, e.g. `tasks[3].status`. */
    readonly path?: string,
  ) {
    super(path ? `${reason}: ${path}` : reason);
  }
}

export function createBackup(data: AppData, now: Date = new Date()): Backup {
  return { app: BACKUP_APP, version: BACKUP_VERSION, exportedAt: now.toISOString(), data };
}

export function backupFileName(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `personal-os-backup-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.json`;
}

export function summarizeBackup(data: AppData): BackupSummary {
  const bookmarks = data.notes.filter((n) => n.url).length;
  return {
    tasks: data.tasks.length,
    projects: data.projects.length,
    notes: data.notes.length - bookmarks,
    bookmarks,
    habits: data.habits.length,
    goals: data.goals.length,
    chat: data.chat.length,
  };
}

type Obj = Record<string, unknown>;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === "string";
const isDate = (v: unknown): v is string => isStr(v) && !Number.isNaN(Date.parse(v));
const isDay = (v: unknown): v is string => isStr(v) && DAY.test(v);
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const optional = (v: unknown, check: (v: unknown) => boolean) => v === undefined || v === null || check(v);
const oneOf = <T>(values: readonly T[]) => (v: unknown): v is T => values.includes(v as T);

function list<T>(value: unknown, path: string, check: (item: Obj, at: string) => T): T[] {
  if (!Array.isArray(value)) throw new BackupParseError("shape", path);
  const ids = new Set<string>();
  return value.map((item, i) => {
    const at = `${path}[${i}]`;
    if (!isObj(item)) throw new BackupParseError("shape", at);
    if (!isStr(item.id) || !item.id) throw new BackupParseError("shape", `${at}.id`);
    if (ids.has(item.id)) throw new BackupParseError("shape", `${at}.id`);
    ids.add(item.id);
    return check(item, at);
  });
}

function expectField(ok: boolean, path: string) {
  if (!ok) throw new BackupParseError("shape", path);
}

const project = (p: Obj, at: string): Project => {
  expectField(isStr(p.name), `${at}.name`);
  expectField(isStr(p.color), `${at}.color`);
  expectField(isDate(p.createdAt), `${at}.createdAt`);
  expectField(optional(p.note, isStr), `${at}.note`);
  return p as unknown as Project;
};

const task = (t: Obj, at: string): Task => {
  expectField(isStr(t.title), `${at}.title`);
  expectField(oneOf(["todo", "doing", "done"] as const)(t.status), `${at}.status`);
  expectField(oneOf([0, 1, 2, 3] as const)(t.priority), `${at}.priority`);
  expectField(isNum(t.order), `${at}.order`);
  expectField(isDate(t.createdAt), `${at}.createdAt`);
  expectField(optional(t.due, isDay), `${at}.due`);
  expectField(optional(t.focus, isDay), `${at}.focus`);
  expectField(optional(t.completedAt, isDate), `${at}.completedAt`);
  expectField(optional(t.projectId, isStr), `${at}.projectId`);
  expectField(optional(t.note, isStr), `${at}.note`);
  return t as unknown as Task;
};

const note = (n: Obj, at: string): Note => {
  expectField(isStr(n.title), `${at}.title`);
  expectField(isStr(n.body), `${at}.body`);
  expectField(Array.isArray(n.tags) && n.tags.every(isStr), `${at}.tags`);
  expectField(isDate(n.createdAt), `${at}.createdAt`);
  expectField(isDate(n.updatedAt), `${at}.updatedAt`);
  expectField(optional(n.url, isStr), `${at}.url`);
  return n as unknown as Note;
};

const habit = (h: Obj, at: string): Habit => {
  expectField(isStr(h.name), `${at}.name`);
  expectField(isStr(h.emoji), `${at}.emoji`);
  expectField(isStr(h.color), `${at}.color`);
  expectField(Array.isArray(h.days) && h.days.every((d) => Number.isInteger(d) && d >= 0 && d <= 6), `${at}.days`);
  expectField(Array.isArray(h.log) && h.log.every(isDay), `${at}.log`);
  expectField(isDate(h.createdAt), `${at}.createdAt`);
  return h as unknown as Habit;
};

const milestone = (m: Obj, at: string): Milestone => {
  expectField(isStr(m.title), `${at}.title`);
  expectField(typeof m.done === "boolean", `${at}.done`);
  return m as unknown as Milestone;
};

const goal = (g: Obj, at: string): Goal => {
  expectField(isStr(g.title), `${at}.title`);
  expectField(isNum(g.target) && g.target > 0, `${at}.target`);
  expectField(isNum(g.current) && g.current >= 0, `${at}.current`);
  expectField(isStr(g.unit), `${at}.unit`);
  expectField(isStr(g.color), `${at}.color`);
  expectField(isDate(g.createdAt), `${at}.createdAt`);
  expectField(optional(g.due, isDay), `${at}.due`);
  return { ...(g as unknown as Goal), milestones: list(g.milestones, `${at}.milestones`, milestone) };
};

const chatMessage = (c: Obj, at: string): ChatMessage => {
  expectField(oneOf(["user", "assistant"] as const)(c.role), `${at}.role`);
  expectField(isStr(c.content), `${at}.content`);
  expectField(isDate(c.createdAt), `${at}.createdAt`);
  return c as unknown as ChatMessage;
};

/** Known settings are type-checked; missing ones fall back to defaults so older backups still restore. */
function settings(value: unknown): Settings {
  if (!isObj(value)) throw new BackupParseError("shape", "settings");
  const s = value;
  const check = (key: keyof Settings, ok: (v: unknown) => boolean) => expectField(s[key] === undefined || ok(s[key]), `settings.${key}`);
  check("theme", oneOf(["system", "light", "dark"]));
  check("accent", (v) => isStr(v) && v in ACCENTS);
  check("locale", oneOf(["cs", "en"]));
  check("name", isStr);
  check("weekStartsOn", oneOf([0, 1]));
  check("openTerminalUrl", isStr);
  check("sidebarCollapsed", (v) => typeof v === "boolean");
  check("tasksView", oneOf(["list", "board"]));
  const known = Object.fromEntries(Object.keys(DEFAULT_SETTINGS).filter((k) => s[k] !== undefined).map((k) => [k, s[k]]));
  return { ...DEFAULT_SETTINGS, ...known };
}

/** Validates a backup file's text. Accepts the wrapped format written by `createBackup` and a bare workspace object. */
export function parseBackup(text: string): Backup {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new BackupParseError("json");
  }
  if (!isObj(parsed)) throw new BackupParseError("shape");
  const wrapped = "data" in parsed;
  if (wrapped) {
    if (parsed.app !== BACKUP_APP) throw new BackupParseError("app");
    if (!isNum(parsed.version) || parsed.version > BACKUP_VERSION) throw new BackupParseError("version");
  }
  const raw = wrapped ? parsed.data : parsed;
  if (!isObj(raw)) throw new BackupParseError("shape", "data");
  const tasks = list(raw.tasks, "tasks", task);
  const projects = list(raw.projects, "projects", project);
  const projectIds = new Set(projects.map((p) => p.id));
  const data: AppData = {
    ...emptyData(),
    projects,
    // A task filed under a project that is not in the backup goes back to the inbox instead of disappearing.
    tasks: tasks.map((t) => (t.projectId && !projectIds.has(t.projectId) ? { ...t, projectId: undefined } : t)),
    notes: list(raw.notes, "notes", note),
    habits: list(raw.habits, "habits", habit),
    goals: list(raw.goals, "goals", goal),
    chat: raw.chat === undefined ? [] : list(raw.chat, "chat", chatMessage),
    settings: settings(raw.settings),
  };
  const exportedAt = wrapped && isDate(parsed.exportedAt) ? parsed.exportedAt : "";
  return { app: BACKUP_APP, version: BACKUP_VERSION, exportedAt, data };
}
