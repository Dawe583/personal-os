import type { AppData, Note, Project, Task } from "../types";
import { SYNC_KINDS, type LegacySyncKind, type RecordData, type RecordKey, type SyncKind } from "./types";

export type SyncedData = Pick<AppData, "projects" | "tasks" | "notes">;

const LISTS = { project: "projects", task: "tasks", note: "notes" } as const satisfies Record<LegacySyncKind, keyof SyncedData>;

export function keyOf(kind: SyncKind, id: string): RecordKey {
  return `${kind}:${id}`;
}

export function parseKey(key: RecordKey): { kind: SyncKind; id: string } {
  const at = key.indexOf(":");
  return { kind: key.slice(0, at) as SyncKind, id: key.slice(at + 1) };
}

/** JSON copy of a record: drops `undefined` fields, so equal content compares equal. */
export function toData(value: unknown): RecordData {
  return JSON.parse(JSON.stringify(value)) as RecordData;
}

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).filter((k) => (value as RecordData)[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stable((value as RecordData)[k])}`).join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

export function sameData(a: unknown, b: unknown): boolean {
  return a === b || stable(a) === stable(b);
}

/** Every synced record in a workspace, keyed by `kind:id`. */
export function recordsOf(data: SyncedData): Map<RecordKey, RecordData> {
  const records = new Map<RecordKey, RecordData>();
  for (const kind of SYNC_KINDS) {
    for (const item of data[LISTS[kind]]) records.set(keyOf(kind, item.id), toData(item));
  }
  return records;
}

/** Applies records from another device: null removes, anything else replaces in place or is added. */
export function applyRecords(data: SyncedData, changes: Map<RecordKey, RecordData | null>): SyncedData {
  if (changes.size === 0) return data;
  const next = { ...data };
  for (const kind of SYNC_KINDS) {
    const list = LISTS[kind];
    const mine = [...changes].filter(([key]) => parseKey(key).kind === kind);
    if (mine.length === 0) continue;
    const byId = new Map(mine.map(([key, value]) => [parseKey(key).id, value]));
    const items = (data[list] as (Project | Task | Note)[]).flatMap((item) => {
      if (!byId.has(item.id)) return [item];
      const value = byId.get(item.id);
      byId.delete(item.id);
      return value ? [value as unknown as Project & Task & Note] : [];
    });
    const added = [...byId.values()].filter((v): v is RecordData => v !== null) as unknown as (Project & Task & Note)[];
    // New notes go first, as they do when written on this device; projects and tasks keep their order field.
    (next as Record<string, unknown>)[list] = kind === "note" ? [...added, ...items] : [...items, ...added];
  }
  return next;
}
