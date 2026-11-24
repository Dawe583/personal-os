import type { FinanceBackup } from "../backup";
import type { FocusHistory } from "../focus";
import type { AppData } from "../types";
import { uid } from "../utils";
import { keyOf, parseKey, toData } from "./records";
import { VAULT_KINDS, type RecordData, type RecordKey, type VaultKind } from "./types";

type ListKind = Exclude<VaultKind, "module">;
const LISTS = VAULT_KINDS.filter((kind): kind is ListKind => kind !== "module");
type TopList = Extract<ListKind, keyof AppData>;

/** Everything encrypted sync carries: every module except the ones on the older streams and device-only settings. */
export type VaultData = Pick<AppData, TopList | "budget" | "health" | "learning"> & {
  finance: Required<Pick<FinanceBackup, "trades" | "alerts" | "customTickers" | "todayPins">>;
  focus: FocusHistory;
};

type Item = Record<string, unknown>;
// The journal keeps one page per day, so two devices writing the same day meet as one record and conflict instead of one page being dropped.
const idField = (kind: ListKind) => (kind === "health.days" || kind === "diary" ? "date" : "id");

function list(data: VaultData, kind: ListKind): Item[] {
  const [root, field] = kind.split(".") as [string, string | undefined];
  const value = (data as unknown as Record<string, Record<string, unknown>>)[root];
  return ((field ? value[field] : value) ?? []) as Item[];
}

const modules = (d: VaultData): Record<string, Item> => ({
  budget: { currency: d.budget.currency, allocations: d.budget.allocations ?? [], dismissedRecurring: d.budget.dismissedRecurring ?? [] },
  health: { goals: d.health.goals },
  learning: { yearlyBooks: d.learning.yearlyBooks, reviews: d.learning.reviews },
  finance: { customTickers: d.finance.customTickers, todayPins: d.finance.todayPins },
  focus: { log: d.focus.log },
});

export const vaultCount = (data: VaultData) => LISTS.reduce((sum, kind) => sum + list(data, kind).length, 0);

/** A list item with no usable id, or a repeated one, stays visible to the diff but is never sent. */
export function vaultRecords(data: VaultData): Map<RecordKey, RecordData> {
  const records = new Map<RecordKey, RecordData>();
  for (const kind of LISTS) {
    for (const item of list(data, kind)) {
      const id = item[idField(kind)];
      if (typeof id !== "string" || !id) continue;
      const key = keyOf(kind, id);
      // Each device names its journal page with its own random id; the day is the identity, so the id never conflicts.
      records.set(key, records.has(key) ? { id, invalidLocal: true } : toData(kind === "diary" ? { ...item, id } : item));
    }
  }
  for (const [id, value] of Object.entries(modules(data))) records.set(keyOf("module", id), toData(value));
  return records;
}

function applyList(items: Item[], field: string, patches: Map<string, Item | null>, keepId = false): Item[] {
  if (!patches.size) return items;
  const left = new Map(patches);
  const next = items.flatMap((item) => {
    const id = item[field] as string;
    if (!left.has(id)) return [item];
    const value = left.get(id);
    left.delete(id);
    return value ? [keepId ? { ...value, id: item.id } : value] : [];
  });
  // A downloaded page gets a fresh local id, so undoing a deleted page never matches a page that replaced it.
  return [...next, ...[...left.values()].filter((item): item is Item => item !== null).map((item) => (keepId ? { ...item, id: uid() } : item))];
}

/** Applies decrypted remote records. Contents are checked by the caller against the backup schema before saving. */
export function applyVaultRecords(data: VaultData, changes: Map<RecordKey, RecordData | null>): VaultData {
  const patches = new Map<string, Map<string, Item | null>>();
  for (const [key, value] of changes) {
    const { kind, id } = parseKey(key);
    if (!(VAULT_KINDS as readonly string[]).includes(kind)) continue;
    if (value !== null && kind !== "module" && value[idField(kind as ListKind)] !== id) throw new Error("Invalid encrypted record");
    if (!patches.has(kind)) patches.set(kind, new Map());
    patches.get(kind)!.set(id, value);
  }
  const next = structuredClone(data) as unknown as Record<string, Record<string, unknown>>;
  for (const kind of LISTS) {
    const p = patches.get(kind);
    if (!p) continue;
    const [root, field] = kind.split(".") as [string, string | undefined];
    const items = applyList(list(data, kind), idField(kind), p, kind === "diary");
    if (field) next[root][field] = items;
    else (next as Record<string, unknown>)[root] = items;
  }
  const current = modules(data);
  for (const [id, value] of patches.get("module") ?? []) {
    // A module's settings are never deleted, only reset to what this device has.
    if (value && id in current) Object.assign(next[id], value);
  }
  return next as unknown as VaultData;
}
