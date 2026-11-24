import { lookup, type LookupAddress } from "node:dns";
import http from "node:http";
import https from "node:https";
import type { LookupFunction } from "node:net";
import { connection } from "next/server";
import { normalizeUrl, privateHost } from "@/lib/sites";

export const maxDuration = 15;

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

const PRIVATE = "EPRIVATE";

/** Resolves for the connection itself and refuses private addresses, so a DNS answer can't change between the check and the request. */
const publicLookup = ((hostname: string, options: { all?: boolean }, callback: (err: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void) => {
  lookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, "");
    if (!addresses.length || addresses.some((a) => privateHost(a.address))) return callback(Object.assign(new Error("private address"), { code: PRIVATE }), "");
    if (options.all) callback(null, addresses);
    else callback(null, addresses[0].address, addresses[0].family);
  });
}) as unknown as LookupFunction;

function request(url: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const target = new URL(url);
    const req = (target.protocol === "https:" ? https : http).request(target, {
      method: "GET",
      lookup: publicLookup,
      headers: { "User-Agent": "PersonalOS-Uptime/1.0", Accept: "text/html,*/*" },
      signal: AbortSignal.timeout(10_000),
    }, (res) => {
      resolve(res.statusCode ?? 0);
      res.destroy();
    });
    req.on("error", reject);
    req.end();
  });
}

/** `GET /api/status/check?url=<https://…>` — one uptime probe, done here because most sites send no CORS headers. Redirects are not followed and only public addresses are connected to. */
export async function GET(request_: Request) {
  await connection();
  const url = normalizeUrl(new URL(request_.url).searchParams.get("url") ?? "");
  if (!url) return json({ error: "invalid url" }, 400);
  const started = performance.now();
  try {
    const status = await request(url);
    return json({ ok: status > 0 && status < 400, status, ms: Math.round(performance.now() - started) });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === PRIVATE) return json({ error: "private address" }, 400);
    return json({ ok: false, status: 0, ms: Math.round(performance.now() - started), error: "unreachable" });
  }
}
