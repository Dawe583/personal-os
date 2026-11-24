import { lookup, type LookupAddress } from "node:dns";
import http from "node:http";
import https from "node:https";
import type { LookupFunction } from "node:net";
import { connection } from "next/server";
import { normalizeUrl, privateHost } from "@/lib/sites";

export const maxDuration = 15;

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

const PRIVATE = "EPRIVATE";

/** Per-caller cap on probes; "Check all" for the 50-site maximum stays well under it. */
const LIMIT = 120;
const TOTAL_LIMIT = 600;
const WINDOW_MS = 60_000;
const hits = new Map<string, number[]>();
// Kept apart from `hits` so evicting callers never resets the global budget.
const totals = new Map<string, number[]>();

function limited(key: string, now = Date.now(), limit = LIMIT, map = hits): boolean {
  const recent = (map.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  const over = recent.length >= limit;
  if (!over) recent.push(now);
  if (map.size > 10_000) map.clear();
  map.set(key, recent);
  return over;
}

/** Resolves for the connection itself and refuses private addresses, so a DNS answer can't change between the check and the request. */
const publicLookup = ((hostname: string, options: { all?: boolean }, callback: (err: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void) => {
  lookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, "");
    if (!addresses.length || addresses.some((a) => privateHost(a.address))) return callback(Object.assign(new Error("private address"), { code: PRIVATE }), "");
    if (options.all) callback(null, addresses);
    else callback(null, addresses[0].address, addresses[0].family);
  });
}) as unknown as LookupFunction;

/** Status code and response time, timed from after the DNS lookup like the browser's own measurements. */
function request(url: string): Promise<{ status: number; ms: number }> {
  return new Promise((resolve, reject) => {
    const target = new URL(url);
    let started = performance.now();
    const done = (status: number) => resolve({ status, ms: Math.round(performance.now() - started) });
    const req = (target.protocol === "https:" ? https : http).request(target, {
      method: "GET",
      lookup: publicLookup,
      headers: { "User-Agent": "PersonalOS-Uptime/1.0", Accept: "text/html,*/*" },
      signal: AbortSignal.timeout(10_000),
    }, (res) => {
      done(res.statusCode ?? 0);
      res.destroy();
    });
    req.on("upgrade", (res, socket) => {
      socket.destroy();
      done(res.statusCode ?? 101);
    });
    req.once("socket", (socket) => socket.once("lookup", () => { started = performance.now(); }));
    req.on("error", reject);
    req.on("close", () => reject(new Error("closed")));
    req.end();
  });
}

/** `GET /api/status/check?url=<https://…>` — one uptime probe, done here because most sites send no CORS headers. Redirects are not followed and only public addresses are connected to. */
export async function GET(request_: Request) {
  await connection();
  const caller = request_.headers.get("x-forwarded-for")?.split(",")[0].trim() || request_.headers.get("x-real-ip") || "local";
  // Forwarding headers can be spoofed where no proxy rewrites them, so a global cap also bounds total probes.
  if (limited(caller) || limited("*", Date.now(), TOTAL_LIMIT, totals)) return json({ error: "rate limited" }, 429);
  const url = normalizeUrl(new URL(request_.url).searchParams.get("url") ?? "");
  if (!url) return json({ error: "invalid url" }, 400);
  const started = performance.now();
  try {
    const { status, ms } = await request(url);
    return json({ ok: status > 0 && status < 400, status, ms });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === PRIVATE) return json({ error: "private address" }, 400);
    return json({ ok: false, status: 0, ms: Math.round(performance.now() - started), error: "unreachable" });
  }
}
