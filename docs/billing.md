# Subscription billing

Personal OS uses Stripe Checkout and the Stripe customer portal for the Expert subscription. The local workspace never depends on billing: billing state is stored in Supabase only so signed-in users can keep their subscription across devices.

## Setup

1. Apply `supabase/migrations/20261208000000_billing_accounts.sql` to the same Supabase project used by sync.
2. In Stripe, create a recurring monthly Expert price for 15 EUR and copy its `price_...` id.
3. Set these server-only variables in Vercel:
   - `STRIPE_SECRET_KEY`
   - `STRIPE_PRICE_EXPERT_MONTHLY`
   - `STRIPE_WEBHOOK_SECRET`
   - `BILLING_SUPABASE_SECRET` — a Supabase secret key with service-role access to the sync project (`WEB_PUSH_SUPABASE_SECRET` is accepted as a fallback when it is the same project)
   - `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` must already be set for sync.
   - `NEXT_PUBLIC_BILLING_ENFORCE=1` only after the first end-to-end test-payment round trip succeeds.
4. Add a Stripe webhook endpoint for `<deployment-origin>/api/billing/webhook` with:
   - `checkout.session.completed`
   - `customer.subscription.created`
   - `customer.subscription.updated`
   - `customer.subscription.deleted`
5. Enable the Stripe customer portal and allow subscription cancellation and payment-method updates.

## Flow

- `/pricing` opens Stripe Checkout through `POST /api/billing/checkout` with the signed-in Supabase access token.
- Checkout attaches the Supabase user id to the Checkout Session and Subscription metadata.
- The signed webhook verifies `Stripe-Signature` and upserts only server-controlled billing rows in `billing_accounts`.
- Row-level security lets the signed-in owner read their billing row, but only the server can write it.
- `/settings` opens the Stripe customer portal through `POST /api/billing/portal`.
- Cancellation never deletes local data; users can still export their workspace from Settings.
- Checkout, activation, status changes and cancellation append minimal first-party rows to `billing_events` (user id, event, timestamp only) so conversion and churn can be measured without ad analytics.

## Test mode

Use Stripe test keys first and confirm the round trip: pricing → checkout → webhook row → settings portal. Stripe CLI can forward events locally:

```sh
stripe listen --forward-to localhost:3111/api/billing/webhook
```

Use the signing secret printed by the CLI as `STRIPE_WEBHOOK_SECRET` while testing locally.
