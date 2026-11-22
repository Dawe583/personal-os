"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { get, set } from "idb-keyval";
import { create } from "zustand";
import { downloadDeviceBackup } from "../backup-device";
import { catchUpWithStorage, DB_KEY, saveWorkspace, snapshot, useStore } from "../store";
import { applyPull, emptyState, MAX_RECORD_BYTES, pendingCount, releaseDeletes, resolve, syncOnce, type Changes } from "./engine";
import { extraBackend, type ExtraCounts } from "./extra-backend";
import { applyExtraRecords, extraRecords, isExtraKind, type ExtraData } from "./extra-records";
import { parseKey, sameData } from "./records";
import type { Conflict, RecordKey, SyncState } from "./types";
import { canTouchWorkspace, exclusiveSync, syncLockSupported } from "./workspace";

const KEY = `${DB_KEY}:sync-extra:v1`;
const ASIDE = `${KEY}:aside`;
const PAGE = 500;
const newId = () => crypto.randomUUID();

interface Device {
  account: string;
  mode: "active" | "paused" | "review" | "switching";
  sync: SyncState;
}

interface Session {
  account: string;
  db: SupabaseClient;
}

interface Preview {
  local: ExtraCounts;
  remote: ExtraCounts;
  merge: boolean;
  replacement?: { upserts: number; deletes: number };
}

interface View {
  mode: "off" | "different" | Device["mode"];
  preview?: Preview;
  issue?: "unavailable" | "offline" | "error" | "changed";
  syncing?: boolean;
  pending: number;
  invalid: number;
  conflicts: Conflict[];
  heldDeletes?: number;
  asides: number[];
}

const initial: View = { mode: "off", pending: 0, invalid: 0, conflicts: [], asides: [] };
export const useExtraSync = create<View>()(() => initial);
let session: Session | undefined;
let previewSource: { session: Session; data: ExtraData } | undefined;
let running: Promise<void> | undefined;

const extraData = (): ExtraData => {
  const { habits, goals } = useStore.getState();
  return { habits, goals };
};
const getDevice = () => get<Device>(KEY);
const getAsides = async () => await get<ExtraData[]>(ASIDE) ?? [];
const count = (data: ExtraData) => data.habits.length + data.goals.length;

function assertSession(s: Session) {
  if (s !== session) throw new Error("Sync session changed");
}

async function currentWorkspace(s: Session) {
  if (!canTouchWorkspace() || !await catchUpWithStorage()) throw new Error("Workspace not ready");
  assertSession(s);
  return extraData();
}

function show(device: Device | undefined, s: Session) {
  if (s !== session) return;
  const own = device?.account === s.account ? device : undefined;
  useExtraSync.setState({
    mode: own?.mode ?? (device ? "different" : "off"),
    pending: own ? pendingCount(own.sync) : 0,
    invalid: [...extraRecords(extraData()).values()].filter((data) =>
      data.invalidLocal === true || new TextEncoder().encode(JSON.stringify(data)).length > MAX_RECORD_BYTES).length,
    conflicts: own?.sync.conflicts ?? [],
    heldDeletes: own?.sync.heldDeletes,
  });
}

function showError(s: Session, error: unknown) {
  if (s !== session) return;
  const code = (error as { code?: string } | undefined)?.code;
  useExtraSync.setState({ issue: code === "42501" || code === "PGRST202" ? "unavailable" : navigator.onLine ? "error" : "offline" });
}

async function write(s: Session, data: ExtraData) {
  assertSession(s);
  if (!canTouchWorkspace()) throw new Error("Workspace not ready");
  useStore.setState(data);
  if (!await saveWorkspace()) throw new Error("Workspace not saved");
  assertSession(s);
}

function writeChanges(s: Session, changes: Changes) {
  return changes.size ? write(s, applyExtraRecords(extraData(), changes)) : undefined;
}

async function run(s: Session) {
  try {
    await exclusiveSync(async () => {
      if (s !== session || !canTouchWorkspace()) return;
      const device = await getDevice();
      const asides = await getAsides();
      if (s !== session) return;
      show(device, s);
      useExtraSync.setState({ asides: asides.map(count) });
      if (device?.account !== s.account || device.mode !== "active") return;
      const backend = extraBackend(s.db, s.account);
      if (!await backend.available()) {
        if (s === session) useExtraSync.setState({ issue: "unavailable" });
        return;
      }
      await currentWorkspace(s);
      useExtraSync.setState({ syncing: true, issue: undefined, preview: undefined });
      const next = await syncOnce({
        state: device.sync,
        backend: {
          push: (ops) => { assertSession(s); return backend.push(ops); },
          pull: (cursor, limit) => { assertSession(s); return backend.pull(cursor, limit); },
        },
        read: () => { assertSession(s); return extraRecords(extraData()); },
        write: (changes) => writeChanges(s, changes),
        save: (sync) => { assertSession(s); return set(KEY, { ...device, sync }); },
        newId,
      });
      show({ ...device, sync: next }, s);
    });
  } catch (error) {
    showError(s, error);
  } finally {
    if (s === session) useExtraSync.setState({ syncing: false });
  }
}

export function syncExtraNow() {
  if (!session || !syncLockSupported()) return Promise.resolve();
  if (running) return running;
  const s = session;
  running = run(s).finally(() => {
    running = undefined;
    if (session && session !== s) void syncExtraNow();
  });
  return running;
}

export function setExtraSession(db: SupabaseClient | undefined, account?: string) {
  if (session?.db === db && session?.account === account) return;
  session = db && account ? { db, account } : undefined;
  previewSource = undefined;
  useExtraSync.setState({ ...initial, issue: undefined, preview: undefined, heldDeletes: undefined, syncing: false });
  if (session && !syncLockSupported()) useExtraSync.setState({ issue: "unavailable" });
  else void syncExtraNow();
}

export function startExtraSync() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const soon = () => {
    if (!session) return;
    clearTimeout(timer);
    timer = setTimeout(() => void syncExtraNow(), 1500);
  };
  const wake = () => {
    if (document.visibilityState === "visible") void syncExtraNow();
  };
  const unsubscribe = useStore.subscribe((s, prev) => {
    if ((s.hydrated && !prev.hydrated) || s.habits !== prev.habits || s.goals !== prev.goals) soon();
  });
  const interval = setInterval(wake, 30_000);
  window.addEventListener("focus", wake);
  window.addEventListener("online", wake);
  document.addEventListener("visibilitychange", wake);
  return () => {
    setExtraSession(undefined);
    clearTimeout(timer);
    clearInterval(interval);
    unsubscribe();
    window.removeEventListener("focus", wake);
    window.removeEventListener("online", wake);
    document.removeEventListener("visibilitychange", wake);
  };
}

function replacementDiff(sync: SyncState, data: ExtraData) {
  const local = extraRecords(data);
  return {
    upserts: [...local].filter(([key, value]) => !value.invalidLocal && !sameData(value, sync.base[key]?.data)).length,
    deletes: Object.entries(sync.base).filter(([key, row]) => row.data !== null && !local.has(key)).length,
  };
}

export async function previewExtra() {
  const s = session;
  if (!s || !syncLockSupported()) return;
  previewSource = undefined;
  useExtraSync.setState({ preview: undefined, issue: undefined });
  try {
    await exclusiveSync(async () => {
      const device = await getDevice();
      const data = await currentWorkspace(s);
      show(device, s);
      if (device?.account === s.account && device.mode === "active") return;
      const backend = extraBackend(s.db, s.account);
      if (!await backend.available()) {
        if (s === session) useExtraSync.setState({ issue: "unavailable" });
        return;
      }
      const remote = await backend.counts();
      assertSession(s);
      previewSource = { session: s, data };
      useExtraSync.setState({ preview: {
        local: { habit: data.habits.length, goal: data.goals.length },
        remote,
        merge: !device || (device.account === s.account && device.mode !== "switching"),
        replacement: device?.account === s.account && device.mode === "review" ? replacementDiff(device.sync, data) : undefined,
      } });
    });
  } catch (error) {
    showError(s, error);
  }
}

async function accountCopy(s: Session) {
  const backend = extraBackend(s.db, s.account);
  let sync = emptyState(s.account);
  const changes: Changes = new Map();
  for (;;) {
    assertSession(s);
    const page = await backend.pull(sync.cursor, PAGE);
    const result = applyPull(sync, page, newId);
    sync = result.state;
    for (const [key, value] of result.changes) changes.set(key, value);
    if (page.length < PAGE) break;
  }
  assertSession(s);
  return { sync, data: applyExtraRecords({ habits: [], goals: [] }, changes) };
}

export async function beginExtra(mode: "merge" | "account") {
  const s = session;
  const review = previewSource;
  if (!s || review?.session !== s || !syncLockSupported()) return;
  try {
    await exclusiveSync(async () => {
      const device = await getDevice();
      const data = await currentWorkspace(s);
      if (review !== previewSource || !sameData(data, review.data) || (device?.account === s.account && device.mode === "active")) {
        previewSource = undefined;
        useExtraSync.setState({ preview: undefined, issue: "changed" });
        return;
      }
      if (mode === "merge" && device && (device.account !== s.account || device.mode === "switching")) return;
      const backend = extraBackend(s.db, s.account);
      if (!await backend.available()) {
        if (s === session) useExtraSync.setState({ preview: undefined, issue: "unavailable" });
        return;
      }
      assertSession(s);
      let sync = device?.sync ?? emptyState(s.account);
      if (mode === "account") {
        const remote = await accountCopy(s);
        if (!sameData(data, await currentWorkspace(s))) {
          previewSource = undefined;
          useExtraSync.setState({ preview: undefined, issue: "changed" });
          return;
        }
        const asides = await getAsides();
        assertSession(s);
        downloadDeviceBackup();
        if (count(data) && !asides.some((aside) => sameData(aside, data))) {
          asides.push(data);
          await set(ASIDE, asides);
        }
        assertSession(s);
        // On a crash or a failed write, this cannot be resumed as a merge under any account.
        await set(KEY, { account: device?.account ?? s.account, sync, mode: "switching" } satisfies Device);
        if (!sameData(data, await currentWorkspace(s))) {
          previewSource = undefined;
          useExtraSync.setState({ preview: undefined, issue: "changed", mode: "switching" });
          return;
        }
        await write(s, remote.data);
        sync = remote.sync;
        useExtraSync.setState({ asides: asides.map(count) });
      } else {
        if (!sameData(data, await currentWorkspace(s))) {
          previewSource = undefined;
          useExtraSync.setState({ preview: undefined, issue: "changed" });
          return;
        }
        downloadDeviceBackup();
      }
      assertSession(s);
      const next: Device = { account: s.account, mode: "active", sync };
      await set(KEY, next);
      previewSource = undefined;
      if (s === session) {
        show(next, s);
        useExtraSync.setState({ preview: undefined, issue: undefined });
      }
    });
    await syncExtraNow();
  } catch (error) {
    showError(s, error);
  }
}

export async function pauseExtra() {
  if (!session) return;
  // Ignore a response already in flight; the persisted frozen outbox can be retried on resume.
  const s = session = { ...session };
  previewSource = undefined;
  useExtraSync.setState({ syncing: false, preview: undefined });
  try {
    await exclusiveSync(async () => {
      const device = await getDevice();
      if (s !== session || device?.account !== s.account || device.mode !== "active") return;
      const next = { ...device, mode: "paused" } satisfies Device;
      await set(KEY, next);
      show(next, s);
    });
  } catch (error) {
    showError(s, error);
  }
}

export function replaceWorkspaceWithSyncReview(task: () => Promise<boolean>) {
  return exclusiveSync(async () => {
    try {
      const device = await getDevice();
      previewSource = undefined;
      if (device && device.mode !== "switching") {
        const next = { ...device, mode: "review" } satisfies Device;
        await set(KEY, next);
        if (session) {
          show(next, session);
          useExtraSync.setState({ preview: undefined });
        }
      }
      return await task();
    } catch {
      return false;
    }
  });
}

async function change(update: (state: SyncState) => { state: SyncState; changes: Changes }) {
  const s = session;
  if (!s || !syncLockSupported()) return;
  try {
    await exclusiveSync(async () => {
      const device = await getDevice();
      if (device?.account !== s.account || device.mode !== "active") return;
      await currentWorkspace(s);
      const next = update(device.sync);
      await writeChanges(s, next.changes);
      assertSession(s);
      await set(KEY, { ...device, sync: next.state });
      show({ ...device, sync: next.state }, s);
    });
    await syncExtraNow();
  } catch (error) {
    showError(s, error);
  }
}

export function resolveExtra(key: RecordKey, choice: "local" | "remote") {
  if (!isExtraKind(parseKey(key).kind) || (choice !== "local" && choice !== "remote")) return;
  return change((sync) => resolve(sync, key, choice, (data) => data));
}

export function confirmExtraDeletes(confirm: boolean) {
  return change((sync) => releaseDeletes(sync, confirm));
}

export async function downloadExtraAside(index: number) {
  const aside = (await getAsides())[index];
  if (aside) downloadDeviceBackup({ ...snapshot(useStore.getState()), ...aside });
}
