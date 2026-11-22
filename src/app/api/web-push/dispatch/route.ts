import { database, dispatchAuthorized, pilotOwner, PUSH_WINDOW_MS, sendDaily, vapidDetails } from "@/lib/web-push/server";

type Claim = { endpoint: string; p256dh: string; auth_key: string; revision: string; due_at: string };
const reply = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  if (!dispatchAuthorized(request)) return reply({ error: "unauthorized" }, 403);
  const db = database();
  const pilot = pilotOwner();
  const vapid = vapidDetails();
  if (!db || !pilot || !vapid) return reply({ error: "unavailable" }, 503);
  try {
    const { data, error } = await db.rpc("web_push_claim", { owner_id: pilot });
    if (error) return reply({ error: "unavailable" }, 503);
    const results = await Promise.all((data as Claim[]).map(async (claim) => {
      const row = db.from("web_push_subscriptions").select("revision")
        .eq("endpoint", claim.endpoint).eq("owner", pilot).eq("revision", claim.revision)
        .gt("expires_at", new Date().toISOString());
      const current = await row.maybeSingle();
      if (current.error) return "failed";
      if (!current.data) return "skipped";
      const ttl = Math.floor((Date.parse(claim.due_at) + PUSH_WINDOW_MS - Date.now()) / 1000);
      if (ttl <= 0) return "skipped";
      const result = await sendDaily(claim, ttl, vapid);
      if (result === "gone") {
        const deleted = await db.from("web_push_subscriptions").delete().eq("endpoint", claim.endpoint)
          .eq("owner", pilot).eq("revision", claim.revision);
        if (deleted.error) return "failed";
      }
      return result;
    }));
    return reply(Object.fromEntries(["accepted", "gone", "skipped", "failed"].map(
      (result) => [result, results.filter((item) => item === result).length],
    )));
  } catch {
    return reply({ error: "unavailable" }, 503);
  }
}
