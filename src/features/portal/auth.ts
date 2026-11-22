"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { PortalConfig } from "./config";
import { portalDb } from "./data";

type Auth = { db: SupabaseClient; userId: string | undefined };

export function usePortalAuth(config: PortalConfig | null) {
  const [auth, setAuth] = useState<Auth>();
  const url = config?.url;
  const key = config?.key;
  useEffect(() => {
    if (!url || !key) return;
    const db = portalDb({ url, key });
    const { data: { subscription } } = db.auth.onAuthStateChange((_, session) => {
      setAuth({ db, userId: session?.user.id });
    });
    return () => subscription.unsubscribe();
  }, [url, key]);
  return auth;
}

export function usePortalOtp(db: SupabaseClient) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const submitting = useRef(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError(false);
    try {
      if (sent) {
        const result = await db.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: "email" });
        setError(!!result.error);
      } else {
        await db.auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: false } });
        setSent(true);
      }
    } catch {
      if (sent) setError(true);
      else setSent(true);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  function reset() {
    setSent(false);
    setCode("");
    setError(false);
  }

  return { email, setEmail, code, setCode, sent, busy, error, submit, reset };
}
