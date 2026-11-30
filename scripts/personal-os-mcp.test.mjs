import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { handleRequest, TOOLS } from "./personal-os-mcp.mjs";

process.env.PERSONAL_OS_SNAPSHOT = join(mkdtempSync(join(tmpdir(), "pos-mcp-")), "snapshot.json");

const d = new Date();
const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const SNAP = {
  format: "personal-os-mcp-snapshot",
  version: 1,
  exportedAt: "2026-11-25T08:00:00.000Z",
  modules: ["tasks", "habits", "work", "finance"],
  data: {
    tasks: {
      tasks: [{ title: "Send invoice to Acme", status: "todo", priority: 2, due: today, subtasks: [] }],
      projects: [{ name: "Website", archived: false }],
    },
    habits: { habits: [{ name: "Run", streak: 4, dueToday: false, doneToday: false }], goals: [{ title: "Emergency fund", target: 100000, current: 42000, unit: "Kč", milestones: [] }] },
    work: { jobs: [{ title: "Shop redesign", client: "Acme", status: "active" }], unpaidInvoices: [{ number: "2026-07", client: "Acme", amount: 45000, currency: "CZK", due: "2026-11-20", overdue: true }], time: { minutes7d: 120, billableMinutes7d: 120, minutes30d: 180, byClient: [{ client: "Acme", minutes: 180 }] } },
    finance: { currency: "CZK", spent30d: 320, transactions: [], expenses: [], subscriptions: [], categories: [], cashflow: [] },
  },
};

writeFileSync(process.env.PERSONAL_OS_SNAPSHOT, JSON.stringify(SNAP));

const call = (name, args) => handleRequest({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } });

describe("personal-os MCP server", () => {
  it("answers initialize and tools/list without touching the snapshot", () => {
    const init = handleRequest({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} });
    expect(init.result.serverInfo.name).toBe("personal-os");
    const list = handleRequest({ jsonrpc: "2.0", id: 2, method: "tools/list" });
    const names = list.result.tools.map((t) => t.name);
    expect(names).toContain("personal_os_today");
    expect(names).toContain("personal_os_unpaid_invoices");
    expect(names.every((n) => n.startsWith("personal_os_"))).toBe(true);
    // read-only by design: no tool mutates — there is nothing to mutate through
    expect(list.result.tools.length).toBe(TOOLS.length);
  });

  it("serves snapshot sections through tools/call", () => {
    const res = call("personal_os_unpaid_invoices");
    expect(res.result.isError).toBeUndefined();
    const payload = JSON.parse(res.result.content[0].text);
    expect(payload[0]).toMatchObject({ number: "2026-07", overdue: true });
    const brief = JSON.parse(call("personal_os_today").result.content[0].text);
    expect(brief.dueToday[0].title).toBe("Send invoice to Acme");
  });

  it("reports modules missing from the snapshot instead of inventing data", () => {
    const res = call("personal_os_notes");
    expect(res.result.isError).toBe(true);
    expect(res.result.content[0].text).toContain("not in the snapshot");
  });

  it("rejects unknown tools, unknown methods and any write attempt", () => {
    expect(call("personal_os_delete_tasks").error.code).toBe(-32602);
    const write = handleRequest({ jsonrpc: "2.0", id: 1, method: "resources/write", params: {} });
    expect(write.error.code).toBe(-32601);
  });

  it("searches across modules", () => {
    const res = call("personal_os_search", { query: "Acme" });
    const hits = JSON.parse(res.result.content[0].text);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.some((h) => h.module === "work")).toBe(true);
    expect(call("personal_os_search", {}).result.isError).toBe(true);
  });
});
