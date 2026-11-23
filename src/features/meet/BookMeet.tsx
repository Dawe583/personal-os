"use client";

import { useEffect, useMemo, useState } from "react";
import { Input } from "@heroui/react/input";
import { CalendarCheck, LinkSimple } from "@/components/icons";
import { Badge, Button, Card, EmptyState, Field } from "@/components/ui/primitives";
import { CalendarPicker } from "@/components/ui/calendar-picker";
import { useLocale, useT, plural } from "@/lib/i18n";
import { addDays } from "@/lib/dates";
import { useStore } from "@/lib/store";
import { bookingText, freeSlots, type BookingRule } from "@/lib/meetings";
import { Providers } from "@/components/shell/Providers";

function slotLabel(ms: number, locale: string, zone?: string) {
  return new Intl.DateTimeFormat(locale === "cs" ? "cs-CZ" : "en-GB", { hour: "2-digit", minute: "2-digit", ...(zone ? { timeZone: zone } : {}) }).format(new Date(ms));
}

function Booking({ rule }: { rule: BookingRule }) {
  const t = useT();
  const locale = useLocale();
  const meetings = useStore((s) => s.meetings);
  const tasks = useStore((s) => s.tasks);
  const people = useStore((s) => s.people);
  const addContact = useStore((s) => s.addContact);
  const saveMeeting = useStore((s) => s.saveMeeting);
  const settings = useStore((s) => s.settings);
  const [pickedDay, setPickedDay] = useState<string>(() => new Date().toLocaleDateString("en-CA", settings.timeZone ? { timeZone: settings.timeZone } : {}));
  const [pickedSlot, setPickedSlot] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const zone = settings.timeZone;
  const today = new Date().toLocaleDateString("en-CA", zone ? { timeZone: zone } : {});
  const maxDay = addDays(today, rule.horizonDays);
  const slots = useMemo(
    () => (pickedDay ? freeSlots(rule, meetings, tasks, pickedDay, pickedDay, new Date(), zone) : []),
    [rule, meetings, tasks, pickedDay, zone],
  );

  const book = () => {
    if (busy || pickedSlot === null || !name.trim() || !email.trim()) return;
    setBusy(true);
    try {
      const mail = email.trim().toLowerCase();
      let contact = people.find((p) => p.email?.toLowerCase() === mail);
      if (!contact) contact = addContact({ name: name.trim(), circle: "work", email: email.trim() });
      const startsAt = new Date(pickedSlot).toISOString();
      const meeting = saveMeeting({ title: `${name.trim()}`, clientId: contact?.id, startsAt, minutes: rule.minutes, kind: rule.kind, status: "booked", source: "booking" });
      if (!meeting) { setBusy(false); return; }
      setDone(bookingText(rule, meeting, locale));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col gap-6 px-5 py-10">
      <header className="space-y-1 text-center">
        <Badge>{t(`meet.kind.${rule.kind}`)} · {rule.minutes} min</Badge>
        <h1 className="text-2xl font-semibold">{t("booking.public.title")}</h1>
        <p className="text-sm text-fg-muted">{t("booking.public.tz")}{settings.timeZone ? ` (${settings.timeZone})` : ""}</p>
        <p className="text-xs text-fg-subtle">{t("booking.picker.requestOnly")}</p>
      </header>
      {done ? (
        <Card className="p-6 text-center">
          <CalendarCheck className="mx-auto mb-3 size-8 text-accent" />
          <p className="text-lg font-medium">{done}</p>
          <p className="mt-2 text-sm text-fg-muted">{t("booking.picker.doneHint")}</p>
        </Card>
      ) : (
        <>
          <Card className="space-y-3 p-5">
            <Field label={t("booking.picker.date")}>
              <CalendarPicker value={pickedDay} onChange={(v) => { setPickedDay(v); setPickedSlot(null); }} min={today} max={maxDay} aria-label={t("booking.picker.date")} />
            </Field>
            <Field label={`${t("booking.picker.slot")} — ${plural(locale, slots.length, [t("booking.slots.one", { n: slots.length }), t("booking.slots.few", { n: slots.length }), t("booking.slots.many", { n: slots.length })])}`}>
              {slots.length === 0
                ? <p className="text-sm text-fg-muted">{t("booking.picker.none")}</p>
                : <div className="flex flex-wrap gap-2">
                    {slots.map((ms) => (
                      <button key={ms} type="button" onClick={() => setPickedSlot(ms)}
                        className={`rounded-lg border px-3 py-2 text-sm font-medium transition ${pickedSlot === ms ? "border-accent bg-accent/10 text-fg" : "border-hairline bg-bg-elevated text-fg-muted hover:text-fg"}`}>
                        {slotLabel(ms, locale, zone)}
                      </button>
                    ))}
                  </div>}
            </Field>
          </Card>
          <Card className="space-y-4 p-5">
            <Field label={t("booking.picker.name")}><Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("booking.picker.name.ph")} /></Field>
            <Field label={t("booking.picker.email")}><Input inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t("booking.picker.email.ph")} /></Field>
            <Button onPress={book} isDisabled={busy || pickedSlot === null || !name.trim() || !email.trim()}>{t("booking.picker.book")}</Button>
          </Card>
        </>
      )}
    </div>
  );
}

function BookMeetInner({ slug }: { slug: string }) {
  const t = useT();
  const hydrated = useStore((s) => s.hydrated);
  const rules = useStore((s) => s.bookingRules);
  const rule = rules.find((r) => r.slug === slug && r.active);
  // A fresh browser has no published workspace; stop spinning and say the link resolves nothing here.
  const [gaveUp, setGaveUp] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setGaveUp(true), 4000);
    return () => clearTimeout(id);
  }, []);
  if (!hydrated && !gaveUp) return <div className="grid min-h-dvh place-items-center text-fg-muted">…</div>;
  if (!rule) return (
    <div className="grid min-h-dvh place-items-center px-6">
      <EmptyState icon={<LinkSimple />} title={t("booking.picker.notFound")} />
    </div>
  );
  return <Booking rule={rule} />;
}

export function BookMeet({ slug }: { slug: string }) {
  return <Providers><BookMeetInner slug={slug} /></Providers>;
}
