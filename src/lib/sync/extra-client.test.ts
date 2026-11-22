import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { emptyData } from "../seed";
import type { AppData, Habit } from "../types";
import { beginExtra, pauseExtra, previewExtra, replaceWorkspaceWithSyncReview, setExtraSession, syncExtraNow, useExtraSync } from "./extra-client";
import { MemoryServer } from "./memory-backend";
import { toData } from "./records";
import type { PushOp } from "./types";

const { storage, workspace, save, download } = vi.hoisted(() => ({
  storage: new Map<string, unknown>(),
  workspace: {
    current: {} as AppData & { hydrated: boolean; saveStatus: "saved" },
  },
  save: vi.fn(async () => true),
  download: vi.fn(),
}));

vi.mock("idb-keyval", () => ({
  get: async (key: string) => structuredClone(storage.get(key)),
  set: async (key: string, value: unknown) => void storage.set(key, structuredClone(value)),
}));
vi.mock("../store", () => ({
  DB_KEY: "workspace",
  useStore: {
    getState: () => workspace.current,
    setState: (patch: Partial<AppData>) => { workspace.current = { ...workspace.current, ...patch }; },
  },
  catchUpWithStorage: async () => true,
  saveWorkspace: save,
  snapshot: (data: AppData) => data,
}));
vi.mock("../backup-device", () => ({ downloadDeviceBackup: download }));

const habit = (id: string): Habit => ({ id, name: id, log: [], days: [1], color: "blue", emoji: "R", createdAt: "2026-11-22T01:00:00.000Z" });

function backend(owner: string, enabled = true) {
  const server = new MemoryServer();
  const rpc = vi.fn(async (name: string, args: { expected_owner: string; after_rev?: number; page_size?: number; ops?: PushOp[] }) => {
    if (args.expected_owner !== owner) return { error: { code: "42501" } };
    if (name === "sync_extra_available") return { data: enabled };
    if (name === "sync_extra_counts") return { data: {
      habit: server.pull(0, 500).filter((record) => record.kind === "habit" && record.data).length,
      goal: server.pull(0, 500).filter((record) => record.kind === "goal" && record.data).length,
    } };
    if (name === "sync_extra_push") return { data: server.push(args.ops!) };
    if (name === "sync_extra_pull") return { data: server.pull(args.after_rev!, args.page_size!) };
    throw new Error("unexpected RPC");
  });
  const db = { rpc } as unknown as SupabaseClient;
  const calls = () => rpc.mock.calls.map(([name]) => name);
  return { db, server, rpc, calls };
}

async function activate(db: SupabaseClient, account: string) {
  setExtraSession(db, account);
  await syncExtraNow();
  await previewExtra();
  await beginExtra("merge");
}

describe("sync extension consent", () => {
  beforeEach(() => {
    storage.clear();
    download.mockClear();
    save.mockReset().mockResolvedValue(true);
    workspace.current = { ...emptyData(), habits: [habit("local")], hydrated: true, saveStatus: "saved" };
    let queued = Promise.resolve<unknown>(undefined);
    vi.stubGlobal("navigator", { onLine: true, locks: { request: <T>(_name: string, task: () => Promise<T>) => {
      const result = queued.then(task);
      queued = result.catch(() => undefined);
      return result;
    } } });
  });

  afterEach(async () => {
    await syncExtraNow();
    setExtraSession(undefined);
    vi.unstubAllGlobals();
  });

  it("makes no extension requests on sign-in and only previews counts before approval", async () => {
    const { db, calls, server } = backend("a");
    setExtraSession(db, "a");
    await syncExtraNow();
    await beginExtra("merge");
    expect(calls()).toEqual([]);
    await previewExtra();
    expect(calls()).toEqual(["sync_extra_available", "sync_extra_counts"]);
    expect(useExtraSync.getState().preview).toMatchObject({ local: { habit: 1 }, remote: { habit: 0 } });
    await beginExtra("merge");
    expect(download).toHaveBeenCalledOnce();
    expect(server.records.get("habit:local")?.data).toEqual(habit("local"));
  });

  it("does not upload when the server gate is off", async () => {
    const { db, calls } = backend("a", false);
    await activate(db, "a");
    expect(calls()).toEqual(["sync_extra_available"]);
    expect(useExtraSync.getState()).toMatchObject({ mode: "off", issue: "unavailable" });
  });

  it("does not merge the previous account's retained local records into another account", async () => {
    const a = backend("a");
    const b = backend("b");
    await activate(a.db, "a");
    b.server.push([{ kind: "habit", id: "b", data: toData(habit("b")), base: null, op: crypto.randomUUID() }]);
    setExtraSession(b.db, "b");
    await syncExtraNow();
    await previewExtra();
    expect(useExtraSync.getState()).toMatchObject({ mode: "different", preview: { merge: false } });
    await beginExtra("merge");
    expect(b.calls()).not.toContain("sync_extra_push");
    await beginExtra("account");
    expect(b.server.records.size).toBe(1);
    expect(workspace.current.habits).toEqual([habit("b")]);
    expect(useExtraSync.getState().asides).toEqual([1]);
    expect([...storage.values()]).toContainEqual([{ habits: [habit("local")], goals: [] }]);
  });

  it("requires a fresh preview if another edit happened before consent", async () => {
    const { db, calls } = backend("a");
    setExtraSession(db, "a");
    await previewExtra();
    workspace.current.habits = [habit("new")];
    await beginExtra("merge");
    expect(calls()).not.toContain("sync_extra_push");
    expect(useExtraSync.getState()).toMatchObject({ mode: "off", issue: "changed" });
  });

  it("pauses before replacing the workspace and previews what would change in the account", async () => {
    const { db, server, rpc } = backend("a");
    await activate(db, "a");
    rpc.mockClear();
    await replaceWorkspaceWithSyncReview(async () => {
      workspace.current.habits = [habit("from-backup")];
      return true;
    });
    await syncExtraNow();
    expect(rpc).not.toHaveBeenCalled();
    expect(server.records.get("habit:local")?.data).not.toBeNull();
    await previewExtra();
    expect(useExtraSync.getState()).toMatchObject({ mode: "review", preview: { replacement: { upserts: 1, deletes: 1 } } });
  });

  it("ignores a pull already in flight when the device is paused", async () => {
    const { db, server, rpc } = backend("a");
    await activate(db, "a");
    server.push([{ kind: "habit", id: "remote", data: toData(habit("remote")), base: null, op: crypto.randomUUID() }]);
    const entered = Promise.withResolvers<void>();
    const unblock = Promise.withResolvers<void>();
    const original = rpc.getMockImplementation()!;
    rpc.mockImplementation(async (name, args) => {
      if (name === "sync_extra_pull") {
        entered.resolve();
        await unblock.promise;
      }
      return original(name, args);
    });
    const run = syncExtraNow();
    await entered.promise;
    const paused = pauseExtra();
    unblock.resolve();
    await Promise.all([run, paused]);
    expect(workspace.current.habits).toEqual([habit("local")]);
    expect(useExtraSync.getState().mode).toBe("paused");
  });

  it("retains a recovery copy and blocks merging after a failed account copy save", async () => {
    const { db, server, calls } = backend("a");
    setExtraSession(db, "a");
    server.push([{ kind: "habit", id: "remote", data: toData(habit("remote")), base: null, op: crypto.randomUUID() }]);
    await previewExtra();
    save.mockResolvedValueOnce(false);
    await beginExtra("account");
    await syncExtraNow();
    await previewExtra();
    expect(useExtraSync.getState()).toMatchObject({ mode: "switching", preview: { merge: false }, asides: [1] });
    expect(calls()).not.toContain("sync_extra_push");
  });
});
