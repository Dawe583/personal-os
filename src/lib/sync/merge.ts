import { sameData } from "./records";
import type { RecordData, SyncKind } from "./types";

export type MergeResult = { merged: RecordData | null } | { conflict: string[] };

type Value = unknown;

/** Takes whichever side changed; undefined means both changed it differently. */
function pick(base: Value, local: Value, remote: Value, hasBase: boolean): { value: Value } | undefined {
  if (sameData(local, remote)) return { value: remote };
  if (hasBase && sameData(local, base)) return { value: remote };
  if (hasBase && sameData(remote, base)) return { value: local };
  return undefined;
}

/** Tags merge as a set: an added tag stays, a removed tag goes, whichever device did it. */
function mergeSet(base: Value, local: Value, remote: Value): Value {
  const b = new Set(Array.isArray(base) ? base : []);
  const l = Array.isArray(local) ? local : [];
  const r = Array.isArray(remote) ? remote : [];
  const ls = new Set(l);
  const rs = new Set(r);
  return [...new Set([...r, ...l])].filter((tag) => (b.has(tag) ? ls.has(tag) && rs.has(tag) : true));
}

interface Item {
  id: string;
  [field: string]: unknown;
}

/** Checklists merge item by item, so ticking different items on two devices keeps both. */
function mergeItems(base: Value, local: Value, remote: Value, conflicts: string[], field: string): Item[] {
  const asList = (v: Value) => (Array.isArray(v) ? (v as Item[]) : []);
  const b = new Map(asList(base).map((i) => [i.id, i]));
  const l = new Map(asList(local).map((i) => [i.id, i]));
  const r = new Map(asList(remote).map((i) => [i.id, i]));
  const ids = [...new Set([...r.keys(), ...l.keys()])];
  const out: Item[] = [];
  for (const id of ids) {
    const result = mergeFields(b.get(id) ?? null, l.get(id) ?? null, r.get(id) ?? null);
    if ("conflict" in result) {
      conflicts.push(field);
      continue;
    }
    if (result.merged) out.push(result.merged as Item);
  }
  return out;
}

function mergeFields(base: RecordData | null, local: RecordData | null, remote: RecordData | null, kind?: SyncKind): MergeResult {
  if (sameData(local, remote)) return { merged: remote };
  if (!local || !remote) {
    // One side deleted it: that stands only if the other side left it untouched.
    if (base && sameData(base, local)) return { merged: remote };
    if (base && sameData(base, remote)) return { merged: local };
    return { conflict: ["deleted"] };
  }
  const hasBase = base !== null;
  const merged: RecordData = {};
  const conflicts: string[] = [];
  const fields = new Set([...Object.keys(remote), ...Object.keys(local)]);
  for (const field of fields) {
    const b = base?.[field];
    const l = local[field];
    const r = remote[field];
    let value: Value;
    if (field === "createdAt") value = [l, r].filter((v): v is string => typeof v === "string").sort()[0];
    else if (field === "updatedAt") value = [l, r].filter((v): v is string => typeof v === "string").sort().at(-1);
    else if (field === "order" || field === "completedAt") value = pick(b, l, r, hasBase)?.value ?? r ?? l;
    else if (field === "tags") value = mergeSet(b, l, r);
    else if (field === "subtasks") value = mergeItems(b, l, r, conflicts, field);
    else {
      const chosen = pick(b, l, r, hasBase);
      if (!chosen) {
        conflicts.push(field);
        continue;
      }
      value = chosen.value;
    }
    if (value !== undefined) merged[field] = value;
  }
  if (conflicts.length) return { conflict: [...new Set(conflicts)] };
  if (kind === "task") {
    // Two devices can each keep one half: a time only means something on a due day.
    if (!merged.due) delete merged.time;
    // A finished task carries the time it was finished; a reopened one carries none.
    if (merged.status === "done") merged.completedAt = remote.completedAt ?? local.completedAt ?? merged.completedAt;
    else delete merged.completedAt;
  }
  return { merged };
}

/**
 * Three-way merge of one record against the last copy both devices agreed on.
 * Edits to different fields combine; the same field changed differently on both sides is a conflict for the user,
 * never decided by which device's clock is later.
 */
export function mergeRecord(kind: SyncKind, base: RecordData | null, local: RecordData | null, remote: RecordData | null): MergeResult {
  return mergeFields(base, local, remote, kind);
}
