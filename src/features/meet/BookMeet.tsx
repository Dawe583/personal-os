"use client";

import { useEffect, useState, useSyncExternalStore, type FormEvent } from "react";
import { Input } from "@heroui/react/input";
import { CalendarCheck, LinkSimple } from "@/components/icons";
import { Badge, Button, Card, EmptyState, Field } from "@/components/ui/primitives";
import { addDays } from "@/lib/dates";
import { translate, type TFunction } from "@/lib/i18n";
import { dictionary, loadLocale, subscribeLocales } from "@/lib/locale-loader";
import { bookingPageId, getAvailability, reserveBooking, type Availability } from "@/lib/public-booking";
import type { Locale } from "@/lib/types";

const subscribe = () => () => {};
const browserLocale = (): Locale => navigator.language.toLowerCase().startsWith("cs") ? "cs" : "en";
const serverLocale = (): Locale => "en";

export function BookMeet({ slug }: { slug: string }) {
  const page = bookingPageId(slug);
  const locale = useSyncExternalStore(subscribe, browserLocale, serverLocale);
  const loaded = useSyncExternalStore(subscribeLocales, () => dictionary(locale) !== undefined, () => locale === "en");
  useEffect(() => { document.documentElement.lang = locale; void loadLocale(locale); }, [locale]);
  const t: TFunction = (key, vars) => translate(loaded ? locale : "en", key, vars);
  const language = locale === "cs" ? "cs-CZ" : "en-GB";
  const [query, setQuery] = useState<{ day?: string }>({});
  const [result, setResult] = useState<{ query: typeof query; data: Availability | null; error?: boolean }>();
  const [slot, setSlot] = useState<string>();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [attempt, setAttempt] = useState<string>();
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<"taken" | "invalid" | "limit" | "unavailable" | "network">();
  const [done, setDone] = useState<{ time: string; zone: string }>();

  useEffect(() => {
    if (!page) return;
    let current = true;
    void getAvailability(page, query.day).then(
      (data) => { if (current) setResult({ query, data }); },
      () => { if (current) setResult({ query, data: null, error: true }); },
    );
    return () => { current = false; };
  }, [page, query]);

  const availability = result?.data;
  const current = result?.query === query;
  const loading = !!page && !current;
  const canBook = current && !pending && !!slot && !!availability?.slots.includes(slot);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!page || !availability || !canBook || !slot) return;
    const id = attempt ?? crypto.randomUUID();
    setAttempt(id);
    setNotice(undefined);
    setPending(true);
    try {
      const outcome = await reserveBooking(page, availability.version, slot, name.trim(), email.trim(), id);
      if (outcome === "booked") {
        setDone({ time: slot, zone: availability.zone });
      } else {
        setNotice(outcome);
        if (outcome === "taken" || outcome === "unavailable") {
          setSlot(undefined);
          setAttempt(undefined);
          setQuery({ day: availability.day });
        }
      }
    } catch {
      setNotice("network");
    } finally {
      setPending(false);
    }
  }

  if (!availability && !loading) {
    return (
      <main className="grid min-h-dvh place-items-center px-6">
        <EmptyState icon={<LinkSimple />} title={t(result?.error ? "booking.online.network" : "booking.picker.notFound")}
          action={result?.error && <Button onPress={() => setQuery({ ...query })}>{t("booking.online.retry")}</Button>} />
      </main>
    );
  }

  const dateFormatter = new Intl.DateTimeFormat(language, { dateStyle: "full", timeZone: "UTC" });
  const timeFormatter = new Intl.DateTimeFormat(language, {
    hour: "2-digit", minute: "2-digit", timeZone: availability?.zone,
  });
  const offsetFormatter = new Intl.DateTimeFormat(language, { timeZone: availability?.zone, timeZoneName: "shortOffset" });
  const choices = availability?.slots.map((time) => ({ time, label: timeFormatter.format(new Date(time)) }));
  const labelCounts = new Map<string, number>();
  for (const { label } of choices ?? []) labelCounts.set(label, (labelCounts.get(label) ?? 0) + 1);
  const days: string[] = [];
  if (availability) {
    for (let day = availability.min_day; day <= availability.max_day; day = addDays(day, 1)) days.push(day);
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col gap-6 px-5 py-10">
      <header className="space-y-2 text-center">
        {availability && <Badge>{t(`meet.kind.${availability.kind}`)} · {availability.minutes} min</Badge>}
        <h1 className="text-2xl font-semibold">{t("booking.public.title")}</h1>
        {availability && <p className="text-sm text-fg-muted">{t("booking.public.tz")} ({availability.zone})</p>}
        <p className="text-sm text-fg-muted">{t("booking.picker.requestOnly")}</p>
      </header>
      {done ? (
        <Card className="p-6 text-center" role="status">
          <CalendarCheck className="mx-auto mb-3 size-8 text-accent" aria-hidden />
          <p className="text-lg font-medium">{t("booking.online.received")}</p>
          <p className="mt-2 text-sm">{new Intl.DateTimeFormat(language, { dateStyle: "full", timeStyle: "short", timeZone: done.zone }).format(new Date(done.time))}</p>
          <p className="mt-2 text-sm text-fg-muted">{t("booking.picker.doneHint")}</p>
        </Card>
      ) : availability ? (
        <form onSubmit={submit} className="space-y-4">
          <Card className="space-y-4 p-5">
            <label className="block space-y-2 text-sm font-medium">
              <span>{t("booking.picker.date")}</span>
              <select className="block w-full rounded-lg border border-hairline bg-bg-elevated p-2.5" value={loading ? query.day ?? availability.day : availability.day}
                disabled={pending} onChange={(event) => { setSlot(undefined); setAttempt(undefined); setNotice(undefined); setQuery({ day: event.target.value }); }}>
                {days.map((day) => <option key={day} value={day}>{dateFormatter.format(new Date(day + "T12:00:00Z"))}</option>)}
              </select>
            </label>
            <fieldset disabled={pending} className="space-y-2">
              <legend className="text-sm font-medium">{t("booking.picker.slot")}</legend>
              {loading ? <p role="status" className="text-sm text-fg-muted">{t("booking.online.loading")}</p>
                : availability.slots.length === 0 ? <p className="text-sm text-fg-muted">{t("booking.picker.none")}</p>
                : <div className="flex flex-wrap gap-2">{choices?.map(({ time, label }) => {
                    const offset = labelCounts.get(label)! > 1 && offsetFormatter.formatToParts(new Date(time)).find((part) => part.type === "timeZoneName")?.value;
                    return <button key={time} type="button" aria-pressed={slot === time}
                      onClick={() => { setSlot(time); setAttempt(undefined); setNotice(undefined); }}
                      className={`rounded-lg border px-3 py-2 text-sm font-medium ${slot === time ? "border-accent bg-accent/10 text-fg" : "border-hairline bg-bg-elevated text-fg-muted hover:text-fg"}`}>
                      {label}{offset ? ` (${offset})` : ""}
                    </button>;
                  })}</div>}
            </fieldset>
          </Card>
          <Card className="space-y-4 p-5">
            <Field label={t("booking.picker.name")}><Input name="name" autoComplete="name" required maxLength={120} disabled={pending} value={name} onChange={(e) => { setName(e.target.value); setAttempt(undefined); }} /></Field>
            <Field label={t("booking.picker.email")}><Input name="email" type="email" autoComplete="email" required maxLength={254} disabled={pending} value={email} onChange={(e) => { setEmail(e.target.value); setAttempt(undefined); }} /></Field>
            <p className="text-xs text-fg-muted">{t("booking.online.privacy")}</p>
            {notice && <p role="alert" className="text-sm text-fg">{t(`booking.online.${notice}`)}</p>}
            <Button type="submit" isDisabled={!canBook || !name.trim() || !email.trim()}>{t("booking.picker.book")}</Button>
          </Card>
        </form>
      ) : <p role="status" className="text-center text-sm text-fg-muted">{t("booking.online.loading")}</p>}
    </main>
  );
}
