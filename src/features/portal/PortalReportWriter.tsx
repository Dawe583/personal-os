"use client";

import Link from "next/link";
import { ArrowRight, FileText, ShieldCheck } from "@/components/icons";
import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Page } from "@/components/shell/Page";
import { Button, Card, CardHeader, EmptyState, Field, Input } from "@/components/ui/primitives";
import { useT } from "@/lib/i18n";
import { usePortalAuth, usePortalOtp } from "./auth";
import type { PortalConfig } from "./config";
import { ReportComposer } from "./ReportComposer";
import { listReportDestinations, type ReportDestination } from "./report-data";

export function PortalReportWriter({ config }: { config: PortalConfig | null }) {
  const t = useT();
  const auth = usePortalAuth(config);
  return <Page title={t("reports.title")} subtitle={t("reports.subtitle")}>
    <div className="mx-auto max-w-3xl">
      {!config ? <Card>
        <CardHeader icon={<ShieldCheck />} title={t("reports.title")} />
        <EmptyState icon={<FileText />} title={t("reports.previewTitle")} hint={t("reports.notConfigured")} action={<Link className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-accent px-4 text-sm font-medium text-accent-fg shadow-sm transition-[filter] hover:brightness-110" href="/portal/demo">{t("reports.demo")}<ArrowRight aria-hidden className="size-4" /></Link>} />
      </Card>
        : !auth ? <p role="status">{t("reports.loading")}</p>
        : auth.userId ? <WriterSession key={auth.userId} db={auth.db} /> : <WriterSignIn db={auth.db} />}
    </div>
  </Page>;
}

function WriterSignIn({ db }: { db: SupabaseClient }) {
  const t = useT();
  const { email, setEmail, code, setCode, sent, busy, error, submit, reset } = usePortalOtp(db);
  return <Card>
    <form className="space-y-4" onSubmit={(event) => void submit(event)}>
      <p className="text-sm text-fg-muted">{t("reports.signInHint")}</p>
      <Field label={t("reports.email")}>
        <Input type="email" autoComplete="email" required value={email} disabled={sent || busy} onChange={(event) => setEmail(event.target.value)} />
      </Field>
      {sent && <>
        <p className="text-sm text-fg-muted" role="status">{t("reports.codeHint")}</p>
        <Field label={t("reports.code")}>
          <Input type="text" inputMode="numeric" autoComplete="one-time-code" required pattern="[0-9]{6,10}" maxLength={10} value={code} disabled={busy} onChange={(event) => setCode(event.target.value)} />
        </Field>
      </>}
      {error && <p className="text-sm text-danger" role="alert">{t("reports.codeError")}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" disabled={busy}>{t(busy ? "reports.loading" : sent ? "reports.signIn" : "reports.sendCode")}</Button>
        {sent && <Button disabled={busy} onClick={reset}>{t("reports.restart")}</Button>}
      </div>
    </form>
  </Card>;
}

function WriterSession({ db }: { db: SupabaseClient }) {
  const t = useT();
  const [destinations, setDestinations] = useState<ReportDestination[]>();
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutFailed, setSignOutFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void listReportDestinations(db, controller.signal).then((options) => {
      if (!controller.signal.aborted) setDestinations(options);
    }, () => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [db, reload]);

  async function signOut() {
    setSigningOut(true);
    setSignOutFailed(false);
    try {
      if ((await db.auth.signOut({ scope: "local" })).error) setSignOutFailed(true);
    } catch {
      setSignOutFailed(true);
    } finally {
      setSigningOut(false);
    }
  }

  return <div className="space-y-4">
    <div className="flex justify-end"><Button disabled={signingOut} onClick={() => void signOut()}>{t("reports.signOut")}</Button></div>
    {signOutFailed && <p className="text-sm text-danger" role="alert">{t("reports.signOutError")}</p>}
    {failed ? <Card className="space-y-3">
      <p role="alert">{t("reports.loadError")}</p>
      <Button onClick={() => { setFailed(false); setReload((i) => i + 1); }}>{t("reports.retry")}</Button>
    </Card> : !destinations ? <p role="status">{t("reports.loading")}</p>
      : destinations.length ? <ReportComposer db={db} destinations={destinations} />
      : <Card><p>{t("reports.noPermission")}</p></Card>}
  </div>;
}
