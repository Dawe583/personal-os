"use client";

import type { SupabaseClient, User } from "@supabase/supabase-js";
import { del, get, set } from "idb-keyval";
import { create } from "zustand";
import { downloadDeviceBackup } from "../backup-device";
import { catchUpWithStorage, DB_KEY, saveWorkspace, useStore } from "../store";
import { uid } from "../utils";
import { stopPush } from "../web-push/device";
import { capture, emptyState, pendingCount, releaseDeletes, resolve, syncOnce, type Changes, type Resolution } from "./engine";
import { pauseExtra, setExtraSession, startExtraSync } from "./extra-client";
import { forgetVaultKey, pauseVault, setVaultSession, startVaultSync } from "./vault-client";
import { applyRecords, recordsOf, sameData, type SyncedData } from "./records";
import { remoteCounts, supabase, supabaseBackend, syncConfigured } from "./supabase";
import type { Conflict, LegacySyncKind, RecordData, RecordKey, SyncState } from "./types";
import { canTouchWorkspace, exclusiveSync as exclusive } from "./workspace";

export const SYNC_KEY = `${DB_KEY}:sync`;
/** This device's records set aside by "use the account's data", kept until the user adds them back or discards them. */
const ASIDE_KEY = `${DB_KEY}:sync-aside`;

export type SyncPhase = "off" | "loading" | "signedOut" | "setup" | "syncing" | "synced" | "offline" | "error";

export interface SyncStatus {
  phase: SyncPhase;
  email?: string;
  pending: number;
  conflicts: Conflict[];
  heldDeletes?: number;
  lastSyncedAt?: string;
  /** Records on this device and in the account, shown before the first sync. */
  preview?: { local: Record<LegacySyncKind, number>; remote: Record<LegacySyncKind, number> };
  /** Records set aside on this device at the first sync. */
  aside?: number;
}

export const useSync = create<SyncStatus>()(() => ({ phase: syncConfigured ? "loading" : "off", pending: 0, conflicts: [] }));

let db: SupabaseClient | undefined;
let user: User | undefined;
let running: Promise<void> | undefined;
let again = false;

function show(state: SyncState | undefined, patch: Partial<SyncStatus> = {}) {
  useSync.setState({
    pending: !state ? 0 : useStore.getState().hydrated ? pendingCount(capture(state, recordsOf(useStore.getState()), uid)) : pendingCount(state),
    conflicts: state?.conflicts ?? [],
    heldDeletes: state?.heldDeletes,
    lastSyncedAt: state?.lastSyncedAt,
    ...patch,
  });
}

async function loadState(): Promise<SyncState | undefined> {
  const state = (await get(SYNC_KEY)) as SyncState | undefined;
  return state?.version === 1 && state.account === user?.id ? state : undefined;
}

/** Applies downloaded records and saves the workspace before the sync checkpoint can move past them. */
async function writeRecords(changes: Changes) {
  if (changes.size === 0) return;
  const s = useStore.getState();
  useStore.setState(applyRecords({ projects: s.projects, tasks: s.tasks, notes: s.notes }, changes));
  if (!(await saveWorkspace())) throw new Error("Workspace not saved");
}

async function run() {
  if (!db || !user || !canTouchWorkspace()) return;
  const backend = supabaseBackend(db);
  let needsSetup = false;
  await exclusive(async () => {
    const state = await loadState();
    if (!state) {
      needsSetup = true;
      return;
    }
    // Another tab may have written synced records; compare against those, not this tab's older copy.
    if (!(await catchUpWithStorage())) return;
    useSync.setState({ phase: "syncing" });
    let latest = state;
    try {
      latest = await syncOnce({
        state,
        backend,
        read: () => recordsOf(useStore.getState()),
        write: writeRecords,
        save: async (next) => {
          latest = next;
          await set(SYNC_KEY, next);
        },
        newId: () => crypto.randomUUID(),
      });
      show(latest, { phase: "synced" });
    } catch {
      show(latest, { phase: navigator.onLine ? "error" : "offline" });
    }
  });
  // The first-sync preview failed (offline or error): try it again.
  if (needsSetup && !useSync.getState().preview && user) await onUser(user);
}

/** Syncs now, or right after the exchange already in progress. */
export function syncNow(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    try {
      do {
        again = false;
        await run();
      } while (again);
    } finally {
      running = undefined;
    }
  })();
  return running;
}

function counts(data: SyncedData): Record<LegacySyncKind, number> {
  return { project: data.projects.length, task: data.tasks.length, note: data.notes.length };
}

/** Adds `extra` to `current`; a record whose id is taken by a different record is kept under a new id, and its tasks follow a moved project. */
function addAll(current: SyncedData, extra: SyncedData): SyncedData {
  const moved = new Map<string, string>();
  const add = <T extends { id: string }>(into: T[], more: T[], track = false) => {
    const byId = new Map(into.map((r) => [r.id, r]));
    const added = more.flatMap((r) => {
      const taken = byId.get(r.id);
      if (taken === undefined) return [r];
      if (sameData(taken, r)) return [];
      const id = uid();
      if (track) moved.set(r.id, id);
      return [{ ...r, id }];
    });
    return [...into, ...added];
  };
  const projects = add(current.projects, extra.projects, true);
  const follow = <T extends { projectId?: string }>(r: T): T => (r.projectId && moved.has(r.projectId) ? { ...r, projectId: moved.get(r.projectId) } : r);
  return { projects, tasks: add(current.tasks, extra.tasks.map(follow)), notes: add(current.notes, extra.notes) };
}

function total(data: SyncedData): number {
  return data.projects.length + data.tasks.length + data.notes.length;
}

async function onUser(next: User | undefined) {
  user = next;
  if (!next || !db) {
    useSync.setState({ phase: "signedOut", email: undefined, pending: 0, conflicts: [], heldDeletes: undefined, preview: undefined });
    return;
  }
  const state = await loadState();
  if (state) {
    const aside = (await get(ASIDE_KEY)) as SyncedData | undefined;
    show(state, { phase: "synced", email: next.email, preview: undefined, aside: aside ? total(aside) : undefined });
    void syncNow();
    return;
  }
  useSync.setState({ phase: "setup", email: next.email, pending: 0, conflicts: [] });
  try {
    useSync.setState({ preview: { local: counts(useStore.getState()), remote: await remoteCounts(db) } });
  } catch {
    useSync.setState({ phase: navigator.onLine ? "error" : "offline" });
  }
}

/** Starts sync for a signed-in account; without a configured project this does nothing. */
export function startSync(): () => void {
  if (!syncConfigured) return () => {};
  const stopExtra = startExtraSync();
  const stopVault = startVaultSync();
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let unsubscribeAuth: (() => void) | undefined;
  const soon = (ms = 1500) => {
    clearTimeout(timer);
    timer = setTimeout(() => void syncNow(), ms);
  };
  void supabase().then(async (client) => {
    if (stopped) return;
    db = client;
    const { data } = client.auth.onAuthStateChange((event, session) => {
      setExtraSession(client, session?.user.id);
      setVaultSession(client, session?.user.id);
      if (event === "TOKEN_REFRESHED" && session?.user.id === user?.id) return;
      // Supabase asks not to await other calls inside this callback.
      setTimeout(() => void onUser(session?.user ?? undefined), 0);
    });
    unsubscribeAuth = () => data.subscription.unsubscribe();
  });
  const unsubscribe = useStore.subscribe((s, prev) => {
    if (!user) return;
    if (s.hydrated && !prev.hydrated) {
      if (useSync.getState().phase === "setup") void onUser(user);
      else soon(0);
    } else if (s.projects !== prev.projects || s.tasks !== prev.tasks || s.notes !== prev.notes) soon();
  });
  const wake = () => {
    if (document.visibilityState === "visible") soon(0);
  };
  const interval = setInterval(wake, 30_000);
  window.addEventListener("online", wake);
  window.addEventListener("focus", wake);
  document.addEventListener("visibilitychange", wake);
  return () => {
    stopped = true;
    stopExtra();
    stopVault();
    clearTimeout(timer);
    clearInterval(interval);
    unsubscribe();
    unsubscribeAuth?.();
    window.removeEventListener("online", wake);
    window.removeEventListener("focus", wake);
    document.removeEventListener("visibilitychange", wake);
  };
}

function redirectTo() {
  return `${location.origin}/settings`;
}

/** Emails a sign-in link that also carries a one-time code, for a phone whose mail app opens another browser. */
export async function sendSignInEmail(email: string): Promise<void> {
  const { error } = await (await supabase()).auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTo() } });
  if (error) throw error;
}

export async function verifySignInCode(email: string, token: string): Promise<void> {
  const { error } = await (await supabase()).auth.verifyOtp({ email, token, type: "email" });
  if (error) throw error;
}

/**
 * First sync on this device, after a backup download. "merge" uploads this device's projects, tasks and notes
 * next to the account's; "account" sets them aside and takes the account's instead.
 */
export async function beginSync(mode: "merge" | "account"): Promise<void> {
  if (!user || !canTouchWorkspace()) return;
  downloadDeviceBackup();
  const account = user.id;
  let aside: number | undefined;
  await exclusive(async () => {
    if (mode === "account") {
      // The backup download can be cancelled, so keep a copy on the device too.
      const { projects, tasks, notes } = useStore.getState();
      const earlier = (await get(ASIDE_KEY)) as SyncedData | undefined;
      const data = earlier ? addAll(earlier, { projects, tasks, notes }) : { projects, tasks, notes };
      if (total(data)) {
        await set(ASIDE_KEY, data);
        aside = total(data);
      }
      useStore.setState({ projects: [], tasks: [], notes: [] });
    }
    await set(SYNC_KEY, emptyState(account));
  });
  useSync.setState({ preview: undefined, aside });
  await syncNow();
}

async function change(update: (state: SyncState) => { state: SyncState; changes: Changes }) {
  await exclusive(async () => {
    const state = await loadState();
    if (!state) return;
    if (!(await catchUpWithStorage())) return;
    const next = update(state);
    await writeRecords(next.changes);
    await set(SYNC_KEY, next.state);
    show(next.state);
  });
  await syncNow();
}

/** Ends a conflict; "both" keeps this device's copy as a new record named with `suffix`. */
export function resolveConflict(key: RecordKey, choice: Resolution, suffix: string): Promise<void> {
  const copy = (data: RecordData): RecordData => {
    const named = "name" in data ? { name: `${data.name} ${suffix}` } : { title: `${data.title} ${suffix}` };
    return { ...data, ...named, id: uid() };
  };
  return change((state) => resolve(state, key, choice, copy, recordsOf(useStore.getState()).get(key) ?? null));
}

/** Adds the records set aside at the first sync back to the workspace (as new records for every device), or drops them. */
export async function restoreAside(keep: boolean): Promise<void> {
  if (keep && !canTouchWorkspace()) return;
  await exclusive(async () => {
    const aside = (await get(ASIDE_KEY)) as SyncedData | undefined;
    if (keep && aside) {
      const { projects, tasks, notes } = useStore.getState();
      useStore.setState(addAll({ projects, tasks, notes }, aside));
      if (!(await saveWorkspace())) return;
    }
    await del(ASIDE_KEY);
    useSync.setState({ aside: undefined });
  });
  if (keep) await syncNow();
}

export function confirmDeletes(confirm: boolean): Promise<void> {
  return change((state) => releaseDeletes(state, confirm));
}

/** Signs out and forgets the synced copy's bookkeeping; the workspace stays on this device. */
export async function signOut(): Promise<void> {
  await pauseExtra();
  setExtraSession(undefined);
  await pauseVault();
  setVaultSession(undefined);
  await forgetVaultKey();
  await stopPush().catch(() => {});
  await exclusive(async () => {
    await del(SYNC_KEY);
  });
  useSync.setState({ aside: undefined });
  await (await supabase()).auth.signOut();
}

export { syncConfigured };
