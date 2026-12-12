import { extractLinks } from "./domain";
import { addDays, dayKey } from "./dates";
import { jobBudget } from "./jobs";
import { noteHref } from "./note-link";
import { offerTotals } from "./offers";
import { entryAmount, type TimeEntry, type TimesheetPeriod } from "./time";
import type { Contract } from "./contracts";
import type { Meeting } from "./meetings";
import type { AppData, Contact, DayKey, Invoice, Job, Note, Offer } from "./types";

/** Client 360: everything about one client or person gathered from the modules that name them. */

export type ClientData = Pick<AppData, "people" | "jobs" | "offers" | "invoices" | "contracts" | "timeEntries" | "timesheets" | "meetings" | "notes">;

/** Modules know a client by name (jobs, offers, invoices, time) or by contact id (contracts, meetings); names match case-insensitively. */
export const clientKey = (name: string) => name.trim().normalize("NFC").toLocaleLowerCase();
export const clientHref = (name: string) => `/clients?c=${encodeURIComponent(name.trim())}`;

export interface ClientHub {
  key: string;
  name: string;
  contact?: Contact;
  jobs: Job[];
  offers: Offer[];
  invoices: Invoice[];
  contracts: Contract[];
  timeEntries: TimeEntry[];
  timesheets: TimesheetPeriod[];
  meetings: Meeting[];
  notes: Note[];
}

export type MoneyByCurrency = Record<string, number>;

export interface ClientTotals {
  /** Minor units per currency; currencies are never summed together. */
  invoiced: MoneyByCurrency;
  paid: MoneyByCurrency;
  outstanding: MoneyByCurrency;
  overdue: MoneyByCurrency;
  /** Value of open and sent offers. */
  pipeline: MoneyByCurrency;
  /** Agreed price of active jobs, approved changes included. */
  activeWork: MoneyByCurrency;
  minutes: number;
  unbilledMinutes: number;
  unbilled: MoneyByCurrency;
  overdueCount: number;
  activeJobs: number;
  openOffers: number;
  activeContracts: number;
  upcomingMeetings: number;
}

export type ClientEventKind = "invoice" | "payment" | "job" | "offer" | "contract" | "meeting" | "time" | "touch" | "note";

export interface ClientEvent {
  id: string;
  kind: ClientEventKind;
  on: DayKey;
  title: string;
  href: string;
  amount?: { minor: number; currency: string };
  minutes?: number;
}

export interface ClientSummary {
  key: string;
  name: string;
  contact?: Contact;
  records: number;
  outstanding: MoneyByCurrency;
  overdueCount: number;
  last?: DayKey;
}

const minorOf = (amount: number) => Math.round(amount * 100);
const add = (into: MoneyByCurrency, currency: string, minor: number) => { into[currency] = (into[currency] ?? 0) + minor; };
const dayOf = (iso: string) => dayKey(new Date(iso));
const q = (key: string, id: string) => `?${key}=${encodeURIComponent(id)}`;

/** Every client and person any module names, one row per key, most recently active first. */
export function clientDirectory(data: ClientData, today: DayKey): ClientSummary[] {
  const names = new Map<string, string>();
  const note = (name: string | undefined) => { const key = name ? clientKey(name) : ""; if (key && !names.has(key)) names.set(key, name!.trim()); };
  for (const c of data.people) if (c.circle === "work") note(c.name);
  const byId = new Map(data.people.map((c) => [c.id, c]));
  for (const c of data.contracts) note(c.clientId ? byId.get(c.clientId)?.name ?? c.client : c.client);
  for (const m of data.meetings) note(m.clientId ? byId.get(m.clientId)?.name : undefined);
  for (const list of [data.jobs, data.offers, data.invoices]) for (const x of list) note(x.client);
  for (const t of data.timesheets) note(t.clientId);
  for (const e of data.timeEntries) note(e.clientId);
  return [...names.entries()]
    .map(([key, name]) => {
      const hub = clientHub(data, name)!;
      const totals = clientTotals(hub, today);
      const events = clientTimeline(hub);
      const records = hub.jobs.length + hub.offers.length + hub.invoices.length + hub.contracts.length + hub.timeEntries.length + hub.meetings.length + hub.notes.length + (hub.contact?.touches.length ?? 0);
      return { key, name: hub.name, contact: hub.contact, records, outstanding: totals.outstanding, overdueCount: totals.overdueCount, last: events.find((e) => e.on <= today)?.on };
    })
    .sort((a, b) => (b.last ?? "").localeCompare(a.last ?? "") || a.name.localeCompare(b.name));
}

/** All records about one client, matched by name or by the contact of that name; `undefined` when nothing names it. */
export function clientHub(data: ClientData, name: string): ClientHub | undefined {
  const key = clientKey(name);
  if (!key) return undefined;
  const contact = data.people.find((c) => clientKey(c.name) === key);
  const named = (n: string | undefined) => !!n && clientKey(n) === key;
  const linked = (id: string | undefined) => !!contact && id === contact.id;
  const jobs = data.jobs.filter((j) => named(j.client));
  const jobIds = new Set(jobs.map((j) => j.id));
  const meetings = data.meetings.filter((m) => linked(m.clientId) || (!!m.jobId && jobIds.has(m.jobId)));
  const noteIds = new Set(meetings.flatMap((m) => (m.noteId ? [m.noteId] : [])));
  const hub: ClientHub = {
    key,
    name: contact?.name ?? name.trim(),
    contact,
    jobs,
    offers: data.offers.filter((o) => named(o.client)),
    invoices: data.invoices.filter((i) => named(i.client)),
    contracts: data.contracts.filter((c) => linked(c.clientId) || (!c.clientId && named(c.client)) || (!!c.clientId && !contact && named(c.client))),
    timeEntries: data.timeEntries.filter((e) => named(e.clientId) || (!!e.jobId && jobIds.has(e.jobId))),
    timesheets: data.timesheets.filter((t) => named(t.clientId)),
    meetings,
    notes: data.notes.filter((n) => noteIds.has(n.id) || named(n.title) || extractLinks(n.body).some(named)),
  };
  const empty = !contact && !hub.jobs.length && !hub.offers.length && !hub.invoices.length && !hub.contracts.length && !hub.timeEntries.length && !hub.timesheets.length && !hub.meetings.length && !hub.notes.length;
  return empty ? undefined : hub;
}

export function clientTotals(hub: ClientHub, today: DayKey): ClientTotals {
  const t: ClientTotals = { invoiced: {}, paid: {}, outstanding: {}, overdue: {}, pipeline: {}, activeWork: {}, unbilled: {}, minutes: 0, unbilledMinutes: 0, overdueCount: 0, activeJobs: 0, openOffers: 0, activeContracts: 0, upcomingMeetings: 0 };
  for (const i of hub.invoices) {
    const m = minorOf(i.amount);
    add(t.invoiced, i.currency, m);
    if (i.paidOn) add(t.paid, i.currency, m);
    else {
      add(t.outstanding, i.currency, m);
      if (i.due < today) { add(t.overdue, i.currency, m); t.overdueCount += 1; }
    }
  }
  for (const o of hub.offers) if (o.status === "open" || o.status === "sent") { t.openOffers += 1; add(t.pipeline, o.currency, offerTotals(o).priceMinor); }
  for (const j of hub.jobs) if (j.status === "active") { t.activeJobs += 1; add(t.activeWork, j.currency, jobBudget(j).priceMinor); }
  for (const e of hub.timeEntries) {
    t.minutes += e.minutes;
    if (e.billable && !e.lockedBy) {
      t.unbilledMinutes += e.minutes;
      const a = entryAmount(e);
      if (a !== undefined && e.currency) add(t.unbilled, e.currency, a);
    }
  }
  t.activeContracts = hub.contracts.filter((c) => c.status === "signed" || c.status === "active").length;
  t.upcomingMeetings = hub.meetings.filter((m) => m.status !== "cancelled" && m.status !== "done" && dayOf(m.startsAt) >= today).length;
  return t;
}

/** Every dated thing that happened or will happen with the client, newest first. */
export function clientTimeline(hub: ClientHub): ClientEvent[] {
  const events: ClientEvent[] = [];
  for (const i of hub.invoices) {
    const amount = { minor: minorOf(i.amount), currency: i.currency };
    events.push({ id: `inv-${i.id}`, kind: "invoice", on: i.issued, title: i.number, href: "/invoices", amount });
    if (i.paidOn) events.push({ id: `pay-${i.id}`, kind: "payment", on: i.paidOn, title: i.number, href: "/invoices", amount });
  }
  for (const j of hub.jobs) events.push({ id: `job-${j.id}`, kind: "job", on: dayOf(j.createdAt), title: j.title, href: `/jobs${q("job", j.id)}`, amount: { minor: jobBudget(j).priceMinor, currency: j.currency } });
  for (const o of hub.offers) events.push({ id: `off-${o.id}`, kind: "offer", on: o.receivedOn, title: o.title, href: `/offers${q("offer", o.id)}`, amount: { minor: offerTotals(o).priceMinor, currency: o.currency } });
  for (const c of hub.contracts) events.push({ id: `ctr-${c.id}`, kind: "contract", on: c.signedOn ?? c.startsOn ?? dayOf(c.createdAt), title: c.title, href: "/contracts" });
  for (const m of hub.meetings) events.push({ id: `meet-${m.id}`, kind: "meeting", on: dayOf(m.startsAt), title: m.title, href: "/meet", minutes: m.minutes });
  for (const e of hub.timeEntries) events.push({ id: `time-${e.id}`, kind: "time", on: e.date, title: e.note ?? "", href: "/time", minutes: e.minutes });
  for (const x of hub.contact?.touches ?? []) events.push({ id: `touch-${x.id}`, kind: "touch", on: x.on, title: x.note ?? x.kind, href: `/people${q("id", hub.contact!.id)}` });
  for (const n of hub.notes) events.push({ id: `note-${n.id}`, kind: "note", on: dayOf(n.updatedAt), title: n.title, href: noteHref(n.id) });
  return events.sort((a, b) => b.on.localeCompare(a.on) || a.id.localeCompare(b.id));
}

/** Invoiced amount (in `currency`) and tracked hours per month for the last `months` months, oldest first. */
export function clientMonths(hub: ClientHub, today: DayKey, months: number, currency?: string): { month: string; invoiced: number; minutes: number }[] {
  const keys: string[] = [];
  let cursor = `${today.slice(0, 7)}-01`;
  for (let i = 0; i < months; i++) { keys.unshift(cursor.slice(0, 7)); cursor = addDays(cursor, -1).slice(0, 7) + "-01"; }
  const rows = new Map(keys.map((month) => [month, { month, invoiced: 0, minutes: 0 }]));
  for (const i of hub.invoices) if (i.currency === currency) { const r = rows.get(i.issued.slice(0, 7)); if (r) r.invoiced += minorOf(i.amount); }
  for (const e of hub.timeEntries) { const r = rows.get(e.date.slice(0, 7)); if (r) r.minutes += e.minutes; }
  return [...rows.values()];
}

/** The currency the client is billed in most, for the chart. */
export function mainCurrency(hub: ClientHub): string | undefined {
  const counts = new Map<string, number>();
  for (const x of [...hub.invoices, ...hub.jobs, ...hub.offers]) counts.set(x.currency, (counts.get(x.currency) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? hub.timeEntries.find((e) => e.currency)?.currency;
}

/** Wiki links in a note body that name a known client or person. */
export function mentionedClients(data: Pick<ClientData, "people" | "jobs" | "offers" | "invoices">, body: string): string[] {
  const known = new Set([...data.people.map((c) => c.name), ...data.jobs.map((j) => j.client), ...data.offers.map((o) => o.client), ...data.invoices.map((i) => i.client)].map(clientKey));
  return extractLinks(body).filter((l) => known.has(clientKey(l)));
}
