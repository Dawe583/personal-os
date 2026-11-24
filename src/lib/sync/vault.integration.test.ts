import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { vaultBackend } from "./vault-client";
import { createVault } from "./vault-crypto";

// Runs against `npx supabase start`: SYNC_TEST_URL=http://127.0.0.1:54321 SYNC_TEST_KEY=<publishable key> npm test
const URL = process.env.SYNC_TEST_URL;
const KEY = process.env.SYNC_TEST_KEY;

async function account() {
  const db = createClient(URL!, KEY!, { auth: { persistSession: false } });
  const { data, error } = await db.auth.signUp({ email: `vault-${crypto.randomUUID()}@example.com`, password: crypto.randomUUID() });
  if (error) throw error;
  return { db: db as SupabaseClient, id: data.user!.id };
}

const op = (base: number | null, text: string | null, opId = crypto.randomUUID()) =>
  ({ op: opId, kind: "diary" as const, id: "d1", base, data: text === null ? null : { id: "d1", text } });

describe.skipIf(!URL || !KEY)("Supabase encrypted sync schema", () => {
  it("stores only ciphertext, replays retries and returns the stored copy for stale writes", async () => {
    const { db, id } = await account();
    const { keys, wrapped } = await createVault("correct horse battery", 1000);
    expect(await db.rpc("sync_vault_set_key", { expected_owner: id, expected_rev: null, wrapped })).toMatchObject({ data: 1 });
    expect(await db.rpc("sync_vault_set_key", { expected_owner: id, expected_rev: null, wrapped })).toMatchObject({ data: null });
    const backend = vaultBackend(db, id, keys);
    expect(await backend.available()).toBe(true);

    const first = op(null, "secret one");
    const [created] = await backend.push([first]);
    expect(created).toMatchObject({ status: "applied" });
    const rev = (created as { rev: number }).rev;
    expect(await backend.push([first])).toEqual([{ op: first.op, status: "applied", rev }]);
    expect(await backend.push([op(null, "stale")])).toMatchObject([{ status: "conflict", rev, data: { text: "secret one" } }]);
    const [edited] = await backend.push([op(rev, "secret two")]);
    expect(await backend.pull(0, 10)).toMatchObject([{ kind: "diary", id: "d1", rev: (edited as { rev: number }).rev, data: { text: "secret two" } }]);

    const raw = await db.rpc("sync_vault_pull", { expected_owner: id, after_rev: 0, page_size: 10 });
    expect(JSON.stringify(raw.data)).not.toMatch(/secret|diary|d1/);
    expect(await backend.counts()).toEqual({ diary: 1 });
  });

  it("rejects plaintext payloads and other accounts", async () => {
    const a = await account();
    const b = await account();
    const plain = await a.db.rpc("sync_vault_push", { expected_owner: a.id, ops: [{ op: crypto.randomUUID(), id: "x".repeat(43), base: null, data: { text: "plain" } }] });
    expect(plain.error?.code).toBe("22023");
    const other = await b.db.rpc("sync_vault_pull", { expected_owner: a.id, after_rev: 0, page_size: 10 });
    expect(other.error?.code).toBe("42501");
    const table = await a.db.from("sync_vault_records").select("*");
    expect(table.error).toBeTruthy();
  });
});
