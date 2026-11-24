"use client";

import { ChatCircle, Coffee, DotsThree, Envelope, Gift, MagnifyingGlass, Phone, Plus, Trash, UsersThree } from "@/components/icons";
import { ClientLink } from "@/features/clients/ClientLink";
import { AnimatePresence, motion } from "motion/react";
import { useSearchParams } from "next/navigation";
import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { Page } from "@/components/shell/Page";
import { AnimatedNumber, Button, Card, CardHeader, EmptyState, Field, Input, ProgressRing, Segmented, Select, Stagger, Textarea } from "@/components/ui/primitives";

import { CalendarPicker } from "@/components/ui/calendar-picker";
import { formatDayMonth, formatDue } from "@/lib/format";
import { useToday } from "@/lib/hooks";
import { useLocale, useT } from "@/lib/i18n";
import type { MessageKey } from "@/lib/locales/en";
import { avatarHue, CADENCES, dueToReachOut, initials, lastTouch, nextBirthday, nextReachOut, touchesPerWeek, upcomingBirthdays, warmth } from "@/lib/people";
import { useStore } from "@/lib/store";
import { CIRCLES, TOUCH_KINDS, type Circle, type Contact, type DayKey, type ID, type TouchKind } from "@/lib/types";
import { cn } from "@/lib/utils";
import { addDays, diffDays } from "@/lib/dates";

const KIND_ICON: Record<TouchKind, ReactNode> = { call: <Phone />, message: <ChatCircle />, meet: <Coffee />, other: <DotsThree /> };
const CADENCE_KEY: Record<number, MessageKey> = { 7: "people.every7", 14: "people.every14", 30: "people.every30", 90: "people.every90", 365: "people.every365" };
const BIRTHDAY_DAYS = 60;
const WEEKS = 12;
const RECENT_TOUCHES = 30;
const scrollTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
const warmthColor = (w: number) => (w >= 0.5 ? "var(--success)" : w >= 0.25 ? "var(--warning)" : "var(--danger)");

/** A text field's draft that follows the saved value when it changes elsewhere (another tab, an undo). */
function useDraft(value: string) {
  const [draft, setDraft] = useState(value);
  const [saved, setSaved] = useState(value);
  if (saved !== value) {
    setSaved(value);
    setDraft(value);
  }
  return [draft, setDraft] as const;
}

function Avatar({ name, size = 40, ring }: { name: string; size?: number; ring?: number }) {
  const hue = avatarHue(name);
  const face = (
    <span
      aria-hidden
      className="grid shrink-0 place-items-center rounded-full font-semibold text-white shadow-sm"
      style={{ width: ring === undefined ? size : size - 10, height: ring === undefined ? size : size - 10, fontSize: size * 0.34, background: `linear-gradient(140deg, hsl(${hue} 72% 60%), hsl(${(hue + 50) % 360} 62% 40%))` }}
    >
      {initials(name)}
    </span>
  );
  if (ring === undefined) return face;
  return <ProgressRing value={ring} size={size} stroke={3} color={warmthColor(ring)}>{face}</ProgressRing>;
}

function useLog() {
  const t = useT();
  const { logTouch, deleteTouch } = useStore.getState();
  return (contact: Contact, kind: TouchKind, on?: DayKey, note?: string): boolean => {
    logTouch(contact.id, { kind, on, note });
    const touch = useStore.getState().people.find((c) => c.id === contact.id)?.touches.find((x) => !contact.touches.some((old) => old.id === x.id));
    if (!touch) {
      toast.error(t("people.historyFull", { name: contact.name }));
      return false;
    }
    toast.success(t("people.logged", { name: contact.name }), { action: { label: t("common.undo"), onClick: () => deleteTouch(contact.id, touch.id) } });
    return true;
  };
}

function Overview({ today }: { today: DayKey }) {
  const t = useT();
  const locale = useLocale();
  const people = useStore((s) => s.people);
  const tracked = people.filter((c) => c.every);
  const due = dueToReachOut(people, today);
  const birthday = upcomingBirthdays(people, today, 366)[0];
  const weeks = touchesPerWeek(people, today, WEEKS);
  const max = Math.max(1, ...weeks);
  const month = people.reduce((n, c) => n + c.touches.filter((x) => diffDays(today, x.on) < 30 && x.on <= today).length, 0);
  const onTrack = tracked.length ? (tracked.length - due.length) / tracked.length : 1;

  return (
    <Stagger className="grid gap-4 md:grid-cols-3" data-testid="people-overview">
      <Card className="flex cursor-pointer items-center gap-4 text-left transition-transform hover:-translate-y-0.5" role="button" tabIndex={0} onClick={() => scrollTo("people-reach")} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && scrollTo("people-reach")}>
        <ProgressRing value={onTrack} size={76} stroke={7} color={warmthColor(onTrack)} label={t("people.inTouch")}>
          <span className="tabular text-sm font-semibold">{Math.round(onTrack * 100)}%</span>
        </ProgressRing>
        <div className="min-w-0">
          <p className="text-xs font-medium text-fg-muted">{t("people.inTouch")}</p>
          <p className="tabular text-2xl font-semibold tracking-tight"><AnimatedNumber value={tracked.length - due.length} /></p>
          <p className="truncate text-xs text-fg-subtle">{due.length ? t("people.toReachOut", { count: String(due.length) }) : t("people.allInTouch")}</p>
        </div>
      </Card>
      <Card className="flex items-center gap-4">
        <div className="glass-soft relative grid size-[76px] shrink-0 place-items-center rounded-full text-accent-text">
          <Gift className="size-7" />
          {birthday?.inDays === 0 && <motion.span className="absolute inset-0 rounded-full border-2 border-accent" animate={{ scale: [1, 1.15, 1], opacity: [0.8, 0, 0.8] }} transition={{ duration: 2, repeat: Infinity }} />}
        </div>
        <div className="min-w-0">
          <p className="text-xs font-medium text-fg-muted">{t("people.nextBirthday")}</p>
          {birthday ? (
            <>
              <p className="truncate text-xl font-semibold tracking-tight">{birthday.contact.name}</p>
              <p className="truncate text-xs text-fg-subtle">
                {birthday.inDays === 0 ? t("people.birthdayToday") : t("people.inDays", { count: String(birthday.inDays), date: formatDayMonth(locale, birthday.on) })}
                {birthday.turns ? ` · ${t("people.turns", { age: String(birthday.turns) })}` : ""}
              </p>
            </>
          ) : (
            <p className="text-sm text-fg-subtle">{t("people.noBirthdays")}</p>
          )}
        </div>
      </Card>
      <Card className="flex items-center gap-4">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-fg-muted">{t("people.touches30")}</p>
          <p className="tabular text-2xl font-semibold tracking-tight"><AnimatedNumber value={month} /></p>
          <p className="truncate text-xs text-fg-subtle">{t("people.weeks", { count: String(WEEKS) })}</p>
        </div>
        <div className="flex h-16 items-end gap-1" aria-hidden>
          {weeks.map((n, i) => (
            <motion.span key={i} className="w-2 rounded-full bg-accent" style={{ opacity: n ? 0.45 + (0.55 * n) / max : 0.15 }} initial={{ height: 2 }} animate={{ height: Math.max(3, (n / max) * 64) }} transition={{ type: "spring", stiffness: 140, damping: 18, delay: i * 0.025 }} />
          ))}
        </div>
      </Card>
    </Stagger>
  );
}

function ReachOut({ today, onSelect }: { today: DayKey; onSelect: (id: ID) => void }) {
  const t = useT();
  const people = useStore((s) => s.people);
  const log = useLog();
  const due = dueToReachOut(people, today);
  return (
    <Card id="people-reach" data-testid="people-reach">
      <CardHeader title={t("people.reachOut")} icon={<ChatCircle />} action={due.length ? <span className="tabular rounded-full bg-accent/10 px-2 py-0.5 text-xs text-accent-text">{due.length}</span> : null} />
      {due.length === 0 ? (
        <EmptyState icon={<UsersThree />} title={t("people.allInTouch")} hint={t("people.allInTouchHint")} />
      ) : (
        <ul className="-mx-2 space-y-1">
          <AnimatePresence initial={false}>
            {due.map(({ contact, overdue }) => (
              <motion.li key={contact.id} layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 24 }} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl px-2 py-2 hover:bg-fill">
                <button type="button" className="flex min-w-40 flex-1 items-center gap-3 text-left" onClick={() => onSelect(contact.id)}>
                  <Avatar name={contact.name} size={44} ring={warmth(contact, today)} />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{contact.name}</span>
                    <span className={cn("block truncate text-xs", overdue > 0 ? "text-warning" : "text-fg-subtle")}>{overdue > 0 ? (overdue === 1 ? t("people.overdue1") : t("people.overdue", { count: String(overdue) })) : t("people.dueToday")}</span>
                  </span>
                </button>
                <div className="ml-auto flex gap-1">
                  {(["call", "message", "meet"] as const).map((kind) => (
                    <Button key={kind} size="icon-sm" variant="ghost" aria-label={t("people.logWith", { kind: t(`people.kind.${kind}`), name: contact.name })} title={t(`people.kind.${kind}`)} onClick={() => log(contact, kind)}>
                      {KIND_ICON[kind]}
                    </Button>
                  ))}
                </div>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
    </Card>
  );
}

function Birthdays({ today, onSelect }: { today: DayKey; onSelect: (id: ID) => void }) {
  const t = useT();
  const locale = useLocale();
  const people = useStore((s) => s.people);
  const soon = upcomingBirthdays(people, today, BIRTHDAY_DAYS);
  return (
    <Card data-testid="people-birthdays">
      <CardHeader title={t("people.birthdays")} icon={<Gift />} />
      {soon.length === 0 ? (
        <p className="text-sm text-fg-subtle">{t("people.noBirthdaysSoon", { count: String(BIRTHDAY_DAYS) })}</p>
      ) : (
        <ul className="-mx-2 space-y-0.5">
          {soon.map(({ contact, on, inDays, turns }) => (
            <li key={contact.id}>
              <button type="button" onClick={() => onSelect(contact.id)} className="flex w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left hover:bg-fill">
                <Avatar name={contact.name} size={32} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{contact.name}</span>
                  <span className="block truncate text-xs text-fg-subtle">{formatDayMonth(locale, on)}{turns ? ` · ${t("people.turns", { age: String(turns) })}` : ""}</span>
                </span>
                <span className={cn("tabular rounded-full px-2 py-0.5 text-xs", inDays === 0 ? "bg-accent text-accent-fg" : inDays <= 7 ? "bg-accent/10 text-accent-text" : "bg-fill text-fg-muted")}>
                  {inDays === 0 ? t("people.today") : t("people.inDaysShort", { count: String(inDays) })}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function CadenceSelect({ value, onChange, label }: { value?: number; onChange: (every?: number) => void; label: string }) {
  const t = useT();
  const custom = value && !(CADENCES as readonly number[]).includes(value) ? value : undefined;
  return (
    <Select aria-label={label} value={value ? String(value) : ""} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : undefined)}>
      <option value="">{t("people.everyNone")}</option>
      {CADENCES.map((d) => <option key={d} value={d}>{t(CADENCE_KEY[d])}</option>)}
      {custom && <option value={custom}>{t("people.everyDays", { count: String(custom) })}</option>}
    </Select>
  );
}

function AddContact({ onAdded }: { onAdded: (id: ID) => void }) {
  const t = useT();
  const addContact = useStore((s) => s.addContact);
  const [name, setName] = useState("");
  const [circle, setCircle] = useState<Circle>("friends");
  const [every, setEvery] = useState<number | undefined>(30);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const c = addContact({ name, circle, every });
    toast.success(t("people.added", { name: c.name }));
    setName("");
    onAdded(c.id);
  };
  return (
    <motion.form initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} onSubmit={submit} className="mb-3 space-y-2 overflow-hidden">
      <Field label={t("people.name")}><Input value={name} onChange={(e) => setName(e.target.value)} maxLength={200} autoFocus /></Field>
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label={t("people.circle")}>
          <Select value={circle} onChange={(e) => setCircle(e.target.value as Circle)}>
            {CIRCLES.map((c) => <option key={c} value={c}>{t(`people.circle.${c}`)}</option>)}
          </Select>
        </Field>
        <Field label={t("people.cadence")}><CadenceSelect value={every} onChange={setEvery} label={t("people.cadence")} /></Field>
      </div>
      <Button type="submit" variant="primary" className="w-full" disabled={!name.trim()}><Plus />{t("people.add")}</Button>
    </motion.form>
  );
}

function Contacts({ today, selected, onSelect }: { today: DayKey; selected?: ID; onSelect: (id: ID) => void }) {
  const t = useT();
  const locale = useLocale();
  const people = useStore((s) => s.people);
  const [query, setQuery] = useState("");
  const [circle, setCircle] = useState<Circle | "all">("all");
  const [adding, setAdding] = useState(false);
  const shown = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    return people
      .filter((c) => (circle === "all" || c.circle === circle) && (!q || [c.name, c.notes, c.email, c.phone].some((v) => v?.toLocaleLowerCase().includes(q))))
      .sort((a, b) => a.name.localeCompare(b.name, locale));
  }, [people, query, circle, locale]);

  return (
    <Card data-testid="people-contacts">
      <CardHeader title={t("people.contacts")} icon={<UsersThree />} action={<Button size="sm" variant={adding ? "ghost" : "glass"} onClick={() => setAdding((a) => !a)}><Plus />{t("people.addContact")}</Button>} />
      <AnimatePresence initial={false}>{adding && <AddContact onAdded={(id) => { setAdding(false); onSelect(id); }} />}</AnimatePresence>
      <div className="mb-3 space-y-2">
        <div className="relative">
          <MagnifyingGlass className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-fg-subtle" />
          <Input className="pl-8" placeholder={t("people.search")} aria-label={t("people.search")} value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <Segmented label={t("people.circle")} value={circle} onChange={setCircle} className="w-full" options={[{ value: "all", label: t("people.all") }, ...CIRCLES.map((c) => ({ value: c, label: t(`people.circle.${c}`) }))]} />
      </div>
      {people.length === 0 ? (
        <EmptyState icon={<UsersThree />} title={t("people.empty")} hint={t("people.emptyHint")} />
      ) : shown.length === 0 ? (
        <p className="py-6 text-center text-sm text-fg-subtle">{t("people.noMatch")}</p>
      ) : (
        <ul className="-mx-2 space-y-0.5">
          {shown.map((c) => {
            const last = lastTouch(c);
            const next = nextReachOut(c);
            return (
              <li key={c.id}>
                <button type="button" aria-pressed={selected === c.id} onClick={() => onSelect(c.id)} className={cn("flex w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left transition-colors", selected === c.id ? "bg-accent/8 ring-1 ring-accent/30" : "hover:bg-fill")}>
                  <Avatar name={c.name} size={40} ring={warmth(c, today)} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{c.name}</span>
                    <span className="block truncate text-xs text-fg-subtle">{last ? t("people.lastTouch", { when: formatDue(locale, last, today) }) : t("people.never")}</span>
                  </span>
                  <span className="hidden shrink-0 text-right text-[11px] text-fg-subtle sm:block">
                    {t(`people.circle.${c.circle}`)}
                    {next && <span className={cn("block", next <= today ? "text-warning" : "")}>{formatDue(locale, next, today)}</span>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function TextField({ label, value, onSave, type = "text", multiline }: { label: string; value: string; onSave: (v: string) => void; type?: string; multiline?: boolean }) {
  const [draft, setDraft] = useDraft(value);
  const save = () => draft !== value && onSave(draft);
  return (
    <Field label={label}>
      {multiline ? (
        <Textarea rows={3} value={draft} maxLength={2000} onChange={(e) => setDraft(e.target.value)} onBlur={save} />
      ) : (
        <Input type={type} value={draft} maxLength={type === "text" ? 200 : 2000} onChange={(e) => setDraft(e.target.value)} onBlur={save} onKeyDown={(e) => e.key === "Enter" && save()} />
      )}
    </Field>
  );
}

function Detail({ contact, today, onDeleted }: { contact: Contact; today: DayKey; onDeleted: () => void }) {
  const t = useT();
  const locale = useLocale();
  const { updateContact, deleteContact, restoreContact, deleteTouch } = useStore.getState();
  const log = useLog();
  const [kind, setKind] = useState<TouchKind>("call");
  const [on, setOn] = useState(today);
  const [note, setNote] = useState("");
  const [showAll, setShowAll] = useState(false);
  const noYear = !!contact.birthday && contact.birthday.length === 5;
  const birthdayInput = contact.birthday ? (noYear ? `2000-${contact.birthday}` : contact.birthday) : "";
  const next = nextReachOut(contact);
  const birthday = contact.birthday ? nextBirthday(contact.birthday, today) : undefined;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!on || on > today) return;
    if (!log(contact, kind, on, note)) return;
    setNote("");
    setOn(today);
  };
  const remove = () => {
    deleteContact(contact.id);
    onDeleted();
    toast(t("people.removed", { name: contact.name }), { action: { label: t("common.undo"), onClick: () => restoreContact(contact) } });
  };

  return (
    <Card data-testid="people-detail">
      <motion.div key={contact.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ type: "spring", stiffness: 260, damping: 26 }}>
        <div className="mb-4 flex items-center gap-4">
          <Avatar name={contact.name} size={64} ring={warmth(contact, today)} />
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-lg font-semibold tracking-tight">{contact.name}</h2>
            <ClientLink name={contact.name} className="text-xs">{t("clients.open", { name: contact.name })}</ClientLink>
            <p className="truncate text-xs text-fg-subtle">
              {next ? (next <= today ? t("people.nextDue", { when: formatDue(locale, next, today) }) : t("people.nextOn", { when: formatDue(locale, next, today) })) : t("people.noCadence")}
              {birthday ? ` · ${birthday.inDays === 0 ? t("people.birthdayToday") : t("people.birthdayOn", { date: formatDayMonth(locale, birthday.on) })}` : ""}
            </p>
          </div>
          <div className="flex gap-1">
            {contact.phone && <a className="icon-tile size-9 rounded-xl [&_svg]:size-4" href={`tel:${contact.phone.replace(/\s+/g, "")}`} aria-label={t("people.callNow", { name: contact.name })} onClick={() => log(contact, "call")}><Phone /></a>}
            {contact.email && <a className="icon-tile size-9 rounded-xl [&_svg]:size-4" href={`mailto:${contact.email}`} aria-label={t("people.emailNow", { name: contact.name })} onClick={() => log(contact, "message")}><Envelope /></a>}
            <Button size="icon" variant="ghost" aria-label={t("people.delete", { name: contact.name })} onClick={remove}><Trash /></Button>
          </div>
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          <TextField label={t("people.name")} value={contact.name} onSave={(name) => updateContact(contact.id, { name })} />
          <Field label={t("people.circle")}>
            <Select value={contact.circle} onChange={(e) => updateContact(contact.id, { circle: e.target.value as Circle })}>
              {CIRCLES.map((c) => <option key={c} value={c}>{t(`people.circle.${c}`)}</option>)}
            </Select>
          </Field>
          <Field label={t("people.cadence")}><CadenceSelect value={contact.every} label={t("people.cadence")} onChange={(every) => updateContact(contact.id, { every })} /></Field>
          <Field label={t("people.birthday")}>
            <div className="flex items-center gap-2">
              <CalendarPicker key={String(noYear)} aria-label={t("people.birthday")} className="flex-1" value={birthdayInput} onChange={(v) => updateContact(contact.id, { birthday: v ? (noYear ? v.slice(5) : v) : undefined })} />
              <label className="flex shrink-0 items-center gap-1.5 text-xs text-fg-muted">
                <input type="checkbox" className="size-4 accent-(--accent)" disabled={!contact.birthday} checked={noYear} onChange={(e) => updateContact(contact.id, { birthday: e.target.checked ? contact.birthday!.slice(5) : `2000-${contact.birthday}` })} />
                {t("people.noYear")}
              </label>
            </div>
          </Field>
          <TextField label={t("people.phone")} type="tel" value={contact.phone ?? ""} onSave={(phone) => updateContact(contact.id, { phone })} />
          <TextField label={t("people.email")} type="email" value={contact.email ?? ""} onSave={(email) => updateContact(contact.id, { email })} />
        </div>
        <div className="mt-2"><TextField label={t("people.notes")} multiline value={contact.notes ?? ""} onSave={(notes) => updateContact(contact.id, { notes })} /></div>

        <form onSubmit={submit} className="glass-soft mt-4 space-y-2 rounded-2xl p-3">
          <p className="text-xs font-medium text-fg-muted">{t("people.logTouch")}</p>
          <Segmented label={t("people.kind")} value={kind} onChange={setKind} className="w-full" options={TOUCH_KINDS.map((k) => ({ value: k, label: t(`people.kind.${k}`), icon: KIND_ICON[k] }))} />
          <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
            <CalendarPicker aria-label={t("people.when")} value={on} max={today} min={addDays(today, -3650)} onChange={setOn} />
            <Input className="col-span-2 row-start-2" placeholder={t("people.note")} aria-label={t("people.note")} value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} />
            <Button type="submit" variant="primary" disabled={!on || on > today}>{t("people.log")}</Button>
          </div>
        </form>

        <h3 className="mt-4 mb-2 text-xs font-medium text-fg-muted">{t("people.timeline")}</h3>
        {contact.touches.length === 0 ? (
          <p className="text-sm text-fg-subtle">{t("people.noTouches")}</p>
        ) : (
          <ol className="relative ml-3 space-y-3 border-l border-hairline pl-5" data-testid="people-timeline">
            <AnimatePresence initial={false}>
              {(showAll ? contact.touches : contact.touches.slice(0, RECENT_TOUCHES)).map((x) => (
                <motion.li key={x.id} layout initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 16 }} className="group relative">
                  <span className="absolute top-0.5 -left-[31px] grid size-5 place-items-center rounded-full bg-accent text-white ring-4 ring-[var(--bg)] [&_svg]:size-3">{KIND_ICON[x.kind]}</span>
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm"><span className="font-medium">{t(`people.kind.${x.kind}`)}</span> <span className="text-fg-subtle">· {formatDue(locale, x.on, today)}</span></p>
                      {x.note && <p className="text-xs text-fg-muted">{x.note}</p>}
                    </div>
                    <Button size="icon-sm" variant="ghost" className="opacity-60 group-hover:opacity-100" aria-label={t("common.delete")} onClick={() => deleteTouch(contact.id, x.id)}><Trash /></Button>
                  </div>
                </motion.li>
              ))}
            </AnimatePresence>
          </ol>
        )}
        {contact.touches.length > RECENT_TOUCHES && (
          <Button size="sm" variant="ghost" className="mt-2" onClick={() => setShowAll((v) => !v)}>
            {showAll ? t("people.showFewer") : t("people.showAll", { count: String(contact.touches.length) })}
          </Button>
        )}
      </motion.div>
    </Card>
  );
}

export function PeopleView() {
  const t = useT();
  const today = useToday();
  const people = useStore((s) => s.people);
  const wanted = useSearchParams().get("id") ?? undefined;
  const [selectedId, setSelectedId] = useState<ID | undefined>(wanted);
  // Spotlight links to `/people?id=…`; a new id picks that contact even when the page is already open.
  const [seen, setSeen] = useState(wanted);
  if (wanted !== seen) {
    setSeen(wanted);
    if (wanted) setSelectedId(wanted);
  }
  const selected = people.find((c) => c.id === selectedId) ?? [...people].sort((a, b) => a.name.localeCompare(b.name))[0];
  if (selected && selected.id !== selectedId) setSelectedId(selected.id);
  const select = (id: ID) => {
    setSelectedId(id);
    if (window.matchMedia("(max-width: 1023px)").matches) requestAnimationFrame(() => scrollTo("people-detail"));
  };
  return (
    <Page title={t("nav.people")} subtitle={t("people.subtitle")}>
      <Overview today={today} />
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <ReachOut today={today} onSelect={select} />
        <Birthdays today={today} onSelect={select} />
      </div>
      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <Contacts today={today} selected={selected?.id} onSelect={select} />
        <div id="people-detail">{selected && <Detail key={selected.id} contact={selected} today={today} onDeleted={() => setSelectedId(undefined)} />}</div>
      </div>
    </Page>
  );
}
