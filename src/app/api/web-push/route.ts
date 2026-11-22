import { authenticatedOwner, database, dispatchConfigured, parseRemove, parseSchedule, pilotOwner, readPushBody, vapidDetails } from "@/lib/web-push/server";

const reply = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function PUT(request: Request) {
  const db = database();
  const pilot = pilotOwner();
  if (!db || !pilot || !dispatchConfigured() || !vapidDetails()) return reply({ error: "unavailable" }, 404);
  try {
    const owner = await authenticatedOwner(request);
    if (owner !== pilot) return reply({ error: "unauthorized" }, 403);
    const schedule = parseSchedule(await readPushBody(request));
    if (!schedule) return reply({ error: "invalid" }, 400);
    const { data, error } = await db.rpc("web_push_register", {
      owner_id: owner, push_endpoint: schedule.endpoint, push_p256dh: schedule.p256dh,
      push_auth: schedule.auth, reminder_time: schedule.time, reminder_zone: schedule.zone,
    }).maybeSingle<{ starts_at: string; expires_at: string }>();
    if (error) return reply({ error: "unavailable" }, 503);
    if (!data) return reply({ error: "subscriptionLimit" }, 409);
    return reply({ startsAt: data.starts_at, expiresAt: data.expires_at });
  } catch {
    return reply({ error: "unavailable" }, 503);
  }
}

export async function DELETE(request: Request) {
  const db = database();
  if (!db) return reply({ error: "unavailable" }, 404);
  try {
    const owner = await authenticatedOwner(request);
    if (!owner) return reply({ error: "unauthorized" }, 403);
    const endpoint = parseRemove(await readPushBody(request));
    if (!endpoint) return reply({ error: "invalid" }, 400);
    const { error } = await db.from("web_push_subscriptions").delete().eq("owner", owner).eq("endpoint", endpoint);
    if (error) return reply({ error: "unavailable" }, 503);
    return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  } catch {
    return reply({ error: "unavailable" }, 503);
  }
}
