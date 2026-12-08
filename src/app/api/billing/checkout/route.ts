import { authenticatedBillingUser, billingConfig, billingDatabase, recordBillingEvent, stripeRequest } from "@/lib/billing-server";

const reply = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  const config = billingConfig();
  if (!config) return reply({ error: "unavailable" }, 503);
  const db = billingDatabase(config);
  const user = await authenticatedBillingUser(request, db).catch(() => undefined);
  if (!user) return reply({ error: "unauthorized" }, 401);

  try {
    const { data: existing } = await db.from("billing_accounts")
      .select("stripe_customer_id,status")
      .eq("user_id", user.id)
      .maybeSingle<{ stripe_customer_id: string; status: string | null }>();
    if (existing?.status === "active" || existing?.status === "trialing" || existing?.status === "past_due") {
      return reply({ error: "existingSubscription" }, 409);
    }
    const origin = new URL(request.url).origin;
    const session = await stripeRequest("/checkout/sessions", config.stripeSecret, {
      mode: "subscription",
      "line_items[0][price]": config.expertPriceId,
      "line_items[0][quantity]": "1",
      success_url: `${origin}/settings?billing=success`,
      cancel_url: `${origin}/pricing?billing=cancelled`,
      client_reference_id: user.id,
      customer: existing?.stripe_customer_id,
      customer_email: existing?.stripe_customer_id ? undefined : user.email,
      allow_promotion_codes: true,
      "metadata[user_id]": user.id,
      "subscription_data[metadata][user_id]": user.id,
    });
    if (!session.url) return reply({ error: "unavailable" }, 502);
    await recordBillingEvent(db, user.id, "checkout_started").catch(() => {});
    return reply({ url: session.url });
  } catch {
    return reply({ error: "unavailable" }, 502);
  }
}
