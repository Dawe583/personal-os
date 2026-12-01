import type { DayKey, ID, Job } from "./types";

/** Pure rules of time tracking. The store and the /time views go through these; money stays in integer minor units. */

export interface TimeEntry {
  id: ID;
  jobId?: ID;                    // unlinked personal time is allowed
  clientId?: ID;                 // denormalized from the job at write time
  taskId?: ID;
  date: DayKey;
  startedAt?: string;            // instant; optional — manual entries can be duration-only
  minutes: number;
  billable: boolean;
  rateMinorPerHour?: number;
  currency?: string;             // copied from the job, editable per entry
  note?: string;
  lockedBy?: ID;                 // timesheet period that closed over it
  createdAt: string;
  updatedAt: string;
}

export interface TimesheetPeriod {
  id: ID;
  clientId: ID;                  // the job's client name, as the invoices know it
  month: string;                 // "2026-11"
  entryIds: ID[];
  status: "draft" | "sent" | "invoiced";
  invoiceId?: ID;
  note?: string;
  createdAt: string;
  updatedAt: string;
}

/** The one running timer, kept in `settings` so it never joins backups as a domain. */
export interface RunningTimer {
  startedAt: string;             // ISO instant
  logUntil?: string;             // day the split continues on when the log filled mid-split
  pendingMinutes?: number;       // frozen remainder still unsaved after a partial split
  jobId?: ID;
  clientId?: ID;
  taskId?: ID;
  note?: string;
}

export const MAX_TIME_ENTRIES = 20_000;
export const MAX_TIMESHEETS = 2_000;
const MAX_MONEY = 100_000_000_000;
const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown, max = 2000): v is string => typeof v === "string" && v.length <= max && !v.includes("\0");
const id = (v: unknown): v is string => text(v, 100) && !!v.trim();
const optional = (v: unknown, check: (v: unknown) => boolean) => v === undefined || check(v);
const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !v.startsWith("0000") && Number.isFinite(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
const isInstant = (v: unknown): v is string => typeof v === "string" && Number.isFinite(Date.parse(v));
const isMonth = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}$/.test(v) && isDay(`${v}-01`);
const isMinor = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0 && v <= MAX_MONEY;

/** Shared boundary for backups and store actions. */
export function validTimeEntry(v: unknown): v is TimeEntry {
  return obj(v) && id(v.id) && isDay(v.date)
    && typeof v.minutes === "number" && Number.isInteger(v.minutes) && v.minutes > 0 && v.minutes <= 1440
    && typeof v.billable === "boolean"
    && optional(v.jobId, id) && optional(v.clientId, text) && optional(v.taskId, id)
    && optional(v.startedAt, isInstant)
    && optional(v.rateMinorPerHour, isMinor) && optional(v.currency, (c: unknown) => typeof c === "string" && /^[A-Z]{3}$/.test(c))
    && optional(v.note, (n: unknown) => text(n, 500)) && optional(v.lockedBy, id)
    && isInstant(v.createdAt) && isInstant(v.updatedAt);
}

export function validTimesheet(v: unknown): v is TimesheetPeriod {
  return obj(v) && id(v.id) && text(v.clientId, 200) && !!v.clientId.trim() && isMonth(v.month)
    && Array.isArray(v.entryIds) && v.entryIds.length > 0 && v.entryIds.length <= MAX_TIME_ENTRIES
    && v.entryIds.every(id) && new Set(v.entryIds as string[]).size === v.entryIds.length
    && (v.status === "draft" || v.status === "sent" || v.status === "invoiced")
    && optional(v.invoiceId, id) && optional(v.note, (n: unknown) => text(n, 2000))
    && isInstant(v.createdAt) && isInstant(v.updatedAt);
}

/** Stored `settings.runningTimer` is untrusted input: keep only what this version understands. */
export function sanitizeRunningTimer(v: unknown): RunningTimer | undefined {
  if (!obj(v) || !isInstant(v.startedAt)) return undefined;
  return {
    startedAt: v.startedAt,
    ...(id(v.jobId) ? { jobId: v.jobId } : {}),
    ...(text(v.clientId, 200) && v.clientId.trim() ? { clientId: v.clientId } : {}),
    ...(id(v.taskId) ? { taskId: v.taskId } : {}),
    ...(typeof v.note === "string" && v.note.trim() ? { note: v.note.slice(0, 500) } : {}),
    ...(isDay(v.logUntil) ? { logUntil: v.logUntil } : {}),
    ...(typeof v.pendingMinutes === "number" && Number.isSafeInteger(v.pendingMinutes) && v.pendingMinutes > 0 ? { pendingMinutes: v.pendingMinutes } : {}),
  };
}

/** Minutes × hourly rate → minor units, rounded half-up at the entry; `undefined` when the entry is unpriced. */
export function entryAmount(entry: Pick<TimeEntry, "minutes" | "rateMinorPerHour">): number | undefined {
  if (entry.rateMinorPerHour === undefined) return undefined;
  return Math.round((entry.minutes * entry.rateMinorPerHour) / 60);
}

/** The job's blended client rate: baseline price per hour, `undefined` when the baseline is not hourly. */
export function jobRateMinorPerHour(job: Job): number | undefined {
  if (!job.baselineMinutes) return undefined;
  return Math.round((job.baselinePriceMinor * 60) / job.baselineMinutes);
}

/** A fresh entry from a stopped timer: the job's client and hourly rate are copied in. */
export function entryFromTimer(timer: RunningTimer, minutes: number, date: DayKey, job?: Job, now: string = new Date().toISOString(), startedAt: string | undefined = timer.startedAt): Omit<TimeEntry, "id"> {
  return {
    jobId: timer.jobId,
    clientId: timer.clientId ?? job?.client,
    taskId: timer.taskId,
    date,
    ...(startedAt ? { startedAt } : {}),
    minutes,
    billable: !!timer.jobId,
    rateMinorPerHour: job ? jobRateMinorPerHour(job) : undefined,
    currency: job?.currency,
    note: timer.note?.trim() || undefined,
    createdAt: now,
    updatedAt: now,
  };
}

export interface TimesheetGroup {
  jobId?: ID;
  job?: Job;
  /** Client-facing label for the group. */
  title: string;
  minutes: number;
  /** Sum of priced entries; `undefined` when nothing in the group carries a rate. */
  amountMinor?: number;
  currency?: string;
  /** True when at least one entry is unpriced — the total is then incomplete. */
  hasUnpriced: boolean;
  days: { date: DayKey; minutes: number; entries: TimeEntry[] }[];
}

/** Entries of one period, grouped by job then day, unpriced entries kept but flagged. */
export function timesheetTotals(entries: TimeEntry[], jobs: Job[]): TimesheetGroup[] {
  const groups = new Map<string, TimesheetGroup>();
  for (const entry of entries) {
    const key = entry.jobId ?? "";
    const job = entry.jobId ? jobs.find((j) => j.id === entry.jobId) : undefined;
    let group = groups.get(key);
    if (!group) {
      group = { jobId: entry.jobId, job, title: job?.title ?? "", minutes: 0, hasUnpriced: false, days: [] };
      groups.set(key, group);
    }
    group.minutes += entry.minutes;
    const amount = entryAmount(entry);
    if (amount === undefined) group.hasUnpriced = true;
    else {
      group.amountMinor = (group.amountMinor ?? 0) + amount;
      group.currency = entry.currency;
    }
    let day = group.days.find((d) => d.date === entry.date);
    if (!day) {
      day = { date: entry.date, minutes: 0, entries: [] };
      group.days.push(day);
    }
    day.minutes += entry.minutes;
    day.entries.push(entry);
  }
  for (const group of groups.values()) {
    group.days.sort((a, b) => a.date.localeCompare(b.date));
    for (const day of group.days) day.entries.sort((a, b) => (a.startedAt ?? "").localeCompare(b.startedAt ?? "") || a.createdAt.localeCompare(b.createdAt));
  }
  return [...groups.values()].sort((a, b) => (b.job?.title ?? b.title).localeCompare(a.job?.title ?? a.title));
}

/** Billable, unlocked entries, oldest first; optionally for one client. */
export function unbilled(entries: TimeEntry[], clientId?: string): TimeEntry[] {
  return entries
    .filter((e) => e.billable && !e.lockedBy && (!clientId || e.clientId === clientId))
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
}

/** Billable entries whose date is at least `days` before `today` — the "stale unbilled" signal. */
export function staleUnbilled(entries: TimeEntry[], today: DayKey, days = 30): TimeEntry[] {
  const limit = new Date(new Date(`${today}T00:00:00Z`).getTime() - days * 86_400_000).toISOString().slice(0, 10);
  return unbilled(entries).filter((e) => e.date <= limit);
}

export interface DayGap {
  kind: "gap" | "overlap";
  from: string;                  // "HH:MM" local
  to: string;
  minutes: number;
}

const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

/** Gaps and overlaps between timed entries of one day, for the log view only; duration-only entries are ignored. */
export function dayGaps(entries: TimeEntry[], date: DayKey): DayGap[] {
  const timed = entries
    .filter((e) => e.date === date && e.startedAt)
    .map((e) => ({ entry: e, start: new Date(e.startedAt!).getTime(), end: new Date(e.startedAt!).getTime() + e.minutes * 60_000 }))
    .sort((a, b) => a.start - b.start);
  const gaps: DayGap[] = [];
  let cursor: number | undefined;
  for (const span of timed) {
    if (cursor !== undefined && span.start > cursor) {
      gaps.push({ kind: "gap", from: hhmm(new Date(cursor)), to: hhmm(new Date(span.start)), minutes: Math.round((span.start - cursor) / 60_000) });
    }
    if (cursor !== undefined && span.start < cursor) {
      gaps.push({ kind: "overlap", from: hhmm(new Date(span.start)), to: hhmm(new Date(Math.min(cursor, span.end))), minutes: Math.round((Math.min(cursor, span.end) - span.start) / 60_000) });
    }
    cursor = Math.max(cursor ?? 0, span.end);
  }
  return gaps;
}

export interface InvoiceLine {
  jobId?: ID;
  title: string;
  minutes: number;
  rateMinorPerHour?: number;
  amountMinor?: number;
  currency?: string;
}

/** Keep different rates and currencies separate even when they belong to the same job. */
export function invoiceLines(period: Pick<TimesheetPeriod, "entryIds">, entries: TimeEntry[], jobs: Job[]): InvoiceLine[] {
  const ids = new Set(period.entryIds);
  const titles = new Map(jobs.map((job) => [job.id, job.title]));
  const lines = new Map<string, InvoiceLine>();
  for (const entry of entries) {
    if (!ids.has(entry.id)) continue;
    ids.delete(entry.id);
    const { jobId, rateMinorPerHour, currency } = entry;
    const key = JSON.stringify([jobId, rateMinorPerHour, currency]);
    const line = lines.get(key) ?? { jobId, rateMinorPerHour, currency, title: titles.get(jobId ?? "") ?? "", minutes: 0 };
    line.minutes += entry.minutes;
    const amount = entryAmount(entry);
    if (amount !== undefined) line.amountMinor = (line.amountMinor ?? 0) + amount;
    lines.set(key, line);
  }
  // A partially restored report must not turn into a partial invoice.
  return ids.size ? [] : [...lines.values()].sort((a, b) => b.title.localeCompare(a.title));
}

/** Sum of a line list in one currency; `undefined` when any priced line uses another currency or a line is unpriced. */
export function invoiceTotal(lines: InvoiceLine[]): { amountMinor?: number; currency?: string } {
  let sum = 0;
  let currency: string | undefined;
  for (const line of lines) {
    if (line.amountMinor === undefined || !line.currency || (currency && line.currency !== currency)) return {};
    currency = line.currency;
    sum += line.amountMinor;
  }
  return { amountMinor: lines.length ? sum : undefined, currency };
}

/** Plain-text invoice description: one row per job, then the total. */
export function invoiceDescription(lines: InvoiceLine[], locale: "cs" | "en", format: (minor: number, currency: string) => string): string {
  const hours = (m: number) => `${(m / 60).toLocaleString(locale === "cs" ? "cs-CZ" : "en-GB", { maximumFractionDigits: 2 })} h`;
  const rows = lines.map((line) => {
    const priced = line.amountMinor !== undefined && line.currency;
    return `- ${line.title}: ${hours(line.minutes)}${priced ? ` × ${format(line.rateMinorPerHour ?? 0, line.currency!)}/h = ${format(line.amountMinor!, line.currency!)}` : ` (${locale === "cs" ? "bez ceny" : "unpriced"})`}`;
  });
  const total = invoiceTotal(lines);
  if (total.amountMinor !== undefined && total.currency) rows.push(`${locale === "cs" ? "Celkem" : "Total"}: ${format(total.amountMinor, total.currency)}`);
  return rows.join("\n");
}

/** Entries a timesheet period may take: billable, unlocked, of the period's client and month. */
export function eligibleEntries(entries: TimeEntry[], clientId: string, month: string): TimeEntry[] {
  return unbilled(entries, clientId).filter((e) => e.date.startsWith(`${month}-`));
}

/** Months with unbilled entries for grouping the To-invoice view, newest first. */
export function unbilledMonths(entries: TimeEntry[], clientId: string): string[] {
  return [...new Set(unbilled(entries, clientId).map((e) => e.date.slice(0, 7)))].sort().reverse();
}
