import type { AppData, Goal, Habit, Milestone } from "../types";
import { keyOf, parseKey, sameData, toData } from "./records";
import type { ExtraKind, RecordData, RecordKey } from "./types";

export type ExtraData = Pick<AppData, "habits" | "goals">;

export const isExtraKind = (kind: unknown): kind is ExtraKind => kind === "habit" || kind === "goal";
const object = (value: unknown): value is RecordData => !!value && typeof value === "object" && !Array.isArray(value);
const text = (value: unknown): value is string =>
  typeof value === "string" && !value.includes("\0") && !/\p{Surrogate}/u.test(value);
export const validExtraId = (id: unknown): id is string => text(id) && id.length > 0 && [...id].length <= 100;
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const unique = <T>(values: T[]) => [...new Set(values)].sort();

function realDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function utcTimestamp(value: unknown): value is string {
  return typeof value === "string"
    && /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{3})?Z$/.test(value)
    && realDay(value.slice(0, 10));
}

function milestone(value: unknown): Milestone | undefined {
  if (!object(value) || !validExtraId(value.id) || !text(value.title) || typeof value.done !== "boolean") return;
  return { id: value.id, title: value.title, done: value.done };
}

export function decodeExtra(kind: "habit", id: string, value: unknown): Habit | undefined;
export function decodeExtra(kind: "goal", id: string, value: unknown): Goal | undefined;
export function decodeExtra(kind: ExtraKind, id: string, value: unknown): Habit | Goal | undefined;
export function decodeExtra(kind: ExtraKind, id: string, value: unknown): Habit | Goal | undefined {
  if (!object(value) || !validExtraId(id) || value.id !== id || !text(value.color)
      || !utcTimestamp(value.createdAt)) return;
  const common = { id, color: value.color, createdAt: value.createdAt };
  if (kind === "habit") {
    if (!text(value.name) || !text(value.emoji) || !Array.isArray(value.days) || !Array.isArray(value.log)
        || !value.days.every((day) => Number.isInteger(day) && day >= 0 && day <= 6) || !value.log.every(realDay)
        || (value.archived != null && typeof value.archived !== "boolean") || (value.goalId != null && !text(value.goalId))) return;
    return { ...common, name: value.name, emoji: value.emoji, days: unique<number>(value.days), log: unique(value.log),
      ...(typeof value.archived === "boolean" ? { archived: value.archived } : {}), ...(text(value.goalId) ? { goalId: value.goalId } : {}) };
  }
  if (!text(value.title) || !text(value.unit) || !finite(value.target) || value.target <= 0
      || !finite(value.current) || value.current < 0 || value.current > value.target
      || (value.why != null && !text(value.why)) || (value.due != null && !realDay(value.due))
      || (value.sinking != null && typeof value.sinking !== "boolean") || (value.source != null && !object(value.source))
      || !Array.isArray(value.milestones)) return;
  const source = value.source;
  if (object(source) && (source.kind !== "netWorth" && source.kind !== "budgetCategory" && source.kind !== "account"
      || (source.refId != null && !text(source.refId)))) return;
  const goalSource = object(source) ? (source as unknown as NonNullable<Goal["source"]>) : undefined;
  const milestones = value.milestones.map(milestone);
  if (!milestones.every((m): m is Milestone => !!m) || new Set(milestones.map((m) => m.id)).size !== milestones.length) return;
  return { ...common, title: value.title, unit: value.unit, target: value.target, current: value.current, milestones,
    ...(text(value.why) ? { why: value.why } : {}), ...(realDay(value.due) ? { due: value.due } : {}),
    ...(goalSource ? { source: { kind: goalSource.kind, ...(text(goalSource.refId) ? { refId: goalSource.refId } : {}) } } : {}),
    ...(typeof value.sinking === "boolean" ? { sinking: value.sinking } : {}) };
}

export function validExtraPayload(kind: ExtraKind, id: string, data: unknown): data is RecordData {
  const decoded = decodeExtra(kind, id, data);
  return !!decoded && sameData(decoded, data);
}

/** Keep an invalid local record visible to the diff without ever putting its contents on the wire. */
export function extraRecords({ habits, goals }: ExtraData): Map<RecordKey, RecordData> {
  const records = new Map<RecordKey, RecordData>();
  for (const [kind, list] of [["habit", habits], ["goal", goals]] as const) {
    for (const item of list) {
      const key = keyOf(kind, item.id);
      const created = utcTimestamp(item.createdAt) ? item.createdAt : new Date(item.createdAt).toJSON();
      const itemData = decodeExtra(kind, item.id, { ...item, createdAt: created });
      records.set(key, itemData && !records.has(key) ? toData(itemData) : { id: item.id, invalidLocal: true });
    }
  }
  return records;
}

function applyList<T extends { id: string }>(
  list: T[], changes: Map<RecordKey, RecordData | null>, kind: ExtraKind, decode: (id: string, value: unknown) => T | undefined,
): T[] {
  const patches = new Map<string, T | null>();
  for (const [key, data] of changes) {
    const parsed = parseKey(key);
    if (parsed.kind !== kind) continue;
    const value = data === null ? null : decode(parsed.id, data);
    if (value === undefined) throw new Error("Invalid sync extension payload");
    patches.set(parsed.id, value);
  }
  if (patches.size === 0) return list;
  const replaced = new Set<string>();
  const next = list.flatMap((item) => {
    if (replaced.has(item.id)) return [];
    if (!patches.has(item.id)) return [item];
    const value = patches.get(item.id);
    replaced.add(item.id);
    patches.delete(item.id);
    return value ? [value] : [];
  });
  return [...next, ...[...patches.values()].filter((item): item is T => item !== null)];
}

export function applyExtraRecords(data: ExtraData, changes: Map<RecordKey, RecordData | null>): ExtraData {
  return {
    habits: applyList(data.habits, changes, "habit", (id, value) => decodeExtra("habit", id, value)),
    goals: applyList(data.goals, changes, "goal", (id, value) => decodeExtra("goal", id, value)),
  };
}
