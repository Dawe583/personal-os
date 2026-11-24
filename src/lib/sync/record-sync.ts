"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { get, set } from "idb-keyval";
import { create, type StoreApi, type UseBoundStore } from "zustand";
import { downloadDeviceBackup } from "../backup-device";
import { catchUpWithStorage } from "../store";
import { applyPull, emptyState, MAX_RECORD_BYTES, pendingCount, releaseDeletes, resolve, syncOnce, type Changes } from "./engine";
import { parseKey, sameData } from "./records";
import type { Conflict, RecordData, RecordKey, SyncBackend, SyncState } from "./types";
import { canTouchWorkspace, exclusiveSync, syncLockSupported } from "./workspace";

const PAGE = 500;
const newId = () => crypto.randomUUID();

export type Counts = Record<string, number>;
export type StreamBackend = SyncBackend & { available(): Promise<boolean>; counts(): Promise<Counts> };

/** One opt-in record stream: which data it carries, where it is stored and how it reaches the server. */
export interface Stream<D> {
  key: string;
  read(): D;
  /** Saves remote changes on this device; throws when they could not be saved. */
  write(data: D): Promise<void>;
  empty(): D;
  records(data: D): Map<RecordKey, RecordData>;
  apply(data: D, changes: Changes): D;
  counts(data: D): Counts;
  isKind(kind: string): boolean;
  backend(db: SupabaseClient, account: string): Promise<StreamBackend>;
  /** Calls `changed` whenever the stream's local data changes; returns the unsubscribe. */
  watch(changed: () => void): () => void;
  downloadAside(data: D): void;
}

export interface Session {
  account: string;
  db: SupabaseClient;
}

interface Device {
  account: string;
  mode: "active" | "paused" | "review" | "switching";
  sync: SyncState;
}

export interface Preview {
  local: Counts;
  remote: Counts;
  merge: boolean;
  replacement?: { upserts: number; deletes: number };
}

export interface View {
  mode: "off" | "different" | Device["mode"];
  preview?: Preview;
  issue?: "unavailable" | "offline" | "error" | "changed" | "locked";
  syncing?: boolean;
  pending: number;
  invalid: number;
  conflicts: Conflict[];
  heldDeletes?: number;
  asides: number[];
}

const initial: View = { mode: "off", pending: 0, invalid: 0, conflicts: [], asides: [] };
const reviews = new Set<() => Promise<void>>();

/** Replaces the workspace wholesale; every stream first stops and asks to review it before syncing again. */
export function replaceWorkspaceWithSyncReview(task: () => Promise<boolean>) {
  return exclusiveSync(async () => {
    try {
      for (const markReview of reviews) await markReview();
      return await task();
    } catch {
      return false;
    }
  });
}

export function createStream<D>(stream: Stream<D>) {
  const aside = `${stream.key}:aside`;
  const useView = create<View>()(() => initial);
  let session: Session | undefined;
  let previewSource: { session: Session; data: D } | undefined;
  let running: Promise<void> | undefined;

  const getDevice = () => get<Device>(stream.key);
  const getAsides = async () => await get<D[]>(aside) ?? [];
  const count = (data: D) => Object.values(stream.counts(data)).reduce((a, b) => a + b, 0);

  function assertSession(s: Session) {
    if (s !== session) throw new Error("Sync session changed");
  }

  async function currentWorkspace(s: Session) {
    if (!canTouchWorkspace() || !await catchUpWithStorage()) throw new Error("Workspace not ready");
    assertSession(s);
    return stream.read();
  }

  function show(device: Device | undefined, s: Session) {
    if (s !== session) return;
    const own = device?.account === s.account ? device : undefined;
    useView.setState({
      mode: own?.mode ?? (device ? "different" : "off"),
      pending: own ? pendingCount(own.sync) : 0,
      invalid: [...stream.records(stream.read()).values()].filter((data) =>
        data.invalidLocal === true || new TextEncoder().encode(JSON.stringify(data)).length > MAX_RECORD_BYTES).length,
      conflicts: own?.sync.conflicts ?? [],
      heldDeletes: own?.sync.heldDeletes,
    });
  }

  function showError(s: Session, error: unknown) {
    if (s !== session) return;
    const code = (error as { code?: string } | undefined)?.code;
    useView.setState({ issue: code === "locked" ? "locked" : code === "42501" || code === "PGRST202" ? "unavailable" : navigator.onLine ? "error" : "offline" });
  }

  async function write(s: Session, data: D) {
    assertSession(s);
    if (!canTouchWorkspace()) throw new Error("Workspace not ready");
    await stream.write(data);
    assertSession(s);
  }

  function writeChanges(s: Session, changes: Changes) {
    return changes.size ? write(s, stream.apply(stream.read(), changes)) : undefined;
  }

  async function run(s: Session) {
    try {
      await exclusiveSync(async () => {
        if (s !== session || !canTouchWorkspace()) return;
        const device = await getDevice();
        const asides = await getAsides();
        if (s !== session) return;
        show(device, s);
        useView.setState({ asides: asides.map(count) });
        if (device?.account !== s.account || device.mode !== "active") return;
        const backend = await stream.backend(s.db, s.account);
        if (!await backend.available()) {
          if (s === session) useView.setState({ issue: "unavailable" });
          return;
        }
        await currentWorkspace(s);
        useView.setState({ syncing: true, issue: undefined, preview: undefined });
        const next = await syncOnce({
          state: device.sync,
          backend: {
            push: (ops) => { assertSession(s); return backend.push(ops); },
            pull: (cursor, limit) => { assertSession(s); return backend.pull(cursor, limit); },
          },
          read: () => { assertSession(s); return stream.records(stream.read()); },
          write: (changes) => writeChanges(s, changes),
          save: (sync) => { assertSession(s); return set(stream.key, { ...device, sync }); },
          newId,
        });
        show({ ...device, sync: next }, s);
      });
    } catch (error) {
      showError(s, error);
    } finally {
      if (s === session) useView.setState({ syncing: false });
    }
  }

  function syncNow() {
    if (!session || !syncLockSupported()) return Promise.resolve();
    if (running) return running;
    const s = session;
    running = run(s).finally(() => {
      running = undefined;
      if (session && session !== s) void syncNow();
    });
    return running;
  }

  function setSession(db: SupabaseClient | undefined, account?: string) {
    if (session?.db === db && session?.account === account) return;
    session = db && account ? { db, account } : undefined;
    previewSource = undefined;
    useView.setState({ ...initial, issue: undefined, preview: undefined, heldDeletes: undefined, syncing: false });
    if (session && !syncLockSupported()) useView.setState({ issue: "unavailable" });
    else void syncNow();
  }

  function start() {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const soon = () => {
      if (!session) return;
      clearTimeout(timer);
      timer = setTimeout(() => void syncNow(), 1500);
    };
    const wake = () => {
      if (document.visibilityState === "visible") void syncNow();
    };
    const unsubscribe = stream.watch(soon);
    const interval = setInterval(wake, 30_000);
    window.addEventListener("focus", wake);
    window.addEventListener("online", wake);
    document.addEventListener("visibilitychange", wake);
    return () => {
      setSession(undefined);
      clearTimeout(timer);
      clearInterval(interval);
      unsubscribe();
      window.removeEventListener("focus", wake);
      window.removeEventListener("online", wake);
      document.removeEventListener("visibilitychange", wake);
    };
  }

  function replacementDiff(sync: SyncState, data: D) {
    const local = stream.records(data);
    return {
      upserts: [...local].filter(([key, value]) => !value.invalidLocal && !sameData(value, sync.base[key]?.data)).length,
      deletes: Object.entries(sync.base).filter(([key, row]) => row.data !== null && !local.has(key)).length,
    };
  }

  async function preview() {
    const s = session;
    if (!s || !syncLockSupported()) return;
    previewSource = undefined;
    useView.setState({ preview: undefined, issue: undefined });
    try {
      await exclusiveSync(async () => {
        const device = await getDevice();
        const data = await currentWorkspace(s);
        show(device, s);
        if (device?.account === s.account && device.mode === "active") return;
        const backend = await stream.backend(s.db, s.account);
        if (!await backend.available()) {
          if (s === session) useView.setState({ issue: "unavailable" });
          return;
        }
        const remote = await backend.counts();
        assertSession(s);
        previewSource = { session: s, data };
        useView.setState({ preview: {
          local: stream.counts(data),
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
    const backend = await stream.backend(s.db, s.account);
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
    return { sync, data: stream.apply(stream.empty(), changes) };
  }

  async function begin(mode: "merge" | "account") {
    const s = session;
    const review = previewSource;
    if (!s || review?.session !== s || !syncLockSupported()) return;
    try {
      await exclusiveSync(async () => {
        const device = await getDevice();
        const data = await currentWorkspace(s);
        if (review !== previewSource || !sameData(data, review.data) || (device?.account === s.account && device.mode === "active")) {
          previewSource = undefined;
          useView.setState({ preview: undefined, issue: "changed" });
          return;
        }
        if (mode === "merge" && device && (device.account !== s.account || device.mode === "switching")) return;
        const backend = await stream.backend(s.db, s.account);
        if (!await backend.available()) {
          if (s === session) useView.setState({ preview: undefined, issue: "unavailable" });
          return;
        }
        assertSession(s);
        let sync = device?.sync ?? emptyState(s.account);
        if (mode === "account") {
          const remote = await accountCopy(s);
          if (!sameData(data, await currentWorkspace(s))) {
            previewSource = undefined;
            useView.setState({ preview: undefined, issue: "changed" });
            return;
          }
          const asides = await getAsides();
          assertSession(s);
          downloadDeviceBackup();
          if (count(data) && !asides.some((aside) => sameData(aside, data))) {
            asides.push(data);
            await set(aside, asides);
          }
          assertSession(s);
          // On a crash or a failed write, this cannot be resumed as a merge under any account.
          await set(stream.key, { account: device?.account ?? s.account, sync, mode: "switching" } satisfies Device);
          if (!sameData(data, await currentWorkspace(s))) {
            previewSource = undefined;
            useView.setState({ preview: undefined, issue: "changed", mode: "switching" });
            return;
          }
          await write(s, remote.data);
          sync = remote.sync;
          useView.setState({ asides: asides.map(count) });
        } else {
          if (!sameData(data, await currentWorkspace(s))) {
            previewSource = undefined;
            useView.setState({ preview: undefined, issue: "changed" });
            return;
          }
          downloadDeviceBackup();
        }
        assertSession(s);
        const next: Device = { account: s.account, mode: "active", sync };
        await set(stream.key, next);
        previewSource = undefined;
        if (s === session) {
          show(next, s);
          useView.setState({ preview: undefined, issue: undefined });
        }
      });
      await syncNow();
    } catch (error) {
      showError(s, error);
    }
  }

  async function pause() {
    if (!session) return;
    // Ignore a response already in flight; the persisted frozen outbox can be retried on resume.
    const s = session = { ...session };
    previewSource = undefined;
    useView.setState({ syncing: false, preview: undefined });
    try {
      await exclusiveSync(async () => {
        const device = await getDevice();
        if (s !== session || device?.account !== s.account || device.mode !== "active") return;
        const next = { ...device, mode: "paused" } satisfies Device;
        await set(stream.key, next);
        show(next, s);
      });
    } catch (error) {
      showError(s, error);
    }
  }

  async function markReview() {
    const device = await getDevice();
    previewSource = undefined;
    if (device && device.mode !== "switching") {
      const next = { ...device, mode: "review" } satisfies Device;
      await set(stream.key, next);
      if (session) {
        show(next, session);
        useView.setState({ preview: undefined });
      }
    }
  }
  reviews.add(markReview);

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
        await set(stream.key, { ...device, sync: next.state });
        show({ ...device, sync: next.state }, s);
      });
      await syncNow();
    } catch (error) {
      showError(s, error);
    }
  }

  function resolveConflict(key: RecordKey, choice: "local" | "remote") {
    if (!stream.isKind(parseKey(key).kind) || (choice !== "local" && choice !== "remote")) return;
    return change((sync) => resolve(sync, key, choice, (data) => data));
  }

  function confirmDeletes(confirm: boolean) {
    return change((sync) => releaseDeletes(sync, confirm));
  }

  async function downloadAside(index: number) {
    const copy = (await getAsides())[index];
    if (copy) stream.downloadAside(copy);
  }

  return { useView, syncNow, setSession, start, preview, begin, pause, resolveConflict, confirmDeletes, downloadAside };
}
