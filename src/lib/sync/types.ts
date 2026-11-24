export const SYNC_KINDS = ["project", "task", "note"] as const;
export const EXTRA_KINDS = ["habit", "goal"] as const;
export type LegacySyncKind = (typeof SYNC_KINDS)[number];
export type ExtraKind = (typeof EXTRA_KINDS)[number];
/** Every other module, stored end-to-end encrypted. `module` holds one record per module's own settings. */
export const VAULT_KINDS = [
  "chat", "diary", "people", "documents", "invoices", "jobs", "offers", "cashflow", "taxYears", "paperwork", "launches", "voice",
  "assets", "timeEntries", "timesheets", "expenses", "contracts", "vehicles", "trips", "meetings", "bookingRules", "snippets", "sites",
  "budget.categories", "budget.transactions", "budget.subscriptions", "budget.accounts", "budget.rules", "health.days", "learning.books", "learning.articles",
  "learning.cards", "finance.trades", "finance.alerts", "module",
] as const;
export type VaultKind = (typeof VAULT_KINDS)[number];
export type SyncKind = LegacySyncKind | ExtraKind | VaultKind;

/** A record as JSON: no `undefined` values, so two copies compare by content. */
export type RecordData = Record<string, unknown>;

/** `kind:id` */
export type RecordKey = string;

/** The last copy the server confirmed. `data` is null for a deletion. */
export interface Versioned {
  rev: number;
  data: RecordData | null;
}

/** One write waiting in the outbox. Once sent it is frozen, so a retry repeats exactly the same request. */
export interface Op {
  op: string;
  kind: SyncKind;
  id: string;
  data: RecordData | null;
  /** Server revision the write is based on; set when the op is first sent. */
  base?: number | null;
  sent?: boolean;
}

export interface Conflict {
  key: RecordKey;
  kind: SyncKind;
  id: string;
  /** Last copy both devices agreed on, if any. */
  base: RecordData | null;
  /** This device's copy; null when it was deleted here. */
  local: RecordData | null;
  /** The other device's copy; null when it was deleted there. */
  remote: RecordData | null;
  remoteRev: number | null;
  /** Fields both sides changed differently, or `"deleted"`. */
  fields: string[];
  at: string;
}

export interface SyncState {
  version: 1;
  /** Account the synced copy on this device belongs to. */
  account: string;
  /** Highest server revision pulled. */
  cursor: number;
  base: Record<RecordKey, Versioned>;
  outbox: Op[];
  conflicts: Conflict[];
  /** Many deletions at once are held until the user confirms them. */
  heldDeletes?: number;
  deletesConfirmed?: boolean;
  lastSyncedAt?: string;
}

export interface RemoteRecord {
  kind: SyncKind;
  id: string;
  rev: number;
  data: RecordData | null;
}

export interface PushOp {
  op: string;
  kind: SyncKind;
  id: string;
  base: number | null;
  data: RecordData | null;
}

export type PushResult =
  | { op: string; status: "applied"; rev: number }
  | { op: string; status: "conflict"; rev: number | null; data: RecordData | null };

export interface SyncBackend {
  push(ops: PushOp[]): Promise<PushResult[]>;
  /** Records with a revision above `cursor`, lowest first. */
  pull(cursor: number, limit: number): Promise<RemoteRecord[]>;
}
