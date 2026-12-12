"use client";

import { Checkbox } from "@heroui/react/checkbox";
import { ClientLink } from "@/features/clients/ClientLink";
import { Label } from "@heroui/react/label";
import { Input } from "@heroui/react/input";
import { Modal } from "@heroui/react/modal";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { ArrowRight, Hourglass, Lock, Play, Plus, Printer, ReceiptText, Stop, Timer, WarningCircle, X } from "@/components/icons";
import { Page } from "@/components/shell/Page";
import { Badge, Button, Card, CardHeader, EmptyState, Field, Segmented, Stat } from "@/components/ui/primitives";
import { TimeInput } from "@/components/ui/date-fields";
import { CalendarPicker } from "@/components/ui/calendar-picker";
import { APPLE_THEME, AppleSelect, ClientPicker, minor, useJobFormat } from "@/features/jobs/ui";
import { GithubSuggestions } from "./GithubSuggestions";
import { addDays, dayKey, fromDayKey } from "@/lib/dates";
import { formatDayMonth, formatMonth } from "@/lib/format";
import { MAX_INVOICE_ITEMS } from "@/lib/invoices";
import { lockOn } from "@/lib/paperwork";
import { dayGaps, eligibleEntries, entryAmount, invoiceLines, invoiceTotal, jobRateMinorPerHour, MAX_TIMESHEETS, staleUnbilled, timesheetTotals, unbilled, unbilledMonths, type TimeEntry, type TimesheetPeriod } from "@/lib/time";
import { plural, useLocale, useT } from "@/lib/i18n";
import { useToday } from "@/lib/hooks";
import { useStore } from "@/lib/store";
import { useFocus } from "@/features/focus/state";
import type { DayKey, ID } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useInvoiceFromTimesheet } from "./useInvoiceFromTimesheet";

type Tab = "week" | "timer" | "timesheets" | "invoice";

const hhmm = (iso: string) => { const d = new Date(iso); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
const elapsed = (iso: string, now: number) => Math.max(0, now - Date.parse(iso));
const clock = (ms: number) => { const s = Math.floor(ms / 1000); return `${String(Math.floor(s / 3600)).padStart(2, "0")}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`; };
const localIso = (date: DayKey, hm: string) => new Date(`${date}T${hm}:00`).toISOString();

/** Editor for a manual or existing unlocked entry. */
function EntryDialog({ entry, prefill, onClose }: { entry?: TimeEntry; prefill?: Partial<TimeEntry>; onClose: () => void }) {
  const t = useT();
  const jobs = useStore((s) => s.jobs);
  const today = useToday();
  const budgetCurrency = useStore((s) => s.budget.currency);
  const [jobId, setJobId] = useState(entry?.jobId ?? prefill?.jobId ?? "");
  const [date, setDate] = useState(entry?.date ?? prefill?.date ?? today);
  const [start, setStart] = useState(entry?.startedAt ? hhmm(entry.startedAt) : (prefill?.startedAt ? hhmm(prefill.startedAt) : ""));
  const [minutes, setMinutes] = useState(String(entry?.minutes ?? prefill?.minutes ?? ""));
  const [billable, setBillable] = useState(entry?.billable ?? prefill?.billable ?? true);
  const [rate, setRate] = useState(entry?.rateMinorPerHour !== undefined ? String(entry.rateMinorPerHour / 100) : "");
  const [note, setNote] = useState(entry?.note ?? prefill?.note ?? "");
  const job = jobs.find((j) => j.id === jobId);
  const currency = job?.currency ?? entry?.currency ?? budgetCurrency;
  const pickJob = (id: string) => {
    const picked = jobs.find((j) => j.title === id);
    setJobId(picked?.id ?? "");
    const r = picked && jobRateMinorPerHour(picked);
    if (r !== undefined) setRate(String(r / 100));
  };
  const valid = date && Number(minutes) > 0 && Number.isInteger(Number(minutes));
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!valid) return;
    const state = useStore.getState();
    const patch = {
      jobId: jobId || undefined,
      date,
      minutes: Number(minutes),
      billable,
      rateMinorPerHour: minor(rate),
      currency: jobId || rate.trim() ? currency : undefined,
      note: note.trim() || undefined,
    };
    if (entry) {
      state.updateTimeEntry(entry.id, patch);
    } else {
      state.addTimeEntry({ ...patch, clientId: job?.client, startedAt: start ? localIso(date, start) : undefined, lockedBy: undefined, taskId: prefill?.taskId });
    }
    onClose();
  };
  const selectJobs = jobs.filter((j) => j.status === "active" || j.id === jobId);
  const jobOptions = [NO_JOB_OPTION(t("time.timer.none")), ...selectJobs.map((j) => j.title)];
  return <Modal.Dialog><form onSubmit={submit} className="flex min-h-0 flex-1 flex-col gap-4" data-testid="time-entry-dialog">
    <Modal.CloseTrigger aria-label={t("common.close")} />
    <Modal.Header><Modal.Icon><Timer /></Modal.Icon><Modal.Heading>{entry ? t("time.entry.edit") : t("time.entry.new")}</Modal.Heading></Modal.Header>
    <Modal.Body className="space-y-4">
      <Field label={t("time.timer.job")}><AppleSelect label={t("time.timer.job")} hideLabel value={job?.title ?? NO_JOB_KEY} onChange={pickJob} options={jobOptions} /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("time.entry.date")}><CalendarPicker value={date} onChange={setDate} required /></Field>
        <Field label={t("time.entry.minutes")}><Input inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} required /></Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("time.entry.start")}><TimeInput value={start} onChange={setStart} /></Field>
        <Field label={t("time.entry.rate", { currency })}><Input inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} placeholder="—" /></Field>
      </div>
      <Checkbox isSelected={billable} onChange={setBillable}><Checkbox.Content><Checkbox.Control><Checkbox.Indicator /></Checkbox.Control><Label>{t("time.entry.billable")}</Label></Checkbox.Content></Checkbox>
      <Field label={t("time.entry.note")}><Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} /></Field>
    </Modal.Body>
    <Modal.Footer className="shrink-0 flex-wrap"><Button type="button" variant="glass" onPress={onClose}>{t("common.cancel")}</Button><Button type="submit" isDisabled={!valid}>{t("time.entry.save")}</Button></Modal.Footer>
  </form></Modal.Dialog>;
}

function TimeOverview() {
  const t = useT();
  const locale = useLocale();
  const today = useToday();
  const entries = useStore((s) => s.timeEntries);
  const { hours } = useJobFormat();
  const todayEntries = useMemo(() => entries.filter((entry) => entry.date === today), [entries, today]);
  const totalMinutes = todayEntries.reduce((sum, entry) => sum + entry.minutes, 0);
  const billableMinutes = todayEntries.filter((entry) => entry.billable).reduce((sum, entry) => sum + entry.minutes, 0);
  const openUnbilled = useMemo(() => unbilled(entries), [entries]);
  const unbilledMinutes = openUnbilled.reduce((sum, entry) => sum + entry.minutes, 0);
  const staleMinutes = staleUnbilled(entries, today).reduce((sum, entry) => sum + entry.minutes, 0);
  const entryCount = plural(locale, openUnbilled.length, [t("time.overview.entries.one", { n: openUnbilled.length }), t("time.overview.entries.few", { n: openUnbilled.length }), t("time.overview.entries.many", { n: openUnbilled.length })]);
  const metrics = [
    { icon: <Timer weight="duotone" />, label: t("time.overview.today"), value: hours(totalMinutes), sub: t("time.overview.todaySub") },
    { icon: <ReceiptText weight="duotone" />, label: t("time.overview.billable"), value: hours(billableMinutes), sub: t("time.overview.billableSub") },
    { icon: <Hourglass weight="duotone" />, label: t("time.overview.unbilled"), value: hours(unbilledMinutes), sub: staleMinutes > 0 ? t("time.invoice.stale", { hours: hours(staleMinutes) }) : entryCount },
  ];
  return (
    <div className="compact-overview grid grid-cols-2 gap-3 sm:grid-cols-3" data-testid="time-overview">
      {metrics.map((metric, index) => (
        <Card key={metric.label} className={index === 2 ? "p-3 max-sm:col-span-2 sm:p-4" : "p-3 sm:p-4"}>
          <Stat icon={metric.icon} label={metric.label} value={metric.value} sub={metric.sub} wrapSub wrapLabel />
        </Card>
      ))}
    </div>
  );
}

function TimerCard({ onLog }: { onLog: (prefill?: Partial<TimeEntry>) => void }) {
  const t = useT();
  const jobs = useStore((s) => s.jobs);
  const running = useStore((s) => s.settings.runningTimer);
  const [jobId, setJobId] = useState("");
  const [note, setNote] = useState("");
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { if (!running) return; const i = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(i); }, [running]);
  const job = running?.jobId ? jobs.find((j) => j.id === running.jobId) : jobs.find((j) => j.id === jobId);
  return (
    <Card>
      <CardHeader icon={<Timer />} title={running ? t("time.timer.running") : t("time.tab.timer")} />
      {running ? (
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-4">
            <span aria-hidden className="relative grid size-14 shrink-0 place-items-center rounded-2xl bg-accent-soft text-accent-text shadow-[inset_0_1px_0_var(--specular)]">
              <span className="absolute inset-0 rounded-2xl bg-accent/20 motion-safe:animate-ping motion-safe:[animation-duration:2.4s]" />
              <Timer weight="duotone" className="relative size-7" />
            </span>
            <div className="min-w-0">
              <p className="tabular text-[32px] leading-none font-semibold tracking-[-0.04em] text-fg sm:text-4xl">{clock(elapsed(running.startedAt, now))}</p>
              <p className="mt-2 truncate text-sm font-medium text-fg">{job?.title ?? running.note?.trim() ?? t("time.timer.none")}</p>
              <p className="mt-0.5 text-xs text-fg-muted">{t("time.timer.startedAt", { time: hhmm(running.startedAt) })}{running.note?.trim() && job ? ` · ${running.note}` : ""}</p>
            </div>
          </div>
          <div className="flex gap-2">
            <Button variant="glass" onPress={() => useStore.getState().discardTimer()}><X />{t("time.timer.discard")}</Button>
            <Button variant="primary" onPress={() => { const e = useStore.getState().stopTimer(); if (e) toast.success(`${t("time.day.total", { hours: `${e.minutes} min` })}`); }}><Stop />{t("time.timer.stop")}</Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-44 flex-1"><AppleSelect label={t("time.timer.job")} hideLabel value={job?.title ?? NO_JOB_KEY} onChange={(id) => setJobId(jobs.find((j) => j.title === id)?.id ?? "")} options={[NO_JOB_OPTION(t("time.timer.none")), ...jobs.filter((j) => j.status === "active").map((j) => j.title)]} /></div>
          <div className="min-w-40 flex-1 basis-full sm:basis-0"><Input className="w-full" aria-label={t("time.timer.note")} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("time.timer.note")} /></div>
          <Button variant="primary" onPress={() => { useStore.getState().startTimer({ jobId: jobId || undefined, clientId: jobs.find((j) => j.id === jobId)?.client, note: note.trim() || undefined }); setNote(""); }}><Play />{t("time.timer.start")}</Button>
          <Button variant="glass" onPress={() => onLog()}><Plus />{t("time.entry.new")}</Button>
        </div>
      )}
      {!running && jobId && <p className="mt-2 text-xs text-fg-muted">{job?.title}{job?.client ? ` · ${job.client}` : ""}</p>}
    </Card>
  );
}

const NO_JOB_KEY = "__none";
const NO_JOB_OPTION = (label: string) => ({ id: NO_JOB_KEY, label });

const FOCUS_DISMISS_KEY = "personal-os:time:focus-dismissed:v1";

function FocusSuggestion({ onLog }: { onLog: (prefill: Partial<TimeEntry>) => void }) {
  const t = useT();
  const locale = useLocale();
  const today = useToday();
  const day = useFocus((s) => s.log[today]);
  const { hours } = useJobFormat();
  const signature = day ? `${today}:${day.sessions}:${day.minutes}` : "";
  const [dismissed, setDismissed] = useState(() => { try { return localStorage.getItem(FOCUS_DISMISS_KEY); } catch { return null; } });
  if (!day || !day.minutes || dismissed === signature) return null;
  return (
    <Card className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3 text-sm"><Hourglass className="size-4 text-fg-muted" /><span>{plural(locale, day.sessions, [t("time.focus.hint.one", { n: day.sessions, hours: hours(day.minutes) }), t("time.focus.hint.few", { n: day.sessions, hours: hours(day.minutes) }), t("time.focus.hint.many", { n: day.sessions, hours: hours(day.minutes) })])}</span></div>
      <div className="flex gap-2">
        <Button variant="glass" onPress={() => { try { localStorage.setItem(FOCUS_DISMISS_KEY, signature); } catch {} setDismissed(signature); }}>{t("time.focus.dismiss")}</Button>
        <Button onPress={() => onLog({ date: today, minutes: day.minutes, billable: true, note: "Focus" })}>{t("time.focus.log")}</Button>
      </div>
    </Card>
  );
}

function DayLog({ onLog, onEdit }: { onLog: () => void; onEdit: (entry: TimeEntry) => void }) {
  const t = useT();
  const locale = useLocale();
  const today = useToday();
  const jobs = useStore((s) => s.jobs);
  const entries = useStore((s) => s.timeEntries);
  const [date, setDate] = useState<DayKey>(today);
  const { hours } = useJobFormat();
  const dayEntries = useMemo(() => entries.filter((e) => e.date === date).sort((a, b) => (a.startedAt ?? `${a.date}T00:00`).localeCompare(b.startedAt ?? `${b.date}T00:00`) || a.createdAt.localeCompare(b.createdAt)), [entries, date]);
  const gaps = useMemo(() => dayGaps(entries, date), [entries, date]);
  const total = dayEntries.reduce((s, e) => s + e.minutes, 0);
  const billable = dayEntries.filter((e) => e.billable).reduce((s, e) => s + e.minutes, 0);
  const remove = (entry: TimeEntry) => {
    useStore.getState().deleteTimeEntry(entry.id);
    toast(t("time.entry.delete"), { action: { label: t("common.undo"), onClick: () => useStore.getState().restoreTimeEntry(entry) } });
  };
  return (
    <Card>
      <CardHeader icon={<Hourglass />} title={formatDayMonth(locale, date)} action={<div className="w-40"><CalendarPicker aria-label={t("time.day.pick")} value={date} onChange={setDate} /></div>} />
      <div className="mb-3 flex flex-wrap gap-x-4 text-xs text-fg-muted">
        <span>{t("time.day.total", { hours: hours(total) })}</span>
        <span>{t("time.day.billable", { hours: hours(billable) })}</span>
      </div>
      {dayEntries.length === 0 && gaps.length === 0 && <EmptyState icon={<Hourglass />} title={t("time.entry.empty")} action={<Button variant="glass" onPress={onLog}><Plus />{t("time.entry.new")}</Button>} />}
      <ul className="divide-y divide-hairline">
        {dayEntries.map((entry) => {
          const job = entry.jobId ? jobs.find((j) => j.id === entry.jobId) : undefined;
          const locked = !!entry.lockedBy;
          return (
            <li key={entry.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2.5 text-sm">
              <span className="w-20 shrink-0 text-xs tabular text-fg-muted">{entry.startedAt ? `${hhmm(entry.startedAt)}–${hhmm(new Date(Date.parse(entry.startedAt) + entry.minutes * 60_000).toISOString())}` : "—"}</span>
              <div className="min-w-0 flex-1 basis-32">
                <p className="truncate font-medium text-fg">{job?.title ?? entry.note ?? t("time.timer.none")}</p>
                <p className="truncate text-xs text-fg-muted">{[job?.client ?? entry.clientId, entry.billable ? `${hours(entry.minutes)}` : `${hours(entry.minutes)} · ${t("time.timer.none")}`, entry.billable && entry.rateMinorPerHour === undefined ? t("time.entry.unpriced") : null, entry.note && job ? entry.note : null].filter(Boolean).join(" · ")}</p>
              </div>
              <div className="ml-auto flex items-center gap-2">
                {entry.billable && <Badge color="var(--accent)">{t("time.entry.billable")}</Badge>}
                {locked && <span title={t("time.entry.locked")}><Lock className="size-4 text-fg-subtle" aria-label={t("time.entry.locked")} /></span>}
                {!locked && <>
                  <Button variant="glass" size="sm" onPress={() => onEdit(entry)}>{t("common.edit")}</Button>
                  <Button variant="glass" size="sm" onPress={() => remove(entry)} aria-label={t("time.entry.delete")}>{t("common.delete")}</Button>
                </>}
              </div>
            </li>
          );
        })}
      </ul>
      {gaps.length > 0 && (
        <div className="mt-3 space-y-1">
          {gaps.map((gap, i) => (
            <p key={i} className={cn("flex items-center gap-2 text-xs", gap.kind === "overlap" ? "text-danger" : "text-fg-muted")}>
              <WarningCircle className="size-3.5" />
              {gap.kind === "gap" ? t("time.entry.gap", { minutes: gap.minutes }) : t("time.entry.overlap", { minutes: gap.minutes })} · {gap.from}–{gap.to}
            </p>
          ))}
        </div>
      )}
    </Card>
  );
}

function TimesheetCard({ period }: { period: TimesheetPeriod }) {
  const t = useT();
  const locale = useLocale();
  const entries = useStore((s) => s.timeEntries);
  const jobs = useStore((s) => s.jobs);
  const { hours, money } = useJobFormat();
  const makeInvoice = useInvoiceFromTimesheet();
  const router = useRouter();
  const periodEntries = useMemo(() => entries.filter((e) => period.entryIds.includes(e.id)), [entries, period]);
  const groups = useMemo(() => timesheetTotals(periodEntries, jobs), [periodEntries, jobs]);
  const minutes = periodEntries.reduce((s, e) => s + e.minutes, 0);
  const amount = periodEntries.reduce<number | undefined>((s, e) => { const a = entryAmount(e); return a === undefined ? s : (s ?? 0) + a; }, undefined);
  const unpriced = periodEntries.filter((e) => e.billable && e.rateMinorPerHour === undefined).length;
  const statusLabel = t(`time.sheets.status.${period.status}`);
  return (
    <Card>
      <CardHeader icon={<Hourglass />} title={<span><ClientLink name={period.clientId} /> · {formatMonth(locale, period.month)}</span>} action={<Badge color={period.status === "invoiced" ? "var(--success)" : period.status === "sent" ? "var(--accent)" : undefined}>{statusLabel}</Badge>} />
      <div className="mb-3 flex flex-wrap gap-x-4 text-sm text-fg-muted">
        <span className="tabular">{hours(minutes)}</span>
        {amount !== undefined && <span className="tabular">{money(amount, periodEntries.find((e) => e.currency)?.currency ?? "CZK")}</span>}
        {unpriced > 0 && <span className="text-danger">{plural(locale, unpriced, [t("time.sheets.unpriced.one", { n: unpriced }), t("time.sheets.unpriced.few", { n: unpriced }), t("time.sheets.unpriced.many", { n: unpriced })])}</span>}
      </div>
      <table className="w-full text-sm">
        <tbody>
          {groups.map((g) => (
            <tr key={g.jobId ?? "none"} className="border-t border-hairline">
              <td className="py-1.5 pr-3 font-medium text-fg">{g.job?.title ?? (g.title || t("time.timer.none"))}</td>
              <td className="py-1.5 pr-3 text-right tabular text-fg-muted">{hours(g.minutes)}</td>
              <td className="py-1.5 text-right tabular">{g.amountMinor !== undefined && g.currency ? money(g.amountMinor, g.currency) : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-3 flex flex-wrap gap-2">
        {period.status === "draft" && <>
          <Button variant="glass" size="sm" onPress={() => useStore.getState().setTimesheetStatus(period.id, "sent")}>{t("time.sheets.markSent")}</Button>
          <Button variant="glass" size="sm" onPress={() => useStore.getState().deleteTimesheet(period.id)}>{t("time.sheets.delete")}</Button>
        </>}
        {period.status !== "invoiced" && <Button size="sm" onPress={() => {
          const created = makeInvoice(period.id);
          if (created) router.push(`/invoices?invoice=${encodeURIComponent(created.id)}#inv-detail`);
        }}>{t("time.sheets.invoice")}</Button>}
        <Button variant="glass" size="sm" onPress={() => window.print()}><Printer />{t("time.sheets.print")}</Button>
      </div>
    </Card>
  );
}

function NewTimesheet({ onCreated }: { onCreated: () => void }) {
  const t = useT();
  const locale = useLocale();
  const entries = useStore((s) => s.timeEntries);
  const jobs = useStore((s) => s.jobs);
  const { hours } = useJobFormat();
  const clients = useMemo(() => [...new Set(unbilled(entries).map((e) => e.clientId).filter((c): c is string => !!c))].sort(), [entries]);
  const [client, setClient] = useState("");
  const months = useMemo(() => client ? unbilledMonths(entries, client) : [], [entries, client]);
  const [month, setMonth] = useState("");
  const eligible = useMemo(() => client && month ? eligibleEntries(entries, client, month) : [], [entries, client, month]);
  const [picked, setPicked] = useState<Set<ID>>(new Set());
  const allClients = useMemo(() => [...new Set([...clients, ...useStore.getState().jobs.map((j) => j.client)])].sort(), [clients]);
  const create = () => {
    const period = useStore.getState().saveTimesheet({ clientId: client, month, entryIds: eligible.filter((e) => picked.has(e.id)).map((e) => e.id) });
    if (period) { toast.success(t("time.sheets.created")); onCreated(); }
  };
  return (
    <Card>
      <CardHeader icon={<Plus />} title={t("time.sheets.new")} />
      <div className="grid gap-3 sm:grid-cols-2">
        <ClientPicker label={t("time.sheets.client")} value={client} onChange={(c) => { setClient(c); setMonth(""); setPicked(new Set()); }} clients={allClients} />
        <AppleSelect label={t("time.sheets.month")} placeholder={t("palette.hint.select")} value={month} onChange={setMonth} options={months} />
      </div>
      {eligible.length > 0 && (
        <div className="mt-3">
          <p className="mb-1 text-xs font-medium text-fg-muted">{t("time.sheets.entries")}</p>
          <ul className="max-h-56 space-y-1 overflow-y-auto">
            {eligible.map((entry) => (
              <li key={entry.id}>
                <Checkbox isSelected={picked.has(entry.id)} onChange={(on) => setPicked((s) => { const n = new Set(s); if (on) n.add(entry.id); else n.delete(entry.id); return n; })}>
                  <Checkbox.Content><Checkbox.Control><Checkbox.Indicator /></Checkbox.Control>
                    <Label>{formatDayMonth(locale, entry.date)} · {hours(entry.minutes)}{entry.jobId ? ` · ${jobs.find((j) => j.id === entry.jobId)?.title ?? ""}` : ""}{entry.note ? ` — ${entry.note}` : ""}</Label>
                  </Checkbox.Content>
                </Checkbox>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="mt-3"><Button variant="primary" isDisabled={!client || !month || picked.size === 0} onPress={create}>{t("time.sheets.create")}</Button></div>
    </Card>
  );
}

function InvoiceTab({ onTimesheet }: { onTimesheet: () => void }) {
  const t = useT();
  const locale = useLocale();
  const today = useToday();
  const entries = useStore((s) => s.timeEntries);
  const jobs = useStore((s) => s.jobs);
  const { hours, money } = useJobFormat();
  const makeInvoice = useInvoiceFromTimesheet();
  const router = useRouter();
  const open = useMemo(() => unbilled(entries), [entries]);
  const staleMinutes = staleUnbilled(entries, dayKey()).reduce((s, e) => s + e.minutes, 0);
  const byClient = useMemo(() => {
    const map = new Map<string, TimeEntry[]>();
    for (const e of open) { const key = e.clientId ?? ""; map.set(key, [...(map.get(key) ?? []), e]); }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [open]);
  const [picked, setPicked] = useState<Map<string, Set<ID>>>(new Map());
  const toggle = (client: string, id: ID, on: boolean) => setPicked((m) => { const n = new Map(m); const s = new Set(n.get(client) ?? open.filter((e) => (e.clientId ?? "") === client).map((e) => e.id)); if (on) s.add(id); else s.delete(id); n.set(client, s); return n; });
  const invoice = (client: string, ids: ID[]) => {
    const list = open.filter((e) => ids.includes(e.id));
    const months = [...new Set(list.map((e) => e.date.slice(0, 7)))].sort();
    const state = useStore.getState();
    if (lockOn(state.paperwork, today)) {
      toast.error(t("acct.lockedDate"));
      return;
    }
    const sheets = months.map((m) => {
      const monthList = list.filter((e) => e.date.startsWith(m));
      const entryIds = monthList.map((e) => e.id);
      const lines = invoiceLines({ entryIds }, monthList, state.jobs);
      return { month: m, entryIds, lines };
    });
    if (state.timesheets.length + sheets.length > MAX_TIMESHEETS
      || sheets.some(({ lines }) => lines.length > MAX_INVOICE_ITEMS || !invoiceTotal(lines).amountMinor)) {
      toast.error(t("time.invoice.blocked"));
      return;
    }
    let last: string | undefined;
    for (const sheet of sheets) {
      const period = state.saveTimesheet({ clientId: client, month: sheet.month, entryIds: sheet.entryIds });
      if (!period) {
        toast.error(t("time.invoice.blocked"));
        return;
      }
      const created = makeInvoice(period.id);
      if (!created) {
        state.deleteTimesheet(period.id);
        return;
      }
      last = created.id;
    }
    if (last) router.push(`/invoices?invoice=${encodeURIComponent(last)}#inv-detail`);
  };
  if (open.length === 0) return <Card><EmptyState icon={<Hourglass />} title={t("time.invoice.empty")} /></Card>;
  return (
    <div className="space-y-4">
      {byClient.map(([client, list]) => {
        const selected = picked.get(client) ?? new Set(list.map((e) => e.id));
        const chosen = list.filter((e) => selected.has(e.id));
        const minutes = chosen.reduce((s, e) => s + e.minutes, 0);
        const amount = chosen.reduce<number | undefined>((s, e) => { const a = entryAmount(e); return a === undefined ? s : (s ?? 0) + a; }, undefined);
        const currency = chosen.find((e) => e.currency)?.currency;
        return (
          <Card key={client || "none"}>
            <CardHeader icon={<Hourglass />} title={client || t("time.timer.none")} action={<span className="text-sm tabular text-fg-muted">{t("time.invoice.hours", { hours: hours(list.reduce((s, e) => s + e.minutes, 0)) })}</span>} />
            {staleMinutes > 0 && <p className="mb-2 flex items-center gap-2 text-xs text-danger"><WarningCircle className="size-3.5" />{t("time.invoice.stale", { hours: hours(staleMinutes) })}</p>}
            <ul className="max-h-60 space-y-1 overflow-y-auto">
              {list.map((entry) => (
                <li key={entry.id}>
                  <Checkbox isSelected={selected.has(entry.id)} onChange={(on) => toggle(client, entry.id, on)}>
                    <Checkbox.Content><Checkbox.Control><Checkbox.Indicator /></Checkbox.Control>
                      <Label>{formatDayMonth(locale, entry.date)} · {hours(entry.minutes)}{entry.jobId ? ` · ${jobs.find((j) => j.id === entry.jobId)?.title ?? ""}` : ""}{entry.note ? ` — ${entry.note}` : ""}</Label>
                    </Checkbox.Content>
                  </Checkbox>
                </li>
              ))}
            </ul>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <span className="text-sm tabular text-fg-muted">{hours(minutes)}{amount !== undefined && currency ? ` · ${money(amount, currency)}` : ""}</span>
              <div className="flex gap-2">
                <Button variant="glass" size="sm" isDisabled={chosen.length === 0} onPress={() => {
                  const months = [...new Set(chosen.map((e) => e.date.slice(0, 7)))].sort();
                  for (const m of months) useStore.getState().saveTimesheet({ clientId: client || "—", month: m, entryIds: chosen.filter((e) => e.date.startsWith(m)).map((e) => e.id) });
                  toast.success(t("time.sheets.created"));
                  onTimesheet();
                }}>{t("time.sheets.create")}</Button>
                <Button size="sm" isDisabled={!client || chosen.length === 0} onPress={() => invoice(client, chosen.map((e) => e.id))}>{t("time.invoice.go")}<ArrowRight /></Button>
              </div>
            </div>
          </Card>
        );
      })}
    </div>
  );
}

export function TimeView() {
  const t = useT();
  const params = useSearchParams();
  const [tab, setTab] = useState<Tab>((params.get("tab") as Tab) || "timer");
  const [editing, setEditing] = useState<TimeEntry | undefined>();
  const [adding, setAdding] = useState(false);
  const [prefill, setPrefill] = useState<Partial<TimeEntry> | undefined>();
  const timesheets = useStore((s) => s.timesheets);
  const openLog = (p?: Partial<TimeEntry>) => { setPrefill(p); setAdding(true); };
  const dialog = (adding || editing) && (
    <Modal isOpen onOpenChange={(open) => { if (!open) { setAdding(false); setEditing(undefined); setPrefill(undefined); } }}>
      <Modal.Backdrop className={APPLE_THEME}><Modal.Container><EntryDialog entry={editing} prefill={prefill} onClose={() => { setAdding(false); setEditing(undefined); setPrefill(undefined); }} /></Modal.Container></Modal.Backdrop>
    </Modal>
  );
  return (
    <Page title={t("nav.time")} subtitle={t("time.subtitle")}
      actions={<Segmented className="segmented-compact" label={t("nav.time")} value={tab} onChange={setTab} options={[{ value: "timer", label: t("time.tab.timer"), icon: <Timer /> }, { value: "week", label: t("time.tab.week") }, { value: "timesheets", label: t("time.tab.timesheets"), icon: <Hourglass /> }, { value: "invoice", label: t("time.tab.invoice"), icon: <ReceiptText /> }]} />}>
      <div className="space-y-6" data-testid="time-view">
        {tab === "timer" && <>
          <TimeOverview />
          <TimerCard onLog={openLog} />
          <FocusSuggestion onLog={openLog} />
          <GithubSuggestions />
          <DayLog onLog={() => openLog()} onEdit={setEditing} />
        </>}
        {tab === "week" && <WeekReport />}
        {tab === "timesheets" && <>
          <NewTimesheet onCreated={() => {}} />
          {[...timesheets].sort((a, b) => b.month.localeCompare(a.month) || b.createdAt.localeCompare(a.createdAt)).map((p) => <TimesheetCard key={p.id} period={p} />)}
          {timesheets.length === 0 && <Card><EmptyState icon={<Hourglass />} title={t("time.sheets.empty")} /></Card>}
        </>}
        {tab === "invoice" && <InvoiceTab onTimesheet={() => setTab("timesheets")} />}
      </div>
      {dialog}
    </Page>
  );
}

function WeekReport() {
  const t = useT();
  const locale = useLocale();
  const { hours } = useJobFormat();
  const entries = useStore((s) => s.timeEntries);
  const today = useToday();
  const [offset, setOffset] = useState(0);
  const monday = addDays(today, offset * 7 - (fromDayKey(today).getDay() + 6) % 7);
  const days = Array.from({ length: 7 }, (_, i) => ({ date: addDays(monday, i), total: 0, billable: 0 }));
  const byDate = new Map(days.map(day => [day.date, day]));
  let total = 0, billable = 0;
  for (const entry of entries) {
    const day = byDate.get(entry.date);
    if (!day) continue;
    day.total += entry.minutes;
    total += entry.minutes;
    if (entry.billable) {
      day.billable += entry.minutes;
      billable += entry.minutes;
    }
  }
  const date = new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", month: "numeric" });
  const peak = Math.max(1, ...days.map(day => day.total));
  return <Card className="space-y-4">
    <div className="flex items-center justify-between gap-2">
      <Button variant="glass" aria-label={t("time.week.previous")} onPress={() => setOffset(offset - 1)}>←</Button>
      <Button variant="glass" isDisabled={!offset} onPress={() => setOffset(0)}>{t("habits.thisWeek")}</Button>
      <Button variant="glass" aria-label={t("picker.nextWeek")} isDisabled={!offset} onPress={() => setOffset(offset + 1)}>→</Button>
    </div>
    <h2 className="text-center font-semibold" aria-live="polite">{formatDayMonth(locale, monday)} – {formatDayMonth(locale, days[6].date)} · {days[6].date.slice(0, 4)}</h2>
    {total === 0 ? <p className="text-center">{t("time.week.empty")}</p> : <>
      <div className="flex flex-wrap justify-between gap-2 font-medium">
        <span>{t("time.week.total")} · {hours(total)}</span>
        <span>{t("time.entry.billable")} · {hours(billable)} ({Math.round(100 * billable / total)}%)</span>
      </div>
      <table className="w-full text-right text-sm tabular-nums">
        <thead><tr><th className="text-left">{t("time.week.day")}</th><th>{t("time.week.total")}</th><th>{t("time.entry.billable")}</th></tr></thead>
        <tbody>{days.map(day => <tr key={day.date} className="border-t border-hairline">
          <th scope="row" className="py-3 text-left font-medium">{date.format(fromDayKey(day.date))}</th>
          <td>{hours(day.total)}<div aria-hidden className="ml-auto h-1 rounded-full bg-accent" style={{ width: day.total / peak * 100 + "%" }} /></td>
          <td>{hours(day.billable)}</td>
        </tr>)}</tbody>
      </table>
    </>}
  </Card>;
}
