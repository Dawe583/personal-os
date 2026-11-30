#!/usr/bin/env node
/**
 * Personal OS local MCP server — read-only, no dependencies.
 *
 * Serves a privacy-filtered snapshot exported from Settings → MCP (`personal-os-mcp-snapshot.json`)
 * over newline-delimited JSON-RPC on stdio. It only implements `tools/list`, `tools/call`,
 * `initialize` and `ping`; there are deliberately no write tools.
 *
 *   node scripts/personal-os-mcp.mjs [--snapshot <path>]
 *
 * The snapshot path can also come from PERSONAL_OS_SNAPSHOT; default ./personal-os-mcp-snapshot.json.
 */
import { createInterface } from "node:readline";
import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export function snapshotPath() {
  const argIndex = process.argv.indexOf("--snapshot");
  return (argIndex > -1 ? process.argv[argIndex + 1] : undefined) ?? process.env.PERSONAL_OS_SNAPSHOT ?? "./personal-os-mcp-snapshot.json";
}

export const PROTOCOL_VERSION = "2024-11-05";

const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const statOrNull = () => { try { return statSync(snapshotPath()); } catch { return { mtimeMs: -1 }; } };

let cached = { stamp: 0, snapshot: null };
export function loadSnapshot() {
  const { mtimeMs } = statOrNull();
  if (cached.snapshot && cached.stamp === mtimeMs) return cached.snapshot;
  const raw = JSON.parse(readFileSync(snapshotPath(), "utf8"));
  if (raw?.format !== "personal-os-mcp-snapshot") throw new Error("not a Personal OS MCP snapshot");
  cached = { stamp: mtimeMs, snapshot: raw };
  return raw;
}

const noText = (obj) => [{ type: "text", text: JSON.stringify(obj, null, 2) }];
const off = (module) => ({
  content: noText({ error: `module "${module}" is not in the snapshot — turn it on under Settings → Assistant context and export again` }),
  isError: true,
});

const words = (v) => (String(v).toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
const match = (hay, query) => {
  const q = new Set(words(query));
  return words(hay).some((w) => q.has(w) || (w.length > 3 && [...q].some((x) => x.length > 3 && (w.startsWith(x) || x.startsWith(w)))));
};

/** Every read tool the assistant may call. Each reads one whitelisted snapshot section. */
export const TOOLS = [
  {
    name: "personal_os_today",
    description: "Today's Personal OS briefing: open tasks due or overdue, focus picks, habits due today and today's calendar. Read-only.",
    inputSchema: { type: "object", properties: {} },
    run(snap) {
      const today = dayKey(new Date());
      const tasks = snap.data.tasks?.tasks ?? [];
      const habits = snap.data.habits?.habits ?? [];
      const events = (snap.data.calendar?.events ?? []).filter((e) => e.day === today);
      return {
        today,
        asOf: snap.exportedAt,
        modules: snap.modules,
        dueToday: tasks.filter((t) => t.due === today),
        overdue: tasks.filter((t) => t.due && t.due < today),
        focus: tasks.filter((t) => t.focus === today),
        habitsDue: habits.filter((h) => h.dueToday),
        events,
      };
    },
  },
  {
    name: "personal_os_tasks",
    description: "All open Personal OS tasks with project, due date, priority and subtasks. Read-only.",
    inputSchema: { type: "object", properties: {} },
    run: (snap) => snap.data.tasks ?? off("tasks"),
  },
  {
    name: "personal_os_projects",
    description: "Personal OS projects (name, note, archived flag). Read-only.",
    inputSchema: { type: "object", properties: {} },
    run: (snap) => snap.data.tasks?.projects ?? off("tasks"),
  },
  {
    name: "personal_os_notes",
    description: "Personal OS notes, newest first. Optional `query` filters by title, tag or body words. Read-only.",
    inputSchema: { type: "object", properties: { query: { type: "string", description: "words to filter by" } } },
    run(snap, args) {
      const section = snap.data.notes;
      if (!section) return off("notes");
      const notes = [...section.notes].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      const q = args?.query;
      const filtered = q ? notes.filter((n) => match(`${n.title} ${n.tags.join(" ")} ${n.body}`, q)) : notes;
      return filtered.slice(0, 50);
    },
  },
  {
    name: "personal_os_goals",
    description: "Personal OS goals with progress and milestones. Read-only.",
    inputSchema: { type: "object", properties: {} },
    run: (snap) => snap.data.habits?.goals ?? off("habits"),
  },
  {
    name: "personal_os_habits",
    description: "Personal OS habits with streaks and today's status. Read-only.",
    inputSchema: { type: "object", properties: {} },
    run: (snap) => snap.data.habits?.habits ?? off("habits"),
  },
  {
    name: "personal_os_calendar",
    description: "Meetings scheduled in the next 14 days (day, time, title, minutes, status). Read-only.",
    inputSchema: { type: "object", properties: {} },
    run: (snap) => snap.data.calendar?.events ?? off("calendar"),
  },
  {
    name: "personal_os_time_summary",
    description: "Time-tracking summary: tracked minutes in the last 7 and 30 days, billable minutes, and minutes per client. Read-only.",
    inputSchema: { type: "object", properties: {} },
    run: (snap) => snap.data.work?.time ?? off("work"),
  },
  {
    name: "personal_os_unpaid_invoices",
    description: "Unpaid invoices with client, amount, currency, due date and overdue flag. Read-only.",
    inputSchema: { type: "object", properties: {} },
    run: (snap) => snap.data.work?.unpaidInvoices ?? off("work"),
  },
  {
    name: "personal_os_budget_summary",
    description: "Budget and cashflow summary: spending in the last 30 days, recent transactions, expenses, subscriptions and cashflow plans. Read-only.",
    inputSchema: { type: "object", properties: {} },
    run: (snap) => snap.data.finance ?? off("finance"),
  },
  {
    name: "personal_os_jobs",
    description: "Active jobs/engagements with client and baseline due date. Read-only.",
    inputSchema: { type: "object", properties: {} },
    run: (snap) => snap.data.work?.jobs ?? off("work"),
  },
  {
    name: "personal_os_health",
    description: "Health goals and the last 14 days of sleep, weight and workouts. Read-only.",
    inputSchema: { type: "object", properties: {} },
    run: (snap) => snap.data.health ?? off("health"),
  },
  {
    name: "personal_os_people",
    description: "People to stay in touch with: name, circle, last touch, reach-out flag, birthday. No contact details. Read-only.",
    inputSchema: { type: "object", properties: {} },
    run: (snap) => snap.data.people?.people ?? off("people"),
  },
  {
    name: "personal_os_documents",
    description: "Documents with kind and expiry (passports, IDs, insurance) — never document numbers. Read-only.",
    inputSchema: { type: "object", properties: {} },
    run: (snap) => snap.data.documents?.documents ?? off("documents"),
  },
  {
    name: "personal_os_search",
    description: "Keyword search across every module in the snapshot. Required `query`. Read-only.",
    inputSchema: { type: "object", properties: { query: { type: "string", description: "words to search for" } }, required: ["query"] },
    run(snap, args) {
      const q = args?.query;
      if (!q) return { content: noText({ error: "query is required" }), isError: true };
      const hits = [];
      for (const [section, value] of Object.entries(snap.data)) {
        const walk = (v, path) => {
          if (v == null) return;
          if (typeof v === "object") {
            const text = [v.title, v.name, v.description, v.body, v.vendor, v.client, v.number].filter(Boolean).join(" ");
            if (text) {
              if (match(text, q)) hits.push({ module: section, item: v });
              return;
            }
            for (const [k, child] of Object.entries(v)) walk(child, `${path}.${k}`);
          }
        };
        walk(value, section);
      }
      return hits.slice(0, 40);
    },
  },
];

const TOOL_BY_NAME = new Map(TOOLS.map((t) => [t.name, t]));

export function handleRequest(req) {
  const { id, method, params } = req;
  const reply = (result) => ({ jsonrpc: "2.0", id, result });
  const fail = (code, message) => ({ jsonrpc: "2.0", id, error: { code, message } });

  switch (method) {
    case "initialize":
      return reply({
        protocolVersion: PROTOCOL_VERSION,
        capabilities: { tools: {} },
        serverInfo: { name: "personal-os", version: "1.0.0" },
      });
    case "ping":
      return reply({});
    case "tools/list":
      return reply({ tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
    case "tools/call": {
      const tool = TOOL_BY_NAME.get(params?.name);
      if (!tool) return fail(-32602, `unknown tool "${params?.name}"`);
      try {
        const out = tool.run(loadSnapshot(), params?.arguments);
        return out && out.content ? reply(out) : reply({ content: noText(out) });
      } catch (error) {
        return reply({ content: noText({ error: `cannot read snapshot at ${snapshotPath()}: ${error.message}` }), isError: true });
      }
    }
    case "notifications/initialized":
    case "notifications/cancelled":
      return null; // notifications never get a response
    default:
      return fail(-32601, `method "${method}" not supported — this server is read-only`);
  }
}

/* Run only as a program, not when imported by tests. */
if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const rl = createInterface({ input: process.stdin });
  rl.on("line", (line) => {
    if (!line.trim()) return;
    let res;
    try {
      res = handleRequest(JSON.parse(line));
    } catch {
      res = { jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse error" } };
    }
    if (res) process.stdout.write(`${JSON.stringify(res)}\n`);
  });
}
