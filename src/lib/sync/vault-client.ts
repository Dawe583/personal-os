"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { del, get, set } from "idb-keyval";
import { create } from "zustand";
import { positionsFromTrades } from "@/features/finance/ledger";
import { PORTFOLIO_KEY, usePortfolio } from "@/features/finance/portfolioState";
import { FINANCE_KEY, useFinance } from "@/features/finance/state";
import { FOCUS_KEY, useFocus } from "@/features/focus/state";
import { createBackup, parseBackup } from "../backup";
import { downloadDeviceBackup } from "../backup-device";
import { emptyData } from "../seed";
import { DB_KEY, saveWorkspace, snapshot, useStore } from "../store";
import { keyOf } from "./records";
import { createStream, type StreamBackend } from "./record-sync";
import { VAULT_KINDS, type PushResult, type RemoteRecord, type VaultKind } from "./types";
import { createVault, openVault, rewrapVault, seal, sealedId, unseal, type VaultKeys } from "./vault-crypto";
import { applyVaultRecords, vaultRecords, type VaultData } from "./vault-records";

const KEY = `${DB_KEY}:sync-vault:v1`;
const KEYS = `${KEY}:keys`;
const WORKSPACE = ["chat", "diary", "people", "documents", "invoices", "jobs", "offers", "cashflow", "taxYears", "paperwork", "launches",
  "voice", "assets", "timeEntries", "timesheets", "expenses", "contracts", "vehicles", "trips", "meetings", "bookingRules", "snippets",
  "sites", "budget", "health", "learning"] as const satisfies readonly (keyof VaultData)[];

interface StoredKeys {
  account: string;
  keys: VaultKeys;
}

/** Whether this device holds the account's record key; the passphrase itself is never stored. */
export const useVaultKey = create<{ unlocked?: boolean; hasKey?: boolean }>()(() => ({}));
let current: { db: SupabaseClient; account: string } | undefined;

const locked = () => Object.assign(new Error("Sync passphrase needed"), { code: "locked" });
const revision = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value > 0;
const isVaultKind = (kind: string): kind is VaultKind => (VAULT_KINDS as readonly string[]).includes(kind);

function rpc(db: SupabaseClient, account: string) {
  return async (name: string, args = {}): Promise<unknown> => {
    const { data, error } = await db.rpc(name, { expected_owner: account, ...args });
    if (error) throw error;
    return data;
  };
}

async function accountKey(db: SupabaseClient, account: string) {
  const row = await rpc(db, account)("sync_vault_key") as { rev: number; wrapped: unknown } | null;
  return row && revision(row.rev) ? row : undefined;
}

export function vaultBackend(db: SupabaseClient, account: string, keys: VaultKeys): StreamBackend {
  const request = rpc(db, account);
  const open = async (serverId: string, sealed: unknown) => {
    const record = await unseal(keys, serverId, sealed);
    if (!isVaultKind(record.kind)) throw new Error("Invalid encrypted record");
    return record as typeof record & { kind: VaultKind };
  };
  const backend: StreamBackend = {
    async available() {
      if (!await accountKey(db, account)) throw locked();
      return true;
    },
    async counts() {
      const counts: Record<string, number> = {};
      for (let cursor = 0; ;) {
        const page = await backend.pull(cursor, 500);
        for (const r of page) if (r.data) counts[r.kind] = (counts[r.kind] ?? 0) + 1;
        if (page.length < 500) return counts;
        cursor = page[page.length - 1].rev;
      }
    },
    async push(ops) {
      const sealed = await Promise.all(ops.map(async ({ op, kind, id, base, data }) => {
        const serverId = await sealedId(keys, kind, id);
        return { op, id: serverId, base, data: await seal(keys, serverId, kind, id, data) };
      }));
      const data = await request("sync_vault_push", { ops: sealed });
      if (!Array.isArray(data) || data.length !== ops.length) throw new Error("Invalid encrypted sync results");
      return Promise.all(data.map(async (row, i): Promise<PushResult> => {
        const { op, kind, id } = ops[i];
        if (!row || row.op !== op) throw new Error("Invalid encrypted sync result");
        if (row.status === "applied" && revision(row.rev)) return { op, status: "applied", rev: row.rev };
        if (row.status === "conflict" && row.rev === null && row.data === null) return { op, status: "conflict", rev: null, data: null };
        if (row.status === "conflict" && revision(row.rev)) {
          const record = await open(sealed[i].id, row.data);
          if (record.kind !== kind || record.id !== id) throw new Error("Invalid encrypted sync result");
          return { op, status: "conflict", rev: row.rev, data: record.data };
        }
        throw new Error("Invalid encrypted sync result");
      }));
    },
    async pull(cursor, limit) {
      const data = await request("sync_vault_pull", { after_rev: cursor, page_size: limit });
      if (!Array.isArray(data) || data.length > limit) throw new Error("Invalid encrypted sync page");
      let previous = cursor;
      const rows = data.map((row) => {
        if (!row || typeof row.id !== "string" || !revision(row.rev) || row.rev <= previous) throw new Error("Invalid encrypted sync row");
        previous = row.rev;
        return row as { id: string; rev: number; data: unknown };
      });
      return Promise.all(rows.map(async (row): Promise<RemoteRecord> => {
        const { kind, id, data } = await open(row.id, row.data);
        return { kind, id, rev: row.rev, data };
      }));
    },
  };
  return backend;
}

// Positions are derived from the ledger; a free buy has no average cost the backup schema accepts.
const financeBackup = ({ trades, alerts, customTickers, todayPins }: VaultData["finance"]) =>
  ({ positions: positionsFromTrades(trades).filter((p) => p.avgCost > 0), trades, alerts, customTickers, todayPins });

function readVault(): VaultData {
  const state = useStore.getState();
  const { trades, alerts } = usePortfolio.getState();
  const { custom, todayPins } = useFinance.getState();
  return {
    ...Object.fromEntries(WORKSPACE.map((key) => [key, state[key]])) as Pick<VaultData, (typeof WORKSPACE)[number]>,
    finance: { trades, alerts, customTickers: custom, todayPins },
    focus: { log: useFocus.getState().log },
  };
}

/** Remote records go through the backup schema, so a record from a newer or broken client can never be saved half-valid. */
async function writeVault(data: VaultData) {
  const { finance, focus } = data;
  const backup = parseBackup(JSON.stringify(createBackup(
    { ...snapshot(useStore.getState()), ...Object.fromEntries(WORKSPACE.map((key) => [key, data[key]])) },
    new Date(),
    financeBackup(finance),
    focus,
  )));
  // A category can arrive on a later page than the transactions filed under it; keep those links instead of uploading their removal.
  const links = (items: { id: string; categoryId?: string }[]) => new Map(items.map((i) => [i.id, i.categoryId]));
  const keep = <T extends { id: string; categoryId?: string }>(items: T[], from: Map<string, string | undefined>) =>
    items.map((i) => (from.get(i.id) && !i.categoryId ? { ...i, categoryId: from.get(i.id) } : i));
  backup.data.budget = {
    ...backup.data.budget,
    transactions: keep(backup.data.budget.transactions, links(data.budget.transactions)),
    subscriptions: keep(backup.data.budget.subscriptions, links(data.budget.subscriptions)),
  };
  const clean = backup.finance!;
  useStore.setState(Object.fromEntries(WORKSPACE.map((key) => [key, backup.data[key]])));
  if (!await saveWorkspace()) throw new Error("Workspace not saved");
  const trades = clean.trades ?? [];
  usePortfolio.setState({ trades, positions: positionsFromTrades(trades), alerts: clean.alerts });
  useFinance.setState({ custom: clean.customTickers, todayPins: clean.todayPins ?? [] });
  useFocus.setState({ log: backup.focus?.log ?? {} });
}

const vault = createStream<VaultData>({
  key: KEY,
  read: readVault,
  write: writeVault,
  empty: () => ({
    ...Object.fromEntries(WORKSPACE.map((key) => [key, emptyData()[key]])) as Pick<VaultData, (typeof WORKSPACE)[number]>,
    finance: { trades: [], alerts: [], customTickers: [], todayPins: [] },
    focus: { log: {} },
  }),
  records: vaultRecords,
  apply: applyVaultRecords,
  counts: (data) => {
    const counts: Record<string, number> = {};
    for (const key of vaultRecords(data).keys()) if (!key.startsWith(keyOf("module", ""))) counts[key.slice(0, key.indexOf(":"))] = (counts[key.slice(0, key.indexOf(":"))] ?? 0) + 1;
    return counts;
  },
  isKind: isVaultKind,
  backend: async (db, account) => {
    const stored = await get<StoredKeys>(KEYS);
    if (stored?.account !== account) throw locked();
    return vaultBackend(db, account, stored.keys);
  },
  watch: (changed) => {
    const stops = [
      useStore.subscribe((s, prev) => { if ((s.hydrated && !prev.hydrated) || WORKSPACE.some((key) => s[key] !== prev[key])) changed(); }),
      usePortfolio.subscribe((s, prev) => { if (s.trades !== prev.trades || s.alerts !== prev.alerts) changed(); }),
      useFinance.subscribe((s, prev) => { if (s.custom !== prev.custom || s.todayPins !== prev.todayPins) changed(); }),
      useFocus.subscribe((s, prev) => { if (s.log !== prev.log) changed(); }),
    ];
    // Another tab's sync updates these stores only in localStorage; reload them so this tab never diffs a stale copy against the shared checkpoint.
    const reload = (e: StorageEvent) => {
      if (e.key === PORTFOLIO_KEY) void usePortfolio.persist.rehydrate();
      if (e.key === FINANCE_KEY) void useFinance.persist.rehydrate();
      if (e.key === FOCUS_KEY) void useFocus.persist.rehydrate();
    };
    window.addEventListener("storage", reload);
    return () => { stops.forEach((stop) => stop()); window.removeEventListener("storage", reload); };
  },
  downloadAside: (aside) => downloadDeviceBackup(
    { ...snapshot(useStore.getState()), ...Object.fromEntries(WORKSPACE.map((key) => [key, aside[key]])) },
    financeBackup(aside.finance),
    aside.focus,
  ),
});

export const {
  useView: useVaultSync, syncNow: syncVaultNow, start: startVaultSync, preview: previewVault, begin: beginVault, pause: pauseVault,
  resolveConflict: resolveVault, confirmDeletes: confirmVaultDeletes, downloadAside: downloadVaultAside,
} = vault;

export function setVaultSession(db: SupabaseClient | undefined, account?: string) {
  current = db && account ? { db, account } : undefined;
  useVaultKey.setState({ unlocked: undefined, hasKey: undefined });
  if (current) {
    const s = current;
    void get<StoredKeys>(KEYS).then((stored) => {
      if (s === current) useVaultKey.setState({ unlocked: stored?.account === s.account });
    });
    accountKey(s.db, s.account).then((row) => {
      if (s === current) useVaultKey.setState({ hasKey: !!row });
    }, () => {});
  }
  vault.setSession(db, account);
}

/** Sets the account's passphrase on first use, or opens the existing key with it. Throws `EncryptedBackupError("password")`. */
export async function unlockVault(passphrase: string) {
  const s = current;
  if (!s) return;
  let row = await accountKey(s.db, s.account);
  let keys: VaultKeys;
  if (row) keys = await openVault(row.wrapped, passphrase);
  else {
    const created = await createVault(passphrase);
    const rev = await rpc(s.db, s.account)("sync_vault_set_key", { expected_rev: null, wrapped: created.wrapped });
    keys = created.keys;
    if (rev === null) {
      // Another device set the passphrase first; its key is the account's key.
      row = await accountKey(s.db, s.account);
      if (!row) throw new Error("Sync key missing");
      keys = await openVault(row.wrapped, passphrase);
    }
  }
  if (s !== current) return;
  await set(KEYS, { account: s.account, keys } satisfies StoredKeys);
  useVaultKey.setState({ unlocked: true, hasKey: true });
  await previewVault();
}

/** Re-wraps the same account key, so every device keeps working and only new sign-ins need the new passphrase. */
export async function changeVaultPassphrase(currentPassphrase: string, next: string) {
  const s = current;
  if (!s) return;
  const row = await accountKey(s.db, s.account);
  if (!row) throw locked();
  const wrapped = await rewrapVault(row.wrapped, currentPassphrase, next);
  const rev = await rpc(s.db, s.account)("sync_vault_set_key", { expected_rev: row.rev, wrapped });
  if (rev === null) throw new Error("Passphrase changed on another device");
}

/** Checks a passphrase against the account's key without changing anything. */
export async function checkVaultPassphrase(passphrase: string) {
  const row = current && await accountKey(current.db, current.account);
  if (!row) return false;
  return openVault(row.wrapped, passphrase).then(() => true, () => false);
}

export async function forgetVaultKey() {
  await del(KEYS);
  useVaultKey.setState({ unlocked: false });
}
