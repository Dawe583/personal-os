/** Explicit launch switch: keep billing invisible in development until Stripe keys and the migration are live. */
export const billingEnforced = process.env.NEXT_PUBLIC_BILLING_ENFORCE === "1";

export const BILLING_STATUSES = ["trialing", "active", "past_due", "canceled", "incomplete", "incomplete_expired", "unpaid", "paused"] as const;
export type BillingStatus = (typeof BILLING_STATUSES)[number];

export interface BillingAccount {
  userId: string;
  customerId: string;
  subscriptionId?: string;
  status?: BillingStatus;
  priceId?: string;
  currentPeriodEnd?: string;
  cancelAtPeriodEnd: boolean;
  updatedAt?: string;
}

export type ExpertEntitlement = "active" | "trialing" | "past_due" | "free";

/** Stripe states that should keep the product open while payment is valid or being fixed. */
export function expertEntitlement(account: Pick<BillingAccount, "status"> | undefined): ExpertEntitlement {
  if (!account?.status) return "free";
  if (account.status === "active") return "active";
  if (account.status === "trialing") return "trialing";
  if (account.status === "past_due") return "past_due";
  return "free";
}

export function expertAccess(entitlement: ExpertEntitlement): boolean {
  return entitlement === "active" || entitlement === "trialing" || entitlement === "past_due";
}

export function billingStatus(value: unknown): BillingStatus | undefined {
  return typeof value === "string" && (BILLING_STATUSES as readonly string[]).includes(value) ? value as BillingStatus : undefined;
}

export interface BillingAccountRow {
  user_id: string;
  stripe_customer_id: string;
  stripe_subscription_id: string | null;
  status: string | null;
  price_id: string | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  updated_at?: string;
}

export function billingAccountFromRow(row: BillingAccountRow): BillingAccount {
  return {
    userId: row.user_id,
    customerId: row.stripe_customer_id,
    subscriptionId: row.stripe_subscription_id ?? undefined,
    status: billingStatus(row.status),
    priceId: row.price_id ?? undefined,
    currentPeriodEnd: row.current_period_end ?? undefined,
    cancelAtPeriodEnd: row.cancel_at_period_end,
    updatedAt: row.updated_at,
  };
}
