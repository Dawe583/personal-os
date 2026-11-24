import { connection } from "next/server";
import { fioUrl, validFioToken } from "@/lib/fio";

export const maxDuration = 30;

const isRealDayKey = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v);

/**
 * `POST /api/fio {token, from, to}` — relays one Fio API download, since Fio sends no CORS headers.
 * The token travels in the body, is used once and is never stored or logged here.
 */
export async function POST(request: Request) {
  await connection();
  const body = (await request.json().catch(() => null)) as { token?: unknown; from?: unknown; to?: unknown } | null;
  const { token, from, to } = body ?? {};
  if (typeof token !== "string" || !validFioToken(token)) return Response.json({ error: "token" }, { status: 400 });
  if (!isRealDayKey(from) || !isRealDayKey(to) || from > to) return Response.json({ error: "range" }, { status: 400 });
  try {
    const res = await fetch(fioUrl(token, from, to), { cache: "no-store", signal: AbortSignal.timeout(20_000) });
    // 409: a second request within 30 s; 500/401/404: a wrong or revoked token.
    if (res.status === 409) return Response.json({ error: "cooldown" }, { status: 429 });
    if (!res.ok) return Response.json({ error: res.status >= 500 || res.status === 401 || res.status === 404 ? "token" : "upstream" }, { status: 502 });
    return Response.json(await res.json(), { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "upstream" }, { status: 504 });
  }
}
