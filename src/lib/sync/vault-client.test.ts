import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EncryptedBackupError } from "../backup-crypto";
import { emptyData } from "../seed";
import type { AppData, DiaryEntry } from "../types";
import { applyVaultRecords, vaultRecords } from "./vault-records";

const env = vi.hoisted(() => ({
  storage: new Map<string, unknown>(),
  workspace: {} as AppData & { hydrated: boolean },
}));

vi.mock("idb-keyval", () => ({
  get: async (key: string) => env.storage.get(key),
  set: async (key: string, value: unknown) => void env.storage.set(key, value),
  del: async (key: string) => void env.storage.delete(key),
}));
vi.mock("../store", () => ({
  DB_KEY: "workspace",
  useStore: {
    getState: () => env.workspace,
    setState: (patch: Partial<AppData>) => { env.workspace = { ...env.workspace, ...patch }; },
    subscribe: () => () => {},
  },
  catchUpWithStorage: async () => true,
  saveWorkspace: async () => true,
  snapshot: (data: AppData) => data,
}));
vi.mock("../backup-device", () => ({ downloadDeviceBackup: vi.fn() }));
vi.mock("@/features/finance/portfolioState", async () => ({
  usePortfolio: (await import("zustand")).create(() => ({ trades: [], alerts: [], positions: [] })),
}));
vi.mock("@/features/finance/state", async () => ({
  useFinance: (await import("zustand")).create(() => ({ custom: [], todayPins: [] })),
}));
vi.mock("@/features/focus/state", async () => ({
  useFocus: (await import("zustand")).create(() => ({ log: {} })),
}));

const vault = await import("./vault-client");
const { beginVault, changeVaultPassphrase, previewVault, setVaultSession, syncVaultNow, unlockVault, useVaultSync } = vault;

const entry = (text: string): DiaryEntry => ({
  id: "d1", date: "2026-11-24", mood: 4, text, createdAt: "2026-11-24T10:00:00.000Z", updatedAt: "2026-11-24T10:00:00.000Z",
});

/** The server side of the migration: it only sees opaque ids and ciphertext. */
function server() {
  let rev = 0;
  let key: { rev: number; wrapped: unknown } | null = null;
  const records = new Map<string, { id: string; rev: number; data: unknown }>();
  const applied = new Map<string, number>();
  const rpc = vi.fn(async (name: string, args: Record<string, unknown>) => {
    if (name === "sync_vault_key") return { data: key };
    if (name === "sync_vault_set_key") {
      if ((key?.rev ?? null) !== args.expected_rev) return { data: null };
      key = { rev: (key?.rev ?? 0) + 1, wrapped: args.wrapped };
      return { data: key.rev };
    }
    if (name === "sync_vault_pull") {
      return { data: [...records.values()].filter((r) => r.rev > (args.after_rev as number)).sort((a, b) => a.rev - b.rev).slice(0, args.page_size as number) };
    }
    if (name === "sync_vault_push") {
      return { data: (args.ops as { op: string; id: string; base: number | null; data: unknown }[]).map((op) => {
        if (applied.has(op.op)) return { op: op.op, status: "applied", rev: applied.get(op.op) };
        expect(op.id).toMatch(/^[A-Za-z0-9_-]{43}$/);
        expect(Object.keys(op.data as object).sort()).toEqual(["ct", "iv", "v"]);
        const current = records.get(op.id);
        if ((!current && op.base === null) || current?.rev === op.base) {
          records.set(op.id, { id: op.id, rev: ++rev, data: op.data });
          applied.set(op.op, rev);
          return { op: op.op, status: "applied", rev };
        }
        return { op: op.op, status: "conflict", rev: current?.rev ?? null, data: current?.data ?? null };
      }) };
    }
    throw new Error(`unexpected RPC ${name}`);
  });
  return { db: { rpc } as unknown as SupabaseClient, records, rpc };
}

function device(diary: DiaryEntry[]) {
  return { storage: new Map<string, unknown>(), workspace: { ...emptyData(), diary, hydrated: true } };
}

async function use(d: ReturnType<typeof device>, db: SupabaseClient) {
  setVaultSession(undefined);
  env.storage = d.storage;
  env.workspace = d.workspace;
  setVaultSession(db, "a");
  await syncVaultNow();
}

const save = (d: ReturnType<typeof device>) => { d.workspace = env.workspace; };

describe("encrypted sync", () => {
  beforeEach(() => {
    let queued = Promise.resolve<unknown>(undefined);
    vi.stubGlobal("navigator", { onLine: true, locks: { request: <T>(_name: string, task: () => Promise<T>) => {
      const result = queued.then(task);
      queued = result.catch(() => undefined);
      return result;
    } } });
  });
  afterEach(() => {
    setVaultSession(undefined);
    vi.unstubAllGlobals();
  });

  it("stays locked without a passphrase and sends the server only ciphertext", async () => {
    const { db, records, rpc } = server();
    const a = device([entry("A secret journal entry")]);
    await use(a, db);
    await previewVault();
    expect(useVaultSync.getState().issue).toBe("locked");
    expect(rpc.mock.calls.map(([name]) => name)).not.toContain("sync_vault_push");

    await unlockVault("correct horse battery");
    expect(useVaultSync.getState().preview).toMatchObject({ merge: true, local: { diary: 1 } });
    await beginVault("merge");
    await syncVaultNow();
    expect(records.size).toBeGreaterThan(1);
    const stored = JSON.stringify([...records.values()]) + JSON.stringify(rpc.mock.calls);
    expect(stored).not.toContain("secret journal");
    expect(stored).not.toContain("correct horse");
    expect(stored).not.toContain("diary");
  });

  it("needs the same passphrase on another device, then keeps conflicting edits for the user", async () => {
    const { db } = server();
    const a = device([entry("first")]);
    await use(a, db);
    await unlockVault("correct horse battery");
    await beginVault("merge");
    await syncVaultNow();
    save(a);

    const b = device([]);
    await use(b, db);
    await expect(unlockVault("wrong passphrase")).rejects.toBeInstanceOf(EncryptedBackupError);
    await unlockVault("correct horse battery");
    await beginVault("account");
    expect(env.workspace.diary).toEqual([{ ...entry("first"), id: expect.any(String) }]);
    env.workspace = { ...env.workspace, diary: [entry("edited on b")] };
    await syncVaultNow();
    save(b);

    // Edited on a before it saw b's edit.
    a.workspace = { ...a.workspace, diary: [entry("edited on a")] };
    await use(a, db);
    expect(env.workspace.diary).toEqual([entry("edited on a")]);
    expect(useVaultSync.getState().conflicts).toMatchObject([{ kind: "diary", id: "2026-11-24", fields: ["text"], remote: { text: "edited on b" } }]);
  });

  it("matches journal pages by day whatever id each device gave them", () => {
    const data = (diary: DiaryEntry[]) => ({ ...emptyData(), diary, finance: { trades: [], alerts: [], customTickers: [], todayPins: [] }, focus: { log: {} } });
    const records = (diary: DiaryEntry[]) => vaultRecords(data(diary));
    const day = [...records([entry("same")])].find(([, d]) => d.date === "2026-11-24")!;
    expect(records([{ ...entry("same"), id: "d2" }])).toEqual(records([entry("same")]));
    const [pulled] = applyVaultRecords(data([]), new Map([day])).diary;
    expect(pulled).toMatchObject({ date: "2026-11-24", text: "same" });
    expect(pulled.id).not.toBe("2026-11-24");
    expect(applyVaultRecords(data([entry("old")]), new Map([day])).diary).toEqual([entry("same")]);
  });

  it("changes the passphrase without breaking devices that already hold the key", async () => {
    const { db } = server();
    const a = device([entry("first")]);
    await use(a, db);
    await unlockVault("correct horse battery");
    await beginVault("merge");
    await expect(changeVaultPassphrase("wrong passphrase", "new passphrase!")).rejects.toBeInstanceOf(EncryptedBackupError);
    await changeVaultPassphrase("correct horse battery", "new passphrase!");
    env.workspace = { ...env.workspace, diary: [entry("after change")] };
    await syncVaultNow();
    expect(useVaultSync.getState()).toMatchObject({ pending: 0, issue: undefined });
    save(a);

    const b = device([]);
    await use(b, db);
    await expect(unlockVault("correct horse battery")).rejects.toBeInstanceOf(EncryptedBackupError);
    await unlockVault("new passphrase!");
    await beginVault("account");
    expect(env.workspace.diary).toEqual([{ ...entry("after change"), id: expect.any(String) }]);
  });

  it("leaves device settings and the older streams out of encrypted records", () => {
    const data = { ...emptyData(), finance: { trades: [], alerts: [], customTickers: [], todayPins: [] }, focus: { log: {} } };
    const kinds = [...vaultRecords(data).keys()].map((key) => key.split(":")[0]);
    expect(kinds.every((kind) => kind === "module")).toBe(true);
    expect(JSON.stringify([...vaultRecords(data).values()])).not.toMatch(/github|token/i);
  });
});
