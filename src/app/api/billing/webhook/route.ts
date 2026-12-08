import { billingConfig, billingDatabase, checkoutBillingWrite, recordBillingEvent, stripeRetrieve, subscriptionBillingWrite, verifyStripeSignature, writeBillingAccount, type BillingWrite } from "@/lib/billing-server";

const reply = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

function eventObject(event: unknown): Record<string, unknown> | undefined {
  if (!event || typeof event !== "object" || Array.isArray(event)) return undefined;
  return event as Record<string, unknown>;
}

export async function POST(request: Request) {
  const config = billingConfig({ webhook: true });
  if (!config?.webhookSecret) return reply({ error: "unavailable" }, 503);
  const payload = await request.text();
  if (!verifyStripeSignature(payload, request.headers.get("stripe-signature"), config.webhookSecret)) {
    return reply({ error: "invalidSignature" }, 400);
  }

  let event: Record<string, unknown>;
  try {
    const parsed = eventObject(JSON.parse(payload));
    if (!parsed) return reply({ error: "invalid" }, 400);
    event = parsed;
  } catch {
    return reply({ error: "invalid" }, 400);
  }

  const data = eventObject(event.data);
  const object = data?.object;
  try {
    let write: BillingWrite | undefined;
    if (event.type === "checkout.session.completed") {
      const checkout = checkoutBillingWrite(object);
      if (checkout?.subscriptionId) {
        const subscription = subscriptionBillingWrite(await stripeRetrieve(`/subscriptions/${checkout.subscriptionId}`, config.stripeSecret));
        write = subscription ? { ...subscription, userId: checkout.userId ?? subscription.userId } : checkout;
      } else {
        write = checkout;
      }
    }
    if (event.type === "customer.subscription.created" || event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted") {
      write = subscriptionBillingWrite(object);
    }
    if (!write) return reply({ received: true, ignored: true });

    const db = billingDatabase(config);
    await writeBillingAccount(db, write);
    let userId = write.userId;
    if (!userId) {
      const { data } = await db.from("billing_accounts").select("user_id").eq("stripe_customer_id", write.customerId).maybeSingle<{ user_id: string }>();
      userId = data?.user_id;
    }
    const lifecycle = event.type === "checkout.session.completed" ? "checkout_completed"
      : event.type === "customer.subscription.deleted" ? "subscription_canceled"
      : write.status ? `subscription_${write.status}` : undefined;
    if (lifecycle) await recordBillingEvent(db, userId, lifecycle).catch(() => {});
    return reply({ received: true });
  } catch {
    return reply({ error: "unavailable" }, 503);
  }
}
