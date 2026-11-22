import type { SupabaseClient } from "@supabase/supabase-js";
import { SYNC_KINDS, type LegacySyncKind, type PushOp, type PushResult, type RemoteRecord, type SyncBackend } from "./types";

export const SYNC_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const SYNC_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

/** Sync exists only on builds that name a Supabase project; everything else stays on the device. */
export const syncConfigured = Boolean(SYNC_URL && SYNC_KEY);

let client: Promise<SupabaseClient> | undefined;

/** Loaded on first use, so a device that never signs in never downloads the client. */
export function supabase(): Promise<SupabaseClient> {
  client ??= import("@supabase/supabase-js").then(({ createClient }) =>
    createClient(SYNC_URL, SYNC_KEY, { auth: { flowType: "pkce", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }),
  );
  return client;
}

function isRecord(value: unknown): value is RemoteRecord {
  const r = value as RemoteRecord & { kind: LegacySyncKind };
  return !!r && SYNC_KINDS.includes(r.kind) && typeof r.id === "string" && typeof r.rev === "number" && (r.data === null || typeof r.data === "object");
}

export function supabaseBackend(db: SupabaseClient): SyncBackend {
  return {
    async push(ops: PushOp[]) {
      const { data, error } = await db.rpc("sync_push", { ops });
      if (error) throw error;
      return data as PushResult[];
    },
    async pull(cursor: number, limit: number) {
      const { data, error } = await db.from("sync_records").select("kind,id,rev,data").gt("rev", cursor).order("rev").limit(limit);
      if (error) throw error;
      return (data ?? []).map((r) => ({ ...r, rev: Number(r.rev) })).filter(isRecord);
    },
  };
}

/** How many live records the account already holds, for the preview before the first sync. */
export async function remoteCounts(db: SupabaseClient): Promise<Record<(typeof SYNC_KINDS)[number], number>> {
  const counts = await Promise.all(SYNC_KINDS.map(async (kind) => {
    const { count, error } = await db.from("sync_records").select("id", { count: "exact", head: true }).eq("kind", kind).not("data", "is", null);
    if (error) throw error;
    return [kind, count ?? 0] as const;
  }));
  return Object.fromEntries(counts) as Record<(typeof SYNC_KINDS)[number], number>;
}
