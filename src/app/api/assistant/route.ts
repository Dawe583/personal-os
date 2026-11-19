import type { ChatAction } from "@/lib/types";

/**
 * Optional model-backed assistant. Works with any OpenAI-compatible chat completions endpoint.
 * Set AI_API_KEY and AI_MODEL (and AI_BASE_URL for a provider other than OpenAI) on the deployment.
 * Without them the route answers `{ configured: false }` and the client falls back to the on-device assistant.
 */

const SYSTEM = `You are the assistant inside Personal OS, a personal dashboard for tasks, notes, habits and goals.
Answer in the user's language (locale is given), briefly and concretely, using the workspace JSON as the only source of facts.
You never change data yourself. To suggest a change, add it to "actions"; the user approves each one.
Reply with a single JSON object: {"reply": string (markdown), "actions": Action[]}.
Action is {"type":"add_task","title":string,"due"?: "YYYY-MM-DD","priority"?: 0|1|2|3} or {"type":"add_note","title":string,"body"?: string}.
Use at most 8 actions and only when the user asks for something to be created or planned.`;

interface Body {
  messages?: { role: "user" | "assistant"; content: string }[];
  context?: string;
  locale?: string;
}

function cleanActions(value: unknown): ChatAction[] {
  if (!Array.isArray(value)) return [];
  const out: ChatAction[] = [];
  for (const raw of value.slice(0, 8)) {
    if (!raw || typeof raw !== "object") continue;
    const a = raw as Record<string, unknown>;
    if ((a.type !== "add_task" && a.type !== "add_note") || typeof a.title !== "string" || !a.title.trim()) continue;
    const action: ChatAction = { type: a.type, title: a.title.trim().slice(0, 200) };
    if (typeof a.body === "string") action.body = a.body.slice(0, 4000);
    if (typeof a.due === "string" && /^\d{4}-\d{2}-\d{2}$/.test(a.due)) action.due = a.due;
    if (a.priority === 0 || a.priority === 1 || a.priority === 2 || a.priority === 3) action.priority = a.priority;
    out.push(action);
  }
  return out;
}

export async function GET() {
  return Response.json({ configured: Boolean(process.env.AI_API_KEY && process.env.AI_MODEL) }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const key = process.env.AI_API_KEY;
  const model = process.env.AI_MODEL;
  if (!key || !model) return Response.json({ configured: false });

  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return Response.json({ error: "invalid_json" }, { status: 400 });
  }
  const messages = (body.messages ?? []).filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string").slice(-12);
  if (messages.length === 0) return Response.json({ error: "no_messages" }, { status: 400 });

  const base = (process.env.AI_BASE_URL ?? "https://api.openai.com/v1").replace(/\/$/, "");
  try {
    const res = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: SYSTEM },
          { role: "system", content: `locale: ${body.locale === "en" ? "en" : "cs"}\nworkspace: ${String(body.context ?? "{}").slice(0, 24_000)}` },
          ...messages.map((m) => ({ role: m.role, content: m.content.slice(0, 8000) })),
        ],
      }),
      signal: AbortSignal.timeout(45_000),
    });
    if (!res.ok) return Response.json({ error: "upstream", status: res.status }, { status: 502 });
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const text = data.choices?.[0]?.message?.content ?? "";
    let parsed: { reply?: unknown; actions?: unknown } = {};
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = { reply: text };
    }
    const reply = typeof parsed.reply === "string" && parsed.reply.trim() ? parsed.reply : text;
    if (!reply.trim()) return Response.json({ error: "empty" }, { status: 502 });
    return Response.json({ configured: true, reply, actions: cleanActions(parsed.actions) });
  } catch {
    return Response.json({ error: "unreachable" }, { status: 502 });
  }
}
