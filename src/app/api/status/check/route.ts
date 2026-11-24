import { lookup } from "node:dns/promises";
import { connection } from "next/server";
import { normalizeUrl, privateHost } from "@/lib/sites";

export const maxDuration = 15;

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** `GET /api/status/check?url=<https://…>` — one uptime probe, done here because most sites send no CORS headers. Redirects are not followed and only public addresses are fetched. */
export async function GET(request: Request) {
  await connection();
  const url = normalizeUrl(new URL(request.url).searchParams.get("url") ?? "");
  if (!url) return json({ error: "invalid url" }, 400);
  try {
    const addresses = await lookup(new URL(url).hostname, { all: true });
    if (!addresses.length || addresses.some((a) => privateHost(a.address))) return json({ error: "private address" }, 400);
  } catch {
    return json({ ok: false, status: 0, ms: 0, error: "dns" });
  }
  const started = performance.now();
  try {
    const res = await fetch(url, {
      method: "GET",
      redirect: "manual",
      cache: "no-store",
      headers: { "User-Agent": "PersonalOS-Uptime/1.0", Accept: "text/html,*/*" },
      signal: AbortSignal.timeout(10_000),
    });
    const ms = Math.round(performance.now() - started);
    await res.body?.cancel();
    return json({ ok: res.status < 400, status: res.status, ms });
  } catch {
    return json({ ok: false, status: 0, ms: Math.round(performance.now() - started), error: "unreachable" });
  }
}
