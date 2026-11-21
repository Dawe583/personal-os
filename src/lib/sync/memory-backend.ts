import { keyOf } from "./records";
import type { PushOp, PushResult, RemoteRecord, SyncBackend } from "./types";

/** The server's rules from `supabase/migrations/*_sync.sql`, in memory, for tests. */
export class MemoryServer {
  rev = 0;
  records = new Map<string, RemoteRecord>();
  applied = new Map<string, number>();
  online = true;

  push(ops: PushOp[]): PushResult[] {
    return ops.map((op) => {
      const done = this.applied.get(op.op);
      if (done !== undefined) return { op: op.op, status: "applied", rev: done };
      const key = keyOf(op.kind, op.id);
      const current = this.records.get(key);
      if ((!current && op.base === null) || (current && current.rev === op.base)) {
        const rev = ++this.rev;
        this.records.set(key, { kind: op.kind, id: op.id, rev, data: op.data });
        this.applied.set(op.op, rev);
        return { op: op.op, status: "applied", rev };
      }
      return { op: op.op, status: "conflict", rev: current?.rev ?? null, data: current?.data ?? null };
    });
  }

  pull(cursor: number, limit: number): RemoteRecord[] {
    return [...this.records.values()].filter((r) => r.rev > cursor).sort((a, b) => a.rev - b.rev).slice(0, limit);
  }

  backend(options: { loseResponses?: boolean } = {}): SyncBackend {
    return {
      push: async (ops) => {
        if (!this.online) throw new Error("offline");
        const results = this.push(structuredClone(ops));
        if (options.loseResponses) throw new Error("connection dropped");
        return results;
      },
      pull: async (cursor, limit) => {
        if (!this.online) throw new Error("offline");
        return structuredClone(this.pull(cursor, limit));
      },
    };
  }
}
