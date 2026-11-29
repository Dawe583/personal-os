import { authenticatedOwner, database, parseRemove, pilotOwner, readPushBody, sendPush, TEST_COOLDOWN_MS, vapidDetails } from "@/lib/web-push/server";

const reply = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** Sends one content-free test push to the caller's own registered device, at most every 30 seconds. */
export async function POST(request: Request) {
  const db = database();
  const pilot = pilotOwner();
  const vapid = vapidDetails();
  if (!db || !pilot || !vapid) return reply({ error: "unavailable" }, 404);
  try {
    const owner = await authenticatedOwner(request);
    if (owner !== pilot) return reply({ error: "unauthorized" }, 403);
    const endpoint = parseRemove(await readPushBody(request));
    if (!endpoint) return reply({ error: "invalid" }, 400);
    const now = new Date();
    const { data, error } = await db.from("web_push_subscriptions").update({ tested_at: now.toISOString() })
      .eq("owner", owner).eq("endpoint", endpoint).gt("expires_at", now.toISOString())
      .or(`tested_at.is.null,tested_at.lt.${new Date(now.getTime() - TEST_COOLDOWN_MS).toISOString()}`)
      .select("endpoint, p256dh, auth_key").maybeSingle<{ endpoint: string; p256dh: string; auth_key: string }>();
    if (error) return reply({ error: "unavailable" }, 503);
    if (!data) return reply({ error: "tryLater" }, 429);
    const result = await sendPush(data, { type: "test" }, 120, vapid);
    if (result === "gone") {
      await db.from("web_push_subscriptions").delete().eq("owner", owner).eq("endpoint", endpoint);
      return reply({ error: "gone" }, 410);
    }
    return result === "accepted" ? reply({}, 202) : reply({ error: "failed" }, 502);
  } catch {
    return reply({ error: "unavailable" }, 503);
  }
}
