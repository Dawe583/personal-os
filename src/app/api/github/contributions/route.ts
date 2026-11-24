import { connection } from "next/server";
import { parseContributions, validGithubLogin } from "@/lib/github";

export const maxDuration = 20;

const json = (body: unknown, status: number, seconds = 0) =>
  Response.json(body, { status, headers: { "Cache-Control": seconds ? `public, max-age=0, s-maxage=${seconds}, stale-while-revalidate=${seconds * 4}` : "no-store" } });

/** `GET /api/github/contributions?user=<login>` — the public contribution calendar, which github.com only serves as HTML without CORS. */
export async function GET(request: Request) {
  await connection();
  const login = new URL(request.url).searchParams.get("user") ?? "";
  if (!validGithubLogin(login)) return json({ error: "invalid user" }, 400);
  try {
    const res = await fetch(`https://github.com/users/${login}/contributions`, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; PersonalOS)", Accept: "text/html" },
      signal: AbortSignal.timeout(12_000),
    });
    if (res.status === 404) return json({ error: "unknown user" }, 404);
    if (!res.ok) return json({ error: "upstream" }, 502);
    const days = parseContributions(await res.text());
    if (!days.length) return json({ error: "no data" }, 502);
    return json({ days }, 200, 3600);
  } catch {
    return json({ error: "timeout" }, 504);
  }
}
