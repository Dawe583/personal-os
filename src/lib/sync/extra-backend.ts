import type { SupabaseClient } from "@supabase/supabase-js";
import { decodeExtra, isExtraKind, validExtraId, validExtraPayload } from "./extra-records";
import { toData } from "./records";
import type { ExtraKind, PushResult, RemoteRecord, SyncBackend } from "./types";

export type ExtraCounts = Record<ExtraKind, number>;

function revision(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

export function extraBackend(db: SupabaseClient, account: string) {
  const request = async (name: string, args = {}): Promise<unknown> => {
    const { data, error } = await db.rpc(name, { expected_owner: account, ...args });
    if (error) throw error;
    return data;
  };
  return {
    async available() {
      return await request("sync_extra_available") === true;
    },
    async counts(): Promise<ExtraCounts> {
      const counts = await request("sync_extra_counts") as ExtraCounts;
      if (!counts || ![counts.habit, counts.goal].every((count) => Number.isSafeInteger(count) && count >= 0)) {
        throw new Error("Invalid sync extension counts");
      }
      return counts;
    },
    async push(ops) {
      if (!ops.every(({ kind, id, data }) => isExtraKind(kind) && validExtraId(id) && (data === null || validExtraPayload(kind, id, data)))) {
        throw new Error("Invalid sync extension operation");
      }
      const data = await request("sync_extra_push", { ops });
      if (!Array.isArray(data) || data.length !== ops.length) throw new Error("Invalid sync extension results");
      return data.map((row, i): PushResult => {
        const { kind, id, op } = ops[i];
        if (!row || row.op !== op || !isExtraKind(kind)) throw new Error("Invalid sync extension result");
        if (row.status === "applied" && revision(row.rev)) return { op, status: "applied", rev: row.rev };
        if (row.status === "conflict" && (row.rev === null || revision(row.rev))) {
          const decoded = decodeExtra(kind, id, row.data);
          if (decoded && row.rev !== null) return { op, status: "conflict", rev: row.rev, data: toData(decoded) };
          if (row.data === null) return { op, status: "conflict", rev: row.rev, data: null };
        }
        throw new Error("Invalid sync extension result");
      });
    },
    async pull(cursor, limit) {
      const data = await request("sync_extra_pull", { after_rev: cursor, page_size: limit });
      if (!Array.isArray(data) || data.length > limit) throw new Error("Invalid sync extension page");
      let previous = cursor;
      return data.map((row): RemoteRecord => {
        if (!row || !isExtraKind(row.kind) || !validExtraId(row.id) || !revision(row.rev) || row.rev <= previous) {
          throw new Error("Invalid sync extension row");
        }
        previous = row.rev;
        const decoded = decodeExtra(row.kind, row.id, row.data);
        if (!decoded && row.data !== null) throw new Error("Invalid sync extension record");
        return { kind: row.kind, id: row.id, rev: row.rev, data: decoded ? toData(decoded) : null };
      });
    },
  } satisfies SyncBackend & { available(): Promise<boolean>; counts(): Promise<ExtraCounts> };
}
