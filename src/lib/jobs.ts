import { addDays } from "./dates";
import { detectDelimiter, parseCsv, toCsv } from "./csv";
import type { Job, JobChange, JobWork, Locale } from "./types";

export const JOB_CURRENCIES = ["CZK", "EUR", "USD", "GBP"] as const;
export const MAX_JOB_WORK = 5000;
export const MAX_JOB_CHANGES = 200;
const MAX_MONEY = 100_000_000_000;
const MAX_MINUTES = 6_000_000;
const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown, max = 2000): v is string => typeof v === "string" && v.length <= max && !v.includes("\0");
const id = (v: unknown): v is string => text(v, 100) && !!v.trim();
const integer = (v: unknown, max: number): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0 && v <= max;
export function realJobDay(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v) || v.startsWith("0000")) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === v;
}
const timestamp = (v: unknown): v is string => typeof v === "string" && realJobDay(v.slice(0, 10)) && Number.isFinite(Date.parse(v));
const optional = (v: unknown, check: (v: unknown) => boolean) => v === undefined || check(v);
const money = (v: unknown): v is number => integer(v, MAX_MONEY);
const rate = (v: unknown): v is number => integer(v, 100_000_000);
const minutes = (v: unknown): v is number => integer(v, MAX_MINUTES);

function work(v: unknown): v is JobWork {
  return obj(v) && id(v.id) && realJobDay(v.date) && minutes(v.minutes) && v.minutes > 0 && v.minutes <= 1440
    && text(v.note) && optional(v.costRateMinor, rate);
}
function change(v: unknown): v is JobChange {
  return obj(v) && id(v.id) && text(v.title, 200) && !!v.title.trim() && money(v.priceMinor)
    && minutes(v.minutes) && integer(v.delayDays, 3650)
    && (v.status === "proposed" ? v.decidedAt === undefined && v.decisionNote === undefined
      : (v.status === "approved" || v.status === "rejected") && timestamp(v.decidedAt) && text(v.decisionNote) && !!v.decisionNote.trim());
}
function list<T>(v: unknown, max: number, check: (v: unknown) => v is T & { id: string }): v is T[] {
  return Array.isArray(v) && v.length <= max && v.every(check) && new Set(v.map((x) => x.id)).size === v.length;
}

/** Shared boundary for backups and store actions; rejects malformed financial data atomically. */
export function validJob(v: unknown): v is Job {
  return obj(v) && id(v.id) && text(v.title, 200) && !!v.title.trim() && text(v.client, 200) && !!v.client.trim()
    && JOB_CURRENCIES.includes(v.currency as typeof JOB_CURRENCIES[number]) && (v.status === "active" || v.status === "completed")
    && money(v.baselinePriceMinor) && minutes(v.baselineMinutes) && v.baselineMinutes > 0 && text(v.baselineScope, 8000)
    && optional(v.baselineDue, realJobDay) && optional(v.baselineCostRateMinor, rate) && money(v.baselineDirectCostMinor)
    && optional(v.costRateMinor, rate) && money(v.directCostMinor)
    && optional(v.remainingMinutes, minutes) && optional(v.estimateUpdatedAt, timestamp)
    && (v.remainingMinutes === undefined || timestamp(v.estimateUpdatedAt))
    && list<JobWork>(v.work, MAX_JOB_WORK, work) && list<JobChange>(v.changes, MAX_JOB_CHANGES, change)
    && timestamp(v.createdAt) && timestamp(v.updatedAt);
}

export function jobBudget(job: Job) {
  const approved = job.changes.filter((c) => c.status === "approved");
  const priceMinor = job.baselinePriceMinor + approved.reduce((sum, c) => sum + c.priceMinor, 0);
  const plannedMinutes = job.baselineMinutes + approved.reduce((sum, c) => sum + c.minutes, 0);
  const actualMinutes = job.work.reduce((sum, w) => sum + w.minutes, 0);
  // Completion closes remaining work; retain its last estimate for a later reopen.
  const remainingMinutes = job.status === "completed" ? 0 : job.remainingMinutes;
  const forecastMinutes = remainingMinutes === undefined ? undefined : actualMinutes + remainingMinutes;
  const bookedCost = job.work.some((w) => w.costRateMinor === undefined) ? undefined
    : job.work.reduce((sum, w) => sum + Math.round(w.minutes * w.costRateMinor! / 60), 0);
  const forecastCostMinor = bookedCost === undefined || remainingMinutes === undefined
    || (remainingMinutes > 0 && job.costRateMinor === undefined) ? undefined
    : bookedCost + Math.round(remainingMinutes * (job.costRateMinor ?? 0) / 60) + job.directCostMinor;
  const marginMinor = forecastCostMinor === undefined ? undefined : priceMinor - forecastCostMinor;
  const marginPercent = marginMinor === undefined || priceMinor === 0 ? undefined : marginMinor / priceMinor * 100;
  const overMinutes = forecastMinutes === undefined ? undefined : Math.max(0, forecastMinutes - plannedMinutes);
  const delayDays = approved.reduce((sum, c) => sum + c.delayDays, 0);
  return { priceMinor, plannedMinutes, actualMinutes, forecastMinutes, forecastCostMinor, marginMinor, marginPercent, overMinutes,
    due: job.baselineDue ? addDays(job.baselineDue, delayDays) : undefined,
    pending: job.changes.filter((c) => c.status === "proposed").length,
    atRisk: actualMinutes > plannedMinutes || (overMinutes ?? 0) > 0 || (marginMinor ?? 0) < 0 };
}

/** Client output is an explicit allowlist: never copy internal rates, costs or work notes. */
export function jobClientSummary(job: Job, locale: Locale): string {
  const cs = locale === "cs";
  const b = jobBudget(job);
  const amount = (minor: number) => new Intl.NumberFormat(cs ? "cs-CZ" : "en-GB", { style: "currency", currency: job.currency }).format(minor / 100);
  const approved = job.changes.filter((c) => c.status === "approved");
  return [job.title, job.client, "", cs ? "Domluvený rozsah:" : "Agreed scope:", job.baselineScope,
    `${cs ? "Původní cena bez DPH" : "Original price excluding VAT"}: ${amount(job.baselinePriceMinor)}`,
    ...approved.map((c) => `${cs ? "Schválená vícepráce" : "Approved extra work"}: ${c.title} — ${amount(c.priceMinor)} (+${c.delayDays} ${cs ? "kalendářních dní" : "calendar days"})`),
    `${cs ? "Potvrzená cena bez DPH" : "Confirmed price excluding VAT"}: ${amount(b.priceMinor)}`,
    ...(b.due ? [`${cs ? "Dohodnutý termín" : "Agreed deadline"}: ${b.due}`] : []),
    "", cs ? "Podklad k fakturaci, nikoli faktura nebo potvrzení úhrady." : "Billing brief, not an invoice or proof of payment."].join("\n");
}

export function jobWorkCsv(job: Job): string {
  // The extra JSON cell is lossless even when the human-readable note needs
  // spreadsheet formula protection (which otherwise conflates -text and '-text).
  return toCsv([["date", "minutes", "note", "cost_rate", "currency", "personal_os_note_json_v1"], ...job.work.map((w) => [w.date, w.minutes, w.note, w.costRateMinor === undefined ? undefined : w.costRateMinor / 100, job.currency, JSON.stringify(w.note)])]);
}

export type WorkMapping = { date: number; minutes: number; note: number };
const workKey = (w: Pick<JobWork, "date" | "minutes" | "note">) => JSON.stringify([w.date, w.minutes, w.note.trim()]);

/** Header determines the dialect; commas in free-form notes are not column separators. */
export function parseJobWorkCsv(csv: string): string[][] | undefined {
  const source = csv.replace(/^\ufeff/, "");
  let header = "";
  let headerQuoted = false;
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (c === '"') {
      if (headerQuoted && source[i + 1] === '"') i++;
      else headerQuoted = !headerQuoted;
    } else if (!headerQuoted) {
      if (c === "\r" || c === "\n") break;
      header += c;
    }
  }
  const delimiter = detectDelimiter(header);
  let quoted = false;
  let fieldStart = true;
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (quoted) {
      if (c === '"' && source[i + 1] === '"') i++;
      else if (c === '"') quoted = false;
    } else if (c === '"' && fieldStart) {
      quoted = true;
      fieldStart = false;
    } else fieldStart = c === delimiter || c === "\r" || c === "\n";
  }
  return quoted ? undefined : parseCsv(csv, delimiter);
}

/** Preview and re-check at commit time: same-file and already-booked duplicates are skipped. */
export function previewJobWork(csv: string, mapping: WorkMapping, existing: JobWork[]) {
  const rows = parseJobWorkCsv(csv);
  if (!rows) return { entries: [], invalid: 0, duplicates: 0, malformed: true };
  const losslessNotes = mapping.note === 2 && ["date", "minutes", "note", "cost_rate", "currency", "personal_os_note_json_v1"].every((name, i) => rows[0]?.[i] === name);
  const seen = new Set(existing.map(workKey));
  const entries: Omit<JobWork, "id" | "costRateMinor">[] = [];
  let invalid = 0;
  let duplicates = 0;
  for (const row of rows.slice(1)) {
    const date = row[mapping.date]?.trim();
    const n = row[mapping.minutes]?.trim();
    const minutes = n ? Number(n.replace(",", ".")) : NaN;
    let note = row[mapping.note]?.trim() ?? "";
    if (losslessNotes) {
      try {
        const original: unknown = JSON.parse(row[5]);
        if (typeof original !== "string") throw new Error("Invalid note");
        note = original.trim();
      } catch { invalid++; continue; }
    }
    if (!realJobDay(date) || !Number.isInteger(minutes) || minutes <= 0 || minutes > 1440 || !text(note)) { invalid++; continue; }
    const entry = { date, minutes, note };
    const key = workKey(entry);
    if (seen.has(key)) { duplicates++; continue; }
    seen.add(key);
    entries.push(entry);
  }
  return { entries, invalid, duplicates };
}
