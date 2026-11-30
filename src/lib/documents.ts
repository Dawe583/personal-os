import { addMonthsClamped, diffDays } from "./dates";
import type { DayKey, Doc, DocFile } from "./types";

export const NOTICES = [7, 14, 30, 60, 90] as const;
export const RENEW_MONTHS = [1, 3, 6, 12, 24, 36, 60, 120] as const;
export const DEFAULT_NOTICE = 30;
export const MAX_DOC_TEXT = 2000;
export const MAX_DOC_FILES = 10;
export const MAX_DOC_FILE_BYTES = 5 * 1024 * 1024;
const MAX_DOC_FILE_NAME = 300;

const text = (v: unknown, max: number): v is string => typeof v === "string" && !!v.trim() && v.length <= max;

/** A complete scan reference: a non-empty blob key, mime type and name within their caps. */
export function validDocFile(v: unknown): v is DocFile {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  const f = v as Record<string, unknown>;
  return text(f.blobKey, 100) && text(f.mime, 100) && text(f.name, MAX_DOC_FILE_NAME);
}

/** Valid scans only, names trimmed and capped to MAX_DOC_FILES; junk entries are dropped. */
export function cleanDocFiles(v: unknown): DocFile[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter(validDocFile)
    .slice(0, MAX_DOC_FILES)
    .map((f) => ({ blobKey: f.blobKey.trim(), mime: f.mime.trim(), name: f.name.trim().slice(0, MAX_DOC_FILE_NAME) }));
}

export type DocStatus = "none" | "expired" | "soon" | "ok";

export function docStatus(doc: Pick<Doc, "expires" | "notice">, today: DayKey): DocStatus {
  if (!doc.expires) return "none";
  if (doc.expires < today) return "expired";
  return diffDays(doc.expires, today) <= doc.notice ? "soon" : "ok";
}

export const daysLeft = (doc: Pick<Doc, "expires">, today: DayKey): number | undefined => (doc.expires ? diffDays(doc.expires, today) : undefined);

/** Documents that are expired or inside their notice window, soonest first. */
export function needsAttention(docs: Doc[], today: DayKey): Doc[] {
  return docs
    .filter((d) => { const s = docStatus(d, today); return s === "expired" || s === "soon"; })
    .sort((a, b) => a.expires!.localeCompare(b.expires!) || a.title.localeCompare(b.title));
}

/** The expiry after renewing: moved on by whole periods until it lies after today. */
export function renewedExpiry(doc: Pick<Doc, "expires" | "every">, today: DayKey): DayKey | undefined {
  if (!doc.expires || !doc.every) return undefined;
  let periods = 1;
  let next = addMonthsClamped(doc.expires, doc.every);
  while (next <= today && periods < 1200) next = addMonthsClamped(doc.expires, doc.every * ++periods);
  return next;
}

/** Cost per year by currency; a cost without a renewal period counts as yearly. */
export function yearlyCost(docs: Doc[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const d of docs) {
    if (!d.amount || !d.currency) continue;
    out[d.currency] = (out[d.currency] ?? 0) + (d.amount * 12) / (d.every ?? 12);
  }
  return out;
}

/** The next `months` calendar months starting with today's, each with the documents expiring in it. */
export function expiryMonths(docs: Doc[], today: DayKey, months: number): { month: string; docs: Doc[] }[] {
  const first = `${today.slice(0, 7)}-01`;
  return Array.from({ length: months }, (_, i) => {
    const month = addMonthsClamped(first, i).slice(0, 7);
    return { month, docs: docs.filter((d) => d.expires?.startsWith(month)).sort((a, b) => a.expires!.localeCompare(b.expires!)) };
  });
}
