import { mergeRecord } from "./merge";
import { isExtraKind, validExtraId, validExtraPayload } from "./extra-records";
import { keyOf, parseKey, sameData } from "./records";
import type { Conflict, Op, PushOp, PushResult, RecordData, RecordKey, RemoteRecord, SyncBackend, SyncKind, SyncState, Versioned } from "./types";

export type Changes = Map<RecordKey, RecordData | null>;

export const BATCH = 100;
const PULL_PAGE = 500;
const MASS_DELETE = 10;
/** Below the server's 256 KiB limit per record; a larger record waits on this device until it shrinks. */
export const MAX_RECORD_BYTES = 240_000;

function tooLarge(data: RecordData | null): boolean {
  return data !== null && new TextEncoder().encode(JSON.stringify(data)).length > MAX_RECORD_BYTES;
}

function canSend(op: Op): boolean {
  return !tooLarge(op.data) && op.data?.invalidLocal !== true && (!isExtraKind(op.kind) || (validExtraId(op.id) && (op.data === null || validExtraPayload(op.kind, op.id, op.data))));
}

export function emptyState(account: string): SyncState {
  return { version: 1, account, cursor: 0, base: {}, outbox: [], conflicts: [] };
}

function clone(state: SyncState): SyncState {
  return { ...state, base: { ...state.base }, outbox: [...state.outbox], conflicts: [...state.conflicts] };
}

function opsFor(state: SyncState, key: RecordKey): Op[] {
  return state.outbox.filter((o) => keyOf(o.kind, o.id) === key);
}

/** What this device last told the server, or the server's copy if nothing is waiting. */
function expected(state: SyncState, key: RecordKey): RecordData | null {
  const last = opsFor(state, key).at(-1);
  return last ? last.data : state.base[key]?.data ?? null;
}

export function hasConflict(state: SyncState, key: RecordKey): boolean {
  return state.conflicts.some((c) => c.key === key);
}

/** Turns local edits since the last capture into outbox ops. A record in conflict waits for the user. */
export function capture(state: SyncState, local: Map<RecordKey, RecordData>, newId: () => string): SyncState {
  const next = clone(state);
  const keys = new Set([...local.keys(), ...Object.keys(state.base), ...state.outbox.map((o) => keyOf(o.kind, o.id))]);
  for (const key of keys) {
    if (hasConflict(next, key)) continue;
    const current = local.get(key) ?? null;
    if (sameData(current, expected(next, key))) continue;
    const ops = opsFor(next, key);
    const { kind, id } = parseKey(key);
    if (!ops.some((o) => o.sent) && sameData(current, next.base[key]?.data ?? null)) {
      next.outbox = next.outbox.filter((o) => !ops.includes(o));
      continue;
    }
    const last = ops.at(-1);
    if (last && !last.sent) next.outbox = next.outbox.map((o) => (o === last ? { ...o, data: current } : o));
    else next.outbox.push({ op: newId(), kind, id, data: current });
  }
  return next;
}

function liveCount(state: SyncState): number {
  return Object.values(state.base).filter((v) => v.data !== null).length;
}

/**
 * The next ops to send, at most one per record, frozen with their base revision so a retry is the same request.
 * Deleting many records at once is held until the user confirms it.
 */
export function nextBatch(state: SyncState, max = BATCH): { state: SyncState; ops: PushOp[] } {
  const next = clone(state);
  const deletes = next.outbox.filter((o) => o.data === null && !o.sent).length;
  const hold = !next.deletesConfirmed && deletes > MASS_DELETE && deletes * 2 >= liveCount(next);
  next.heldDeletes = hold ? deletes : undefined;
  if (!hold && deletes === 0) next.deletesConfirmed = undefined;
  const seen = new Set<RecordKey>();
  const ops: PushOp[] = [];
  next.outbox = next.outbox.map((o) => {
    const key = keyOf(o.kind, o.id);
    if (seen.has(key) || ops.length >= max) return o;
    seen.add(key);
    if (hold && o.data === null && !o.sent) return o;
    if (!o.sent && !canSend(o)) return o;
    const sent: Op = o.sent ? o : { ...o, sent: true, base: next.base[key]?.rev ?? null };
    ops.push({ op: sent.op, kind: sent.kind, id: sent.id, base: sent.base ?? null, data: sent.data });
    return sent;
  });
  return { state: next, ops };
}

/** Settles a record the server has a different copy of: merge it, or record a conflict for the user. */
function reconcile(state: SyncState, key: RecordKey, remote: Versioned | null, changes: Changes, newId: () => string, now: Date) {
  const { kind, id } = parseKey(key);
  const ops = opsFor(state, key);
  const base = state.base[key]?.data ?? null;
  const last = ops.at(-1);
  const local = last ? last.data : base;
  state.outbox = state.outbox.filter((o) => !ops.includes(o));
  if (remote) state.base[key] = remote;
  else delete state.base[key];
  const result = mergeRecord(kind, base, local, remote?.data ?? null);
  if ("conflict" in result) {
    const conflict: Conflict = { key, kind, id, base, local, remote: remote?.data ?? null, remoteRev: remote?.rev ?? null, fields: result.conflict, at: now.toISOString() };
    state.conflicts = [...state.conflicts.filter((c) => c.key !== key), conflict];
    return;
  }
  if (!sameData(result.merged, local)) changes.set(key, result.merged);
  if (!sameData(result.merged, remote?.data ?? null)) state.outbox.push({ op: newId(), kind, id, data: result.merged });
}

export function applyPush(state: SyncState, results: PushResult[], newId: () => string, now = new Date()): { state: SyncState; changes: Changes } {
  const next = clone(state);
  const changes: Changes = new Map();
  for (const result of results) {
    const op = next.outbox.find((o) => o.op === result.op);
    if (!op) continue;
    const key = keyOf(op.kind, op.id);
    if (result.status === "applied") {
      next.outbox = next.outbox.filter((o) => o !== op);
      if ((next.base[key]?.rev ?? 0) < result.rev) next.base[key] = { rev: result.rev, data: op.data };
    } else {
      reconcile(next, key, result.rev === null ? null : { rev: result.rev, data: result.data }, changes, newId, now);
    }
  }
  return { state: next, changes };
}

export function applyPull(state: SyncState, records: RemoteRecord[], newId: () => string, now = new Date()): { state: SyncState; changes: Changes } {
  const next = clone(state);
  const changes: Changes = new Map();
  for (const record of records) {
    next.cursor = Math.max(next.cursor, record.rev);
    const key = keyOf(record.kind, record.id);
    if ((next.base[key]?.rev ?? 0) >= record.rev) continue;
    const remote = { rev: record.rev, data: record.data };
    const conflict = next.conflicts.find((c) => c.key === key);
    if (conflict) {
      next.base[key] = remote;
      next.conflicts = next.conflicts.map((c) => (c === conflict ? { ...c, remote: record.data, remoteRev: record.rev } : c));
    } else if (opsFor(next, key).length) {
      reconcile(next, key, remote, changes, newId, now);
    } else {
      next.base[key] = remote;
      changes.set(key, record.data);
    }
  }
  return { state: next, changes };
}

export type Resolution = "local" | "remote" | "both";

/**
 * Ends a conflict the way the user chose. "both" keeps the other device's copy under the original id and this
 * device's copy as a new record, so neither text is lost. `current` is the record on this device now, which may have
 * been edited since the conflict was found.
 */
export function resolve(
  state: SyncState,
  key: RecordKey,
  choice: Resolution,
  copy: (data: RecordData) => RecordData,
  current?: RecordData | null,
): { state: SyncState; changes: Changes } {
  const conflict = state.conflicts.find((c) => c.key === key);
  const changes: Changes = new Map();
  if (!conflict) return { state, changes };
  const next = clone(state);
  next.conflicts = next.conflicts.filter((c) => c !== conflict);
  if (choice !== "local") changes.set(key, conflict.remote);
  const local = current === undefined ? conflict.local : current;
  if (choice === "both" && local && conflict.remote) {
    const duplicate = copy(local);
    changes.set(keyOf(conflict.kind, String(duplicate.id)), duplicate);
  }
  return { state: next, changes };
}

/** Lets held deletions go out, or puts the deleted records back. */
export function releaseDeletes(state: SyncState, confirm: boolean): { state: SyncState; changes: Changes } {
  const next = clone(state);
  const changes: Changes = new Map();
  next.heldDeletes = undefined;
  if (confirm) next.deletesConfirmed = true;
  else {
    const held = next.outbox.filter((o) => o.data === null && !o.sent);
    next.outbox = next.outbox.filter((o) => !held.includes(o));
    for (const o of held) {
      const key = keyOf(o.kind, o.id);
      const restored = next.base[key]?.data ?? null;
      if (restored) changes.set(key, restored);
    }
  }
  return { state: next, changes };
}

export function pendingCount(state: SyncState): number {
  return new Set(state.outbox.map((o) => keyOf(o.kind, o.id))).size;
}

export interface SyncRun {
  state: SyncState;
  backend: SyncBackend;
  /** Synced records in the local workspace right now. */
  read: () => Map<RecordKey, RecordData>;
  /** Writes records from the server into the local workspace. */
  write: (changes: Changes) => void | Promise<void>;
  /** Persists sync state; awaited before every request so a crash mid-request retries the same ops. */
  save: (state: SyncState) => Promise<void>;
  newId: () => string;
  now?: () => Date;
}

/** One full exchange: send what is waiting, then fetch what other devices wrote. */
export async function syncOnce({ backend, read, write, save, newId, now = () => new Date(), ...run }: SyncRun): Promise<SyncState> {
  let state = run.state;
  const commit = async (next: { state: SyncState; changes: Changes }) => {
    state = next.state;
    if (next.changes.size) await write(next.changes);
    await save(state);
  };
  for (let round = 0; round < 20; round++) {
    state = capture(state, read(), newId);
    const batch = nextBatch(state);
    state = batch.state;
    await save(state);
    if (batch.ops.length === 0) break;
    const results = await backend.push(batch.ops);
    // Fold in edits made while the request was out, so the merge below never writes over them.
    state = capture(state, read(), newId);
    await commit(applyPush(state, results, newId, now()));
  }
  for (;;) {
    const records = await backend.pull(state.cursor, PULL_PAGE);
    if (records.length === 0) break;
    state = capture(state, read(), newId);
    await commit(applyPull(state, records, newId, now()));
    if (records.length < PULL_PAGE) break;
  }
  if (state.outbox.some((o) => !o.sent && !(state.heldDeletes && o.data === null) && canSend(o))) {
    state = capture(state, read(), newId);
    const batch = nextBatch(state);
    state = batch.state;
    await save(state);
    if (batch.ops.length) {
      const results = await backend.push(batch.ops);
      state = capture(state, read(), newId);
      await commit(applyPush(state, results, newId, now()));
    }
  }
  state = { ...state, lastSyncedAt: now().toISOString() };
  await save(state);
  return state;
}

export type { SyncKind };
