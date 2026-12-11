"use client";

import { Input } from "@heroui/react/input";
import { ClientLink } from "@/features/clients/ClientLink";
import { Modal } from "@heroui/react/modal";
import { Checkbox } from "@heroui/react/checkbox";
import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import Link from "next/link";
import { CalendarCheck, CalendarDots, LinkSimple, Notebook, PencilSimple, Plus, Trash, WarningCircle } from "@/components/icons";
import { Page } from "@/components/shell/Page";
import { Badge, Button, Card, EmptyState, Field, Stat, Stagger } from "@/components/ui/primitives";
import { CalendarPicker } from "@/components/ui/calendar-picker";
import { TimeInput } from "@/components/ui/date-fields";
import { AppleSelect } from "@/features/jobs/ui";
import { useLocale, useT } from "@/lib/i18n";
import { useToday } from "@/lib/hooks";
import { dayKey } from "@/lib/dates";
import { formatUtcOffset, localDateTimeCandidates } from "@/lib/local-date-time";
import { useStore } from "@/lib/store";
import { BookingControls, BookingWorkspace } from "./BookingWorkspace";
import { bookingSlug, isUnconfirmed, pastMeetings, upcomingMeetings, MEETING_KINDS, MEETING_STATUSES, type BookingRule, type BookingWindow, type Meeting, type MeetingKind } from "@/lib/meetings";

const DOWS = [0, 1, 2, 3, 4, 5, 6] as const;

const fmtTime = (iso: string) => { const d = new Date(iso); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
const fmtDay = (iso: string, locale: string) => new Date(iso).toLocaleDateString(locale === "cs" ? "cs-CZ" : "en-GB", { weekday: "short", day: "numeric", month: "long" });
const toDateKey = (iso: string) => dayKey(new Date(iso));

function MeetingDialog({ meeting, onClose }: { meeting?: Meeting; onClose: () => void }) {
  const t = useT();
  const people = useStore((s) => s.people);
  const jobs = useStore((s) => s.jobs);
  const saveMeeting = useStore((s) => s.saveMeeting);
  const deleteMeeting = useStore((s) => s.deleteMeeting);
  const restoreMeeting = useStore((s) => s.restoreMeeting);
  const [title, setTitle] = useState(meeting?.title ?? "");
  const [kind, setKind] = useState<MeetingKind>(meeting?.kind ?? "call");
  const [status, setStatus] = useState(meeting?.status ?? "confirmed");
  const [date, setDate] = useState(meeting ? toDateKey(meeting.startsAt) : "");
  const [time, setTime] = useState(meeting ? fmtTime(meeting.startsAt) : "");
  const [selectedInstant, setSelectedInstant] = useState<string | undefined>(meeting?.startsAt);
  const [minutes, setMinutes] = useState(String(meeting?.minutes ?? 30));
  const [clientId, setClientId] = useState(meeting?.clientId ?? "");
  const [jobId, setJobId] = useState(meeting?.jobId ?? "");
  const [agenda, setAgenda] = useState(meeting?.agenda ?? "");
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const timeOptions = useMemo(() => date && time ? localDateTimeCandidates(date, time, timeZone) : [], [date, time, timeZone]);
  const preservedOption = selectedInstant ? timeOptions.find((option) => new Date(option.instant).getTime() === new Date(selectedInstant).getTime()) : undefined;
  const startsAt = timeOptions.length === 1 ? timeOptions[0].instant : preservedOption?.instant;
  const invalidLocalTime = Boolean(date && time && timeOptions.length === 0);

  const save = () => {
    if (!title.trim() || !date || !time || !startsAt) return;
    const saved = saveMeeting({ id: meeting?.id, title: title.trim(), kind, status, startsAt, minutes: Math.max(1, Number(minutes) || 30), clientId: clientId || undefined, jobId: jobId || undefined, agenda: agenda.trim() || undefined, source: meeting?.source ?? "manual", noteId: meeting?.noteId });
    if (!saved) return;
    toast.success(t("meet.saved"));
    onClose();
  };
  const submit = (e: FormEvent) => { e.preventDefault(); save(); };

  const clients = [{ id: "", label: t("meet.client.ph") }, ...people.map((p) => ({ id: p.id, label: p.name }))];
  const jobOptions = [{ id: "", label: t("meet.job.ph") }, ...jobs.map((j) => ({ id: j.id, label: j.title }))];
  return (
    <Modal.Dialog>
      <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col gap-4">
        <Modal.CloseTrigger aria-label={t("common.close")} onPress={onClose} />
        <Modal.Header><Modal.Icon><CalendarDots /></Modal.Icon><Modal.Heading>{meeting ? t("meet.edit") : t("meet.add")}</Modal.Heading></Modal.Header>
        <Modal.Body className="space-y-4">
          <Field label={t("meet.titleLabel")}><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("meet.title.ph")} required /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("meet.kind")}><AppleSelect label={t("meet.kind")} hideLabel placeholder={t("meet.kind")} value={kind} onChange={(v) => setKind(v as MeetingKind)} options={MEETING_KINDS.map((k) => ({ id: k, label: t(`meet.kind.${k}`) }))} /></Field>
            {meeting && <Field label={t("meet.status")}><AppleSelect label={t("meet.status")} hideLabel placeholder={t("meet.status")} value={status} onChange={(v) => setStatus(v as Meeting["status"])} options={MEETING_STATUSES.map((s) => ({ id: s, label: t(`meet.status.${s}`) }))} /></Field>}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t("meet.date")}><CalendarPicker value={date} onChange={(value) => { setDate(value); setSelectedInstant(undefined); }} required aria-label={t("meet.date")} /></Field>
            <Field label={t("meet.time")}>
              <TimeInput value={time} onChange={(value) => { setTime(value); setSelectedInstant(undefined); }} required aria-label={t("meet.time")} />
              {invalidLocalTime && <span role="alert" className="text-xs text-danger">{t("meet.invalidLocalTime")}</span>}
            </Field>
          </div>
          {timeOptions.length > 1 && <fieldset className="grid gap-2">
            <legend className="mb-1 text-sm font-medium">{t("meet.ambiguousLocalTime")}</legend>
            {timeOptions.map((option, index) => {
              const label = `${t(index === 0 ? "meet.occurrence.first" : "meet.occurrence.second")} · ${formatUtcOffset(option.offsetSeconds)}`;
              return <label key={option.instant} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-hairline bg-bg-elevated px-3 py-2 text-sm has-[:checked]:border-accent">
                <input type="radio" name="meeting-time-occurrence" value={option.instant} checked={startsAt === option.instant} onChange={() => setSelectedInstant(option.instant)} className="size-4 shrink-0 accent-accent" />
                <span>{label}</span>
              </label>;
            })}
          </fieldset>}
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("meet.minutes")}><Input inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value.replace(/[^0-9]/g, "").slice(0, 4))} /></Field>
            <Field label={t("meet.client")}><AppleSelect label={t("meet.client")} hideLabel placeholder={t("meet.client.ph")} value={clientId} onChange={setClientId} options={clients} /></Field>
          </div>
          <Field label={t("meet.job")}><AppleSelect label={t("meet.job")} hideLabel placeholder={t("meet.job.ph")} value={jobId} onChange={setJobId} options={jobOptions} /></Field>
          <Field label={t("meet.agenda")}><Input value={agenda} onChange={(e) => setAgenda(e.target.value)} placeholder={t("meet.agenda.ph")} /></Field>
        </Modal.Body>
        <Modal.Footer className="shrink-0 flex-wrap">
          {meeting && <Button type="button" variant="glass" onPress={() => { deleteMeeting(meeting.id); toast.success(t("meet.deleted"), { action: { label: t("meet.restore"), onClick: () => restoreMeeting(meeting) } }); onClose(); }} aria-label={t("meet.deleted")}><Trash /></Button>}
          <Button type="button" variant="glass" onPress={onClose}>{t("common.cancel")}</Button>
          <Button type="button" onPress={save} isDisabled={!title.trim() || !date || !time || !startsAt}>{t("meet.save")}</Button>
        </Modal.Footer>
      </form>
    </Modal.Dialog>
  );
}

function RuleDialog({ rule, onClose }: { rule?: BookingRule; onClose: () => void }) {
  const t = useT();
  const saveBookingRule = useStore((s) => s.saveBookingRule);
  const deleteBookingRule = useStore((s) => s.deleteBookingRule);
  const restoreBookingRule = useStore((s) => s.restoreBookingRule);
  const rules = useStore((s) => s.bookingRules);
  const [kind, setKind] = useState<MeetingKind>(rule?.kind ?? "consultation");
  const [slug, setSlug] = useState(rule?.slug ?? "");
  const [minutes, setMinutes] = useState(String(rule?.minutes ?? 60));
  const [buffer, setBuffer] = useState(String(rule?.bufferMinutes ?? 15));
  const [horizon, setHorizon] = useState(String(rule?.horizonDays ?? 30));
  const [windows, setWindows] = useState<BookingWindow[]>(rule?.weekdays ?? [{ dow: 1, from: "09:00", to: "17:00" }]);
  const [blackouts, setBlackouts] = useState<string[]>(rule?.blackoutDays ?? []);
  const [blackout, setBlackout] = useState("");
  const [active, setActive] = useState(rule?.active ?? true);

  const save = () => {
    const finalSlug = slug || bookingSlug(t("booking.rule.name.ph") || "meet");
    const taken = rules.some((r) => r.slug === finalSlug && r.id !== rule?.id);
    if (taken) return;
    const saved = saveBookingRule({ id: rule?.id, slug: finalSlug, kind, minutes: Math.max(5, Number(minutes) || 30), weekdays: windows.filter((w) => w.from < w.to), bufferMinutes: Math.max(0, Number(buffer) || 0), horizonDays: Math.max(1, Number(horizon) || 14), blackoutDays: blackouts, active });
    if (!saved) return;
    toast.success(t("booking.rule.saved"));
    onClose();
  };
  const submit = (e: FormEvent) => { e.preventDefault(); save(); };

  const setWindow = (i: number, patch: Partial<BookingWindow>) => setWindows((ws) => ws.map((w, j) => (j === i ? { ...w, ...patch } : w)));
  return (
    <Modal.Dialog>
      <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col gap-4">
        <Modal.CloseTrigger aria-label={t("common.close")} onPress={onClose} />
        <Modal.Header><Modal.Icon><LinkSimple /></Modal.Icon><Modal.Heading>{rule ? t("booking.rule.edit") : t("booking.rule.add")}</Modal.Heading></Modal.Header>
        <Modal.Body className="space-y-4">
          <Field label={t("booking.rule.kind")}><AppleSelect label={t("booking.rule.kind")} hideLabel placeholder={t("booking.rule.kind")} value={kind} onChange={(v) => setKind(v as MeetingKind)} options={MEETING_KINDS.map((k) => ({ id: k, label: t(`meet.kind.${k}`) }))} /></Field>
          <Field label={t("booking.rule.slug")}><div className="space-y-1"><Input value={slug} onChange={(e) => setSlug(bookingSlug(e.target.value))} placeholder={t("booking.rule.name.ph")} /><p className="text-xs text-fg-subtle">{t("booking.rule.slug.hint")}</p></div></Field>
          <div className="grid grid-cols-3 gap-3">
            <Field label={t("booking.rule.minutes")}><Input inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value.replace(/[^0-9]/g, "").slice(0, 3))} /></Field>
            <Field label={t("booking.rule.buffer")}><Input inputMode="numeric" value={buffer} onChange={(e) => setBuffer(e.target.value.replace(/[^0-9]/g, "").slice(0, 3))} /></Field>
            <Field label={t("booking.rule.horizon")}><Input inputMode="numeric" value={horizon} onChange={(e) => setHorizon(e.target.value.replace(/[^0-9]/g, "").slice(0, 3))} /></Field>
          </div>
          <Field label={t("booking.rule.windows")}>
            <div className="space-y-2">
              {windows.map((w, i) => (
                <div key={i} className="flex items-center gap-2">
                  <AppleSelect label={t("booking.dow.0")} hideLabel placeholder={t("booking.dow.0")} value={String(w.dow)} onChange={(v) => setWindow(i, { dow: Number(v) as BookingWindow["dow"] })} options={DOWS.map((d) => ({ id: String(d), label: t(`booking.dow.${d}`) }))} />
                  <TimeInput value={w.from} onChange={(v) => setWindow(i, { from: v })} aria-label={t("booking.from")} />
                  <span className="text-fg-subtle">–</span>
                  <TimeInput value={w.to} onChange={(v) => setWindow(i, { to: v })} aria-label={t("booking.to")} />
                  <Button type="button" variant="glass" onPress={() => setWindows((ws) => ws.filter((_, j) => j !== i))} aria-label={t("meet.deleted")}><Trash /></Button>
                </div>
              ))}
              <Button type="button" variant="glass" onPress={() => setWindows((ws) => [...ws, { dow: 1, from: "09:00", to: "17:00" }])}><Plus />{t("booking.rule.window.add")}</Button>
            </div>
          </Field>
          <Field label={t("booking.rule.blackout")}>
            <div className="space-y-2">
              <div className="flex flex-wrap gap-2">
                {blackouts.map((d) => <Badge key={d}>{d}<button type="button" aria-label={d} onClick={() => setBlackouts((b) => b.filter((x) => x !== d))} className="ml-1">×</button></Badge>)}
              </div>
              <div className="flex items-center gap-2">
                <CalendarPicker value={blackout} onChange={setBlackout} aria-label={t("booking.rule.blackout")} />
                <Button type="button" variant="glass" isDisabled={!blackout} onPress={() => { setBlackouts((b) => [...new Set([...b, blackout])].sort()); setBlackout(""); }}>{t("booking.rule.blackout.add")}</Button>
              </div>
            </div>
          </Field>
          <Checkbox isSelected={active} onChange={setActive}>{t("booking.rule.active")}</Checkbox>
        </Modal.Body>
        <Modal.Footer className="shrink-0 flex-wrap">
          {rule && <Button type="button" variant="glass" onPress={() => { deleteBookingRule(rule.id); toast.success(t("booking.rule.deleted"), { action: { label: t("meet.restore"), onClick: () => restoreBookingRule(rule) } }); onClose(); }} aria-label={t("booking.rule.deleted")}><Trash /></Button>}
          <Button type="button" variant="glass" onPress={onClose}>{t("common.cancel")}</Button>
          <Button type="button" onPress={save} isDisabled={windows.length === 0}>{t("meet.save")}</Button>
        </Modal.Footer>
      </form>
    </Modal.Dialog>
  );
}

function MeetingRow({ meeting, past, onEdit }: { meeting: Meeting; past: boolean; onEdit: () => void }) {
  const t = useT();
  const locale = useLocale();
  const people = useStore((s) => s.people);
  const jobs = useStore((s) => s.jobs);
  const addNote = useStore((s) => s.addNote);
  const saveMeeting = useStore((s) => s.saveMeeting);
  const client = people.find((p) => p.id === meeting.clientId);
  const job = jobs.find((j) => j.id === meeting.jobId);
  const future = !past;
  const addMinutes = () => {
    const note = addNote({ title: `${meeting.title} — ${fmtDay(meeting.startsAt, locale)}` });
    saveMeeting({ ...meeting, id: meeting.id, noteId: note.id });
  };
  return (
    <Card interactive className="flex items-center gap-4 p-4">
      <div className="flex min-w-[56px] flex-col items-center rounded-xl border border-hairline bg-bg-elevated px-2 py-2 text-center">
        <span className="text-[11px] font-medium text-fg-subtle">{new Date(meeting.startsAt).toLocaleDateString(locale === "cs" ? "cs-CZ" : "en-GB", { weekday: "short" })}</span>
        <span className="text-lg font-semibold leading-6">{new Date(meeting.startsAt).getDate()}</span>
        <span className="text-[11px] text-fg-subtle">{fmtTime(meeting.startsAt)}</span>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="truncate font-medium">{meeting.title}</span>
          <Badge style={{ color: `var(--${meeting.kind === "call" ? "blue" : meeting.kind === "consultation" ? "violet" : meeting.kind === "onsite" ? "green" : "muted"})` }}>{t(`meet.kind.${meeting.kind}`)}</Badge>
          <Badge style={{ color: `var(--${meeting.status === "booked" ? "amber" : meeting.status === "confirmed" ? "blue" : meeting.status === "done" ? "green" : "muted"})` }}>{t(`meet.status.${meeting.status}`)}</Badge>
          {meeting.source === "booking" && <Badge>{t("meet.source.booking")}</Badge>}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-fg-muted">
          <span>{fmtDay(meeting.startsAt, locale)} · {meeting.minutes} min</span>
          {client && <ClientLink name={client.name} />}
          {job && <Link href={`/jobs?job=${encodeURIComponent(job.id)}`} className="truncate text-accent hover:underline">{job.title}</Link>}
          {meeting.noteId && <Link href={`/notes#note=${encodeURIComponent(meeting.noteId)}`} className="inline-flex items-center gap-1 text-accent hover:underline"><Notebook className="size-3.5" />{t("meet.minutes.link")}</Link>}
        </div>
        {meeting.agenda && <p className="mt-1 truncate text-sm text-fg-subtle">{meeting.agenda}</p>}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-2 sm:flex-row sm:items-center">
        {future && meeting.status === "booked" && <Button type="button" variant="glass" onPress={() => saveMeeting({ ...meeting, id: meeting.id, status: "confirmed" })}>{t("meet.confirm")}</Button>}
        {!future && !meeting.noteId && <Button type="button" variant="glass" onPress={addMinutes}><Notebook />{t("meet.minutes.add")}</Button>}
        <Button type="button" variant="glass" onPress={onEdit} aria-label={t("meet.edit")}><PencilSimple /></Button>
      </div>
    </Card>
  );
}

function RuleRow({ rule, onEdit, actions }: { rule: BookingRule; onEdit: () => void; actions: ReactNode }) {
  const t = useT();
  const locale = useLocale();
  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">/meet/{rule.slug}</span>
            <Badge>{t(`meet.kind.${rule.kind}`)}</Badge>
            <Badge>{rule.minutes} min</Badge>
            {!rule.active && <Badge>{t("booking.rule.active")}: ✗</Badge>}
          </div>
          <p className="mt-1 text-sm text-fg-muted">
            {rule.weekdays.map((w) => `${t(`booking.dow.${w.dow}`).slice(0, locale === "cs" ? 2 : 3)} ${w.from}–${w.to}`).join(" · ")}
            {rule.bufferMinutes ? ` · ±${rule.bufferMinutes} min` : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="glass" onPress={onEdit} aria-label={t("booking.rule.edit")}><PencilSimple /></Button>
        </div>
      </div>
      {actions}
    </Card>
  );
}

export function MeetingsView() {
  const t = useT();
  const today = useToday();
  const meetings = useStore((s) => s.meetings);
  const rules = useStore((s) => s.bookingRules);
  const [tab, setTab] = useState<"upcoming" | "past" | "availability">("upcoming");
  const [dialog, setDialog] = useState<null | { meeting?: Meeting }>(null);
  const [ruleDialog, setRuleDialog] = useState<null | { rule?: BookingRule }>(null);
  const upcoming = upcomingMeetings(meetings);
  const past = pastMeetings(meetings);
  const todayCount = meetings.filter((m) => toDateKey(m.startsAt) === today && m.status !== "cancelled").length;
  const unconfirmed = meetings.filter(isUnconfirmed).length;
  const tabs = [
    { id: "upcoming" as const, label: t("meet.upcoming"), count: upcoming.length },
    { id: "past" as const, label: t("meet.past"), count: past.length },
    { id: "availability" as const, label: t("meet.availability"), count: rules.length },
  ];
  return (
    <Page title={t("meet.title")} subtitle={t("meet.sub")} hideActionsOnMobile hideCaptureOnMobile
      mobileActions={<Button variant="primary" size="icon" aria-label={tab === "availability" ? t("booking.rule.add") : t("meet.add")} title={tab === "availability" ? t("booking.rule.add") : t("meet.add")} onPress={() => (tab === "availability" ? setRuleDialog({}) : setDialog({}))} className="size-11 rounded-xl"><Plus weight="bold" /></Button>}
      actions={<div className="flex flex-wrap gap-2">
      {tab === "availability"
        ? <Button onPress={() => setRuleDialog({})}><Plus />{t("booking.rule.add")}</Button>
        : <Button onPress={() => setDialog({})}><Plus />{t("meet.add")}</Button>}
    </div>}>
      <div className="compact-overview mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Card className="p-3 sm:p-4"><Stat icon={<CalendarCheck weight="duotone" />} label={t("meet.overview.today")} value={todayCount} sub={meetings.filter((m) => toDateKey(m.startsAt) === today && m.status !== "cancelled").map((m) => m.title).join(", ") || "—"} wrapSub wrapLabel /></Card>
        <Card className="p-3 sm:p-4"><Stat icon={<WarningCircle weight="duotone" />} label={t("meet.overview.unconfirmed")} value={unconfirmed} sub={t("meet.overview.unconfirmedSub")} wrapSub wrapLabel /></Card>
        <Card className="p-3 max-sm:col-span-2 sm:p-4"><Stat icon={<CalendarDots weight="duotone" />} label={t("meet.upcoming")} value={upcoming.length} sub={upcoming[0] ? `${upcoming[0].title} · ${fmtTime(upcoming[0].startsAt)}` : "—"} wrapSub wrapLabel /></Card>
      </div>
      <div className="mb-5 flex gap-1 rounded-xl border border-hairline bg-bg-elevated p-1">
        {tabs.map((x) => <button key={x.id} type="button" onClick={() => setTab(x.id)} className={`flex-1 rounded-lg px-3 py-2 text-sm font-medium transition ${tab === x.id ? "bg-bg text-fg shadow-sm" : "text-fg-muted hover:text-fg"}`}>{x.label} <span className="text-fg-subtle">({x.count})</span></button>)}
      </div>
      {tab === "availability" && (
        <Stagger className="grid gap-3">
          <p className="text-sm text-fg-muted">{t("booking.hint")}</p>
          {rules.length === 0 && <EmptyState icon={<LinkSimple />} title={t("booking.rule.empty")} hint={t("booking.rule.emptyHint")} />}
          <BookingWorkspace rules={rules}>
            {(options) => rules.map((r) => <RuleRow key={r.id} rule={r} onEdit={() => setRuleDialog({ rule: r })}
              actions={options && <BookingControls rule={r} {...options} />} />)}
          </BookingWorkspace>
        </Stagger>
      )}
      {tab !== "availability" && (
        <Stagger className="grid gap-3">
          {(tab === "upcoming" ? upcoming : past).length === 0 && <EmptyState icon={<CalendarDots />} title={t("meet.empty")} hint={t("meet.emptyHint")} action={<Button onPress={() => setDialog({})}><Plus />{t("meet.add")}</Button>} />}
          {(tab === "upcoming" ? upcoming : past).map((m) => <MeetingRow key={m.id} meeting={m} past={tab === "past"} onEdit={() => setDialog({ meeting: m })} />)}
        </Stagger>
      )}
      <Modal isOpen={!!dialog} onOpenChange={(open) => { if (!open) setDialog(null); }}>{dialog && <MeetingDialog meeting={dialog.meeting} onClose={() => setDialog(null)} />}</Modal>
      <Modal isOpen={!!ruleDialog} onOpenChange={(open) => { if (!open) setRuleDialog(null); }}>{ruleDialog && <RuleDialog rule={ruleDialog.rule} onClose={() => setRuleDialog(null)} />}</Modal>
    </Page>
  );
}
