"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { PortalConfig } from "./config";
import { downloadPortalFile, listPortals, loadPortal, portalDb, type PortalDashboardData, type PortalChoice } from "./data";
import { DemoLink, PortalDashboard, PortalLayout, PortalMessage } from "./PortalView";

type Auth = { db: SupabaseClient; userId: string | undefined };
type Result = { state: "error" } | { state: "list"; portals: PortalChoice[] } | { state: "detail"; data: PortalDashboardData | null };

export function PortalClient({ config, slug }: { config: PortalConfig | null; slug?: string }) {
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

  if (!config) return <PortalLayout><PortalMessage title="Agency Client Portal" detail="Private sign-in isn’t configured on this deployment. You can still try the portal with sample data."><DemoLink /></PortalMessage></PortalLayout>;
  if (!auth) return <PortalLayout><PortalMessage title="Opening the portal" detail="Checking your session…" /></PortalLayout>;
  if (!auth.userId) return <PortalLayout><PortalSignIn db={auth.db} /></PortalLayout>;
  return <PortalWorkspace key={JSON.stringify([auth.userId, slug])} db={auth.db} slug={slug} />;
}

function PortalSignIn({ db }: { db: SupabaseClient }) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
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
      setBusy(false);
    }
  }
  return <PortalMessage title="Sign in to your portal" detail="Use the email address your agency invited.">
    <form className="portal-form" onSubmit={(event) => void submit(event)}>
      <label>Email address <input type="email" autoComplete="email" required value={email} disabled={sent || busy} onChange={(e) => setEmail(e.target.value)} /></label>
      {sent && <>
        <p role="status">If you have an invitation, check your email for a sign-in code.</p>
        <label>Sign-in code <input type="text" inputMode="numeric" autoComplete="one-time-code" required pattern="[0-9]{6,10}" maxLength={10} value={code} disabled={busy} onChange={(e) => setCode(e.target.value)} /></label>
      </>}
      {error && <p className="portal-error" role="alert">The code could not be verified. Try again or request a new code.</p>}
      <div className="portal-actions">
        <button type="submit" className="portal-button" disabled={busy}>{busy ? "Please wait…" : sent ? "Sign in" : "Email me a code"}</button>
        {sent && <button type="button" className="portal-secondary" disabled={busy} onClick={() => { setSent(false); setCode(""); setError(false); }}>Start over</button>}
      </div>
    </form>
    <DemoLink />
  </PortalMessage>;
}

function PortalWorkspace({ db, slug }: { db: SupabaseClient; slug?: string }) {
  const [result, setResult] = useState<Result>();
  const [revision, setRevision] = useState(0);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const request = slug === undefined
      ? listPortals(db, controller.signal).then((portals): Result => ({ state: "list", portals }))
      : loadPortal(db, slug, controller.signal).then((data): Result => ({ state: "detail", data }));
    void request.then((value) => {
      if (!controller.signal.aborted) setResult(value);
    }, () => {
      if (!controller.signal.aborted) setResult({ state: "error" });
    });
    return () => controller.abort();
  }, [db, slug, revision]);

  async function signOut() {
    setSigningOut(true);
    setSignOutError(false);
    try {
      if ((await db.auth.signOut({ scope: "local" })).error) setSignOutError(true);
    } catch {
      setSignOutError(true);
    } finally {
      setSigningOut(false);
    }
  }

  const data = result?.state === "detail" ? result.data : null;
  return <PortalLayout identity={data?.client.name} color={data?.client.brand_color} actions={
    <button className="portal-secondary" type="button" disabled={signingOut} onClick={() => void signOut()}>Sign out</button>
  }>
    {signOutError && <p className="portal-error" role="alert">Could not sign out. Try again.</p>}
    {!result ? <PortalMessage title="Opening the portal" detail="Loading your workspace…" />
      : result.state === "error" ? <PortalMessage title="Couldn’t load the portal" detail="Check your connection and try again.">
        <button className="portal-button" type="button" onClick={() => { setResult(undefined); setRevision((n) => n + 1); }}>Try again</button>
      </PortalMessage>
      : result.state === "list" ? <PortalMessage title="Your client portals" detail={result.portals.length ? "Choose a workspace to see its project status and files." : "No client portals are assigned to this account."}>
        {result.portals.length > 0 && <ul className="portal-choices">
          {result.portals.map((portal) => <li key={portal.slug}>
            <Link href={`/portal/${encodeURIComponent(portal.slug)}`} prefetch={false}>
              <span><strong>{portal.name}</strong><small>{portal.project_title}</small></span><ArrowRight size={18} aria-hidden />
            </Link>
          </li>)}
        </ul>}
      </PortalMessage>
      : data ? <PortalDashboard data={data} download={(file, signal) => downloadPortalFile(db, file, signal)} />
        : <PortalMessage title="Portal unavailable" detail="This workspace doesn’t exist or isn’t assigned to this account.">
          <Link className="portal-link-button" href="/portal">View your portals <ArrowRight size={16} aria-hidden /></Link>
        </PortalMessage>}
  </PortalLayout>;
}
