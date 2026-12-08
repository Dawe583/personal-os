import { authenticatedBillingUser, billingConfig, billingDatabase, stripeRequest } from "@/lib/billing-server";

const reply = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  const config = billingConfig();
  if (!config) return reply({ error: "unavailable" }, 503);
  const db = billingDatabase(config);
  const user = await authenticatedBillingUser(request, db).catch(() => undefined);
  if (!user) return reply({ error: "unauthorized" }, 401);

  const { data, error } = await db.from("billing_accounts")
    .select("stripe_customer_id")
    .eq("user_id", user.id)
    .maybeSingle<{ stripe_customer_id: string }>();
  if (error) return reply({ error: "unavailable" }, 503);
  if (!data?.stripe_customer_id) return reply({ error: "noSubscription" }, 404);

  try {
    const session = await stripeRequest("/billing_portal/sessions", config.stripeSecret, {
      customer: data.stripe_customer_id,
      return_url: `${new URL(request.url).origin}/settings`,
    });
    if (!session.url) return reply({ error: "unavailable" }, 502);
    return reply({ url: session.url });
  } catch {
    return reply({ error: "unavailable" }, 502);
  }
}
