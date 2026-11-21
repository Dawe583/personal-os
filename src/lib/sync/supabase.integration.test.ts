import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { supabaseBackend } from "./supabase";

// Runs against `npx supabase start`: SYNC_TEST_URL=http://127.0.0.1:54321 SYNC_TEST_KEY=<publishable key> npm test
const URL = process.env.SYNC_TEST_URL;
const KEY = process.env.SYNC_TEST_KEY;

async function account(): Promise<SupabaseClient> {
  const db = createClient(URL!, KEY!, { auth: { persistSession: false } });
  const { error } = await db.auth.signUp({ email: `sync-${crypto.randomUUID()}@example.com`, password: crypto.randomUUID() });
  if (error) throw error;
  return db;
}

const op = (id: string, base: number | null, data: Record<string, unknown> | null, opId = crypto.randomUUID()) => ({ op: opId, kind: "note" as const, id, base, data });

describe.skipIf(!URL || !KEY)("Supabase sync schema", () => {
  it("applies ops by revision, replays retries and returns the stored copy for stale writes", async () => {
    const a = supabaseBackend(await account());
    const first = op("n1", null, { id: "n1", body: "one" });
    const [created] = await a.push([first]);
    expect(created).toMatchObject({ status: "applied" });
    const rev = (created as { rev: number }).rev;
    expect(await a.push([first])).toEqual([{ op: first.op, status: "applied", rev }]);
    expect(await a.push([op("n1", null, { id: "n1", body: "stale" })])).toMatchObject([{ status: "conflict", rev, data: { body: "one" } }]);
    const [edited] = await a.push([op("n1", rev, { id: "n1", body: "two" })]);
    const [deleted] = await a.push([op("n1", (edited as { rev: number }).rev, null)]);
    expect(deleted).toMatchObject({ status: "applied" });
    // A device that never saw the deletion cannot write the record back.
    expect(await a.push([op("n1", rev, { id: "n1", body: "resurrected" })])).toMatchObject([{ status: "conflict", data: null }]);
    expect(await a.pull(0, 10)).toMatchObject([{ kind: "note", id: "n1", data: null }]);
  });

  it("keeps each account's records to itself", async () => {
    const aDb = await account();
    const bDb = await account();
    const a = supabaseBackend(aDb);
    const b = supabaseBackend(bDb);
    await a.push([op("shared-id", null, { id: "shared-id", body: "A's secret" })]);
    expect(await b.pull(0, 100)).toEqual([]);
    // The same id under another account is a separate record, not a write to A's.
    expect(await b.push([op("shared-id", null, { id: "shared-id", body: "B" })])).toMatchObject([{ status: "applied", rev: 1 }]);
    expect(await a.pull(0, 100)).toMatchObject([{ data: { body: "A's secret" } }]);

    const { data: { user } } = await aDb.auth.getUser();
    const insert = await bDb.from("sync_records").insert({ owner: user!.id, kind: "note", id: "x", rev: 99, data: {} });
    expect(insert.error).not.toBeNull();
    const update = await bDb.from("sync_records").update({ data: { body: "hijack" } }).eq("id", "shared-id").select();
    expect(update.error).not.toBeNull();
    expect(await a.pull(0, 100)).toMatchObject([{ data: { body: "A's secret" } }]);
    expect((await bDb.from("sync_ops").select("*")).data ?? []).toEqual([]);
  });

  it("refuses requests without a signed-in account", async () => {
    const anon = createClient(URL!, KEY!, { auth: { persistSession: false } });
    const { error } = await anon.rpc("sync_push", { ops: [op("n", null, {})] });
    expect(error).not.toBeNull();
    expect((await anon.from("sync_records").select("*")).data ?? []).toEqual([]);
  });
});
