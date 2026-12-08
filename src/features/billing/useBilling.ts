"use client";

import { useCallback, useEffect, useState } from "react";
import { billingAccountFromRow, expertEntitlement, type BillingAccount, type BillingAccountRow, type ExpertEntitlement } from "@/lib/billing";
import { supabase, syncConfigured } from "@/lib/sync/supabase";

export type BillingPhase = "loading" | "unconfigured" | "signedOut" | "ready" | "unavailable";

export interface BillingState {
  phase: BillingPhase;
  account?: BillingAccount;
  entitlement: ExpertEntitlement;
  refresh: () => Promise<void>;
  checkout: () => Promise<void>;
  portal: () => Promise<void>;
  pending: "checkout" | "portal" | undefined;
}

async function billingSession() {
  const db = await supabase();
  const { data } = await db.auth.getSession();
  return { db, session: data.session };
}

async function openBillingFlow(path: "/api/billing/checkout" | "/api/billing/portal") {
  const { session } = await billingSession();
  if (!session?.access_token) throw new Error("signedOut");
  const response = await fetch(path, {
    method: "POST",
    headers: { authorization: `Bearer ${session.access_token}` },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || typeof body.url !== "string") throw new Error(typeof body.error === "string" ? body.error : "unavailable");
  window.location.assign(body.url);
}

export function useBilling(): BillingState {
  const [phase, setPhase] = useState<BillingPhase>(syncConfigured ? "loading" : "unconfigured");
  const [account, setAccount] = useState<BillingAccount | undefined>();
  const [pending, setPending] = useState<BillingState["pending"]>();

  const refresh = useCallback(async () => {
    if (!syncConfigured) {
      setPhase("unconfigured");
      setAccount(undefined);
      return;
    }
    try {
      const { db, session } = await billingSession();
      if (!session?.user) {
        setPhase("signedOut");
        setAccount(undefined);
        return;
      }
      const { data, error } = await db.from("billing_accounts")
        .select("user_id,stripe_customer_id,stripe_subscription_id,status,price_id,current_period_end,cancel_at_period_end,updated_at")
        .eq("user_id", session.user.id)
        .maybeSingle<BillingAccountRow>();
      if (error) throw error;
      setAccount(data ? billingAccountFromRow(data) : undefined);
      setPhase("ready");
    } catch {
      setPhase("unavailable");
    }
  }, []);

  useEffect(() => {
    if (!syncConfigured) return;
    let alive = true;
    let unsubscribe: (() => void) | undefined;
    void (async () => {
      if (!alive) return;
      await refresh();
      const db = await supabase();
      const { data } = db.auth.onAuthStateChange(() => void refresh());
      unsubscribe = () => data.subscription.unsubscribe();
    })();
    return () => {
      alive = false;
      unsubscribe?.();
    };
  }, [refresh]);

  const run = useCallback(async (kind: "checkout" | "portal") => {
    setPending(kind);
    try {
      await openBillingFlow(kind === "checkout" ? "/api/billing/checkout" : "/api/billing/portal");
    } finally {
      setPending(undefined);
    }
  }, []);

  return {
    phase,
    account,
    entitlement: expertEntitlement(account),
    refresh,
    checkout: () => run("checkout"),
    portal: () => run("portal"),
    pending,
  };
}
