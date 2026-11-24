import http from "node:http";
import https from "node:https";
import { connection } from "next/server";
import { feedUrl, isCalendarText, MAX_FEED_BYTES } from "@/lib/ics-feed";
import { PRIVATE, publicLookup } from "@/lib/public-lookup";

export const maxDuration = 20;

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** Global cap: feeds refresh at most every few minutes per device, so this only bounds abuse. */
const LIMIT = 60;
const WINDOW_MS = 60_000;
let hits: number[] = [];

class FeedError extends Error {}

/** One GET to a public address; resolves to a redirect target or the body, capped at `MAX_FEED_BYTES`. */
function get(url: string): Promise<{ location?: string; text?: string; status: number }> {
  return new Promise((resolve, reject) => {
    const target = new URL(url);
    const req = (target.protocol === "https:" ? https : http).request(target, {
      method: "GET",
      lookup: publicLookup,
      headers: { "User-Agent": "PersonalOS-Calendar/1.0", Accept: "text/calendar,*/*" },
      signal: AbortSignal.timeout(15_000),
    }, (res) => {
      const status = res.statusCode ?? 0;
      if (status >= 300 && status < 400 && res.headers.location) {
        res.destroy();
        const location = URL.parse(res.headers.location, target);
        return location ? resolve({ status, location: location.toString() }) : resolve({ status });
      }
      if (status !== 200) {
        res.destroy();
        return resolve({ status });
      }
      const chunks: Buffer[] = [];
      let size = 0;
      res.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > MAX_FEED_BYTES) return req.destroy(new FeedError("too large"));
        chunks.push(chunk);
      });
      res.on("end", () => resolve({ status, text: Buffer.concat(chunks).toString("utf8") }));
      res.on("error", reject);
    });
    req.on("error", reject);
    req.end();
  });
}

/** Secret feed addresses carry their token in the path, so only TLS is allowed — also after redirects. */
const secure = (input: string) => { const url = feedUrl(input); return url?.startsWith("https://") ? url : undefined; };

/** `POST /api/calendar/feed` with `{ url }` — fetches one read-only iCalendar subscription, since calendar hosts send no CORS headers. The address is private, so it travels in the body, is never logged or stored here, and only public hosts are connected to. */
export async function POST(request: Request) {
  await connection();
  const now = Date.now();
  hits = hits.filter((t) => now - t < WINDOW_MS);
  if (hits.length >= LIMIT) return json({ error: "rate limited" }, 429);
  hits.push(now);
  const body = (await request.json().catch(() => null)) as { url?: unknown } | null;
  let url = typeof body?.url === "string" && body.url.length <= 2048 ? secure(body.url) : undefined;
  if (!url) return json({ error: "invalid url" }, 400);
  try {
    for (let hop = 0; hop < 4; hop++) {
      const res = await get(url);
      if (res.location) {
        url = secure(res.location);
        if (!url) return json({ error: "invalid url" }, 400);
        continue;
      }
      if (res.text === undefined) return json({ error: "unreachable", status: res.status }, 502);
      if (!isCalendarText(res.text)) return json({ error: "not a calendar" }, 422);
      return new Response(res.text, { headers: { "Content-Type": "text/calendar; charset=utf-8", "Cache-Control": "no-store" } });
    }
    return json({ error: "too many redirects" }, 502);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === PRIVATE) return json({ error: "private address" }, 400);
    if (e instanceof FeedError) return json({ error: "too large" }, 413);
    return json({ error: "unreachable" }, 502);
  }
}
