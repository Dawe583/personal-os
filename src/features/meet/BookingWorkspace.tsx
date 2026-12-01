"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button, Card } from "@/components/ui/primitives";
import { useLocale, useT } from "@/lib/i18n";
import type { BookingRule } from "@/lib/meetings";
import { BOOKING_REQUEST_PAGE_SIZE, bookingDashboard, bookingPagePath, bookingPublishingHolds, bookingSnapshot, declineBooking, pauseBooking, publishBooking, type BookingDashboard, type BookingRequest, type PublishedPage } from "@/lib/public-booking";
import { useStore } from "@/lib/store";
import { useSync } from "@/lib/sync/client";
import { syncConfigured } from "@/lib/sync/supabase";

type Options = { data: BookingDashboard; busy: boolean; change: (action: () => Promise<unknown>) => void };
type Content = (options?: Options) => ReactNode;
type BookingError = "booking.online.network" | "booking.online.activeLimit" | "booking.online.historyLimit";

export function BookingWorkspace({ rules, children }: { rules: BookingRule[]; children: Content }) {
  const t = useT();
  const email = useSync((s) => s.email);
  const loading = useSync((s) => s.phase === "loading");
  if (email) return <SignedInBookingWorkspace key={email} rules={rules}>{children}</SignedInBookingWorkspace>;
  return <>
    {children()}
    <p className="text-sm text-fg-muted">{t(!syncConfigured ? "booking.online.notConfigured" : loading ? "booking.online.loading" : "booking.online.signIn")}
      {syncConfigured && !loading && <>{" "}<Link href="/settings" className="underline">{t("nav.settings")}</Link></>}
    </p>
  </>;
}

function SignedInBookingWorkspace({ rules, children }: { rules: BookingRule[]; children: Content }) {
  const t = useT();
  const [data, setData] = useState<BookingDashboard>();
  const [offset, setOffset] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<BookingError>();

  useEffect(() => {
    let mounted = true;
    void bookingDashboard().then(
      (value) => { if (mounted) setData(value); },
      () => { if (mounted) setError("booking.online.network"); },
    );
    return () => { mounted = false; };
  }, []);

  async function change(action: () => Promise<unknown>, requestedOffset = offset) {
    if (busy) return;
    setBusy(true);
    setError(undefined);
    try {
      await action();
      const updated = await bookingDashboard(requestedOffset);
      if (requestedOffset > 0 && !updated.requests.length) {
        const previous = Math.max(0, requestedOffset - BOOKING_REQUEST_PAGE_SIZE);
        setData(await bookingDashboard(previous));
        setOffset(previous);
      } else {
        setData(updated);
        setOffset(requestedOffset);
      }
    } catch (error) {
      const code = error && typeof error === "object" && "code" in error ? error.code : undefined;
      setError(code === "PBU01" ? "booking.online.activeLimit" : code === "PBU02" ? "booking.online.historyLimit" : "booking.online.network");
    } finally {
      setBusy(false);
    }
  }

  const orphaned = data?.pages.filter((page) => page.published && !rules.some((rule) => rule.id === page.rule_id)) ?? [];

  return <>
    {children(data && { data, busy, change })}
    <Card className="space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-medium">{t("booking.online.requests")}</h2>
        <Button variant="glass" isDisabled={busy || (!data && !error)} onPress={() => void change(async () => {}, 0)}>{t("booking.online.refresh")}</Button>
      </div>
      {error && <p role="alert" className="text-sm">{t(error)}</p>}
      {!error && !data && <p role="status" className="text-sm text-fg-muted">{t("booking.online.loading")}</p>}
      {data && !data.requests.length && <p className="text-sm text-fg-muted">{t("booking.online.emptyRequests")}</p>}
      {data?.requests.slice(0, BOOKING_REQUEST_PAGE_SIZE).map((request) => <RequestRow key={request.id} request={request} busy={busy} change={change} />)}
      {data && (offset > 0 || data.requests.length > BOOKING_REQUEST_PAGE_SIZE) && <div className="flex flex-wrap gap-2">
        <Button variant="glass" isDisabled={busy || !offset} onPress={() => void change(async () => {}, offset - BOOKING_REQUEST_PAGE_SIZE)}>{t("booking.online.previous")}</Button>
        <Button variant="glass" isDisabled={busy || data.requests.length <= BOOKING_REQUEST_PAGE_SIZE} onPress={() => void change(async () => {}, offset + BOOKING_REQUEST_PAGE_SIZE)}>{t("booking.online.next")}</Button>
      </div>}
    </Card>
    {orphaned.length > 0 && <Card className="space-y-3 p-4">
      <h2 className="font-medium">{t("booking.online.orphaned")}</h2>
      {orphaned.map((page) => <div key={page.id} className="flex flex-wrap items-center justify-between gap-2">
        <span>{page.slug}</span><PauseButton page={page} busy={busy} change={change} />
      </div>)}
    </Card>}
  </>;
}

function PauseButton({ page, busy, change }: { page: PublishedPage } & Pick<Options, "busy" | "change">) {
  const t = useT();
  return <Button variant="glass" isDisabled={busy} onPress={() => change(() => pauseBooking(page.id))}>{t("booking.online.pause")}</Button>;
}

export function BookingControls({ rule, data, busy, change }: { rule: BookingRule } & Options) {
  const t = useT();
  const language = useLocale() === "cs" ? "cs-CZ" : "en-GB";
  const page = data.pages.find((item) => item.rule_id === rule.id);
  const live = page?.published;

  function publish() {
    const { meetings, tasks, settings } = useStore.getState();
    const zone = settings.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone;
    change(async () => {
      const holds = await bookingPublishingHolds();
      return publishBooking(bookingSnapshot(rule, meetings, tasks, zone, new Date(), holds));
    });
  }

  async function copy(page: PublishedPage) {
    try {
      await navigator.clipboard.writeText(new URL(bookingPagePath(page), window.location.origin).href);
      toast.success(t("booking.rule.copied"));
    } catch {
      toast.error(t("booking.online.copyFailed"));
    }
  }

  return <div className="mt-3 space-y-2 border-t border-hairline pt-3">
    {live && <p className="text-sm text-fg-muted">{t("booking.online.until", { date: new Intl.DateTimeFormat(language, { dateStyle: "medium", timeStyle: "short", timeZone: page.zone }).format(new Date(page.expires_at)), zone: page.zone })}</p>}
    <div className="flex flex-wrap gap-2">
      {rule.active && <Button variant="glass" isDisabled={busy} onPress={publish}>{t(live ? "booking.online.republish" : "booking.online.publish")}</Button>}
      {live && <><Button variant="glass" isDisabled={busy} onPress={() => void copy(page)}>{t("booking.rule.copy")}</Button>
        <Link href={bookingPagePath(page)} target="_blank" rel="noreferrer" className="self-center px-2 text-sm underline">{t("booking.online.openLink")}</Link></>}
      {page?.published && <PauseButton page={page} busy={busy} change={change} />}
    </div>
  </div>;
}

function RequestRow({ request, busy, change }: { request: BookingRequest } & Pick<Options, "busy" | "change">) {
  const t = useT();
  const locale = useLocale();
  const imported = useStore((state) => state.meetings.some((meeting) => meeting.id === request.id));
  const [confirming, setConfirming] = useState(false);
  const time = new Intl.DateTimeFormat(locale === "cs" ? "cs-CZ" : "en-GB", { dateStyle: "medium", timeStyle: "short" }).format(new Date(request.starts_at));

  function add() {
    const { meetings, people, saveMeeting } = useStore.getState();
    if (meetings.some(({ id }) => id === request.id)) return;
    const client = people.find((person) => person.email?.toLowerCase() === request.guest_email);
    if (!saveMeeting({
      id: request.id, title: request.guest_name, startsAt: request.starts_at, agenda: request.guest_email, clientId: client?.id,
      minutes: (Date.parse(request.ends_at) - Date.parse(request.starts_at)) / 60_000, kind: request.kind, source: "booking", status: "booked",
    })) toast.error(t("booking.online.importFailed"));
  }

  function decline() {
    change(async () => {
      await declineBooking(request.id);
      const { meetings, saveMeeting } = useStore.getState();
      const meeting = meetings.find(({ id }) => id === request.id);
      if (meeting?.source === "booking") saveMeeting({ ...meeting, status: "cancelled" });
    });
  }

  return <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-3">
    <div className="min-w-0 break-words">
      <p className="font-medium">{request.guest_name}</p>
      <p className="text-sm text-fg-muted">{time} · {request.guest_email}</p>
    </div>
    <div className="flex flex-wrap items-center gap-2">
      {confirming ? <>
        <Button variant="glass" isDisabled={busy} onPress={decline}>{t("booking.online.release")}</Button>
        <Button variant="glass" isDisabled={busy} onPress={() => setConfirming(false)}>{t("booking.online.keep")}</Button>
      </> : <>
        {imported ? <span className="text-sm text-fg-muted">{t("booking.online.imported")}</span>
          : <Button variant="glass" isDisabled={busy} onPress={add}>{t("booking.online.import")}</Button>}
        <Button variant="glass" isDisabled={busy} onPress={() => setConfirming(true)}>{t("booking.online.decline")}</Button>
      </>}
    </div>
  </div>;
}
