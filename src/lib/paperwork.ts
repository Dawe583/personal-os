import { diffDays, dayKey } from "./dates";
import { docStatus } from "./documents";
import { realJobDay } from "./jobs";
import { uid } from "./utils";
import type { Contact, DayKey, Doc, ID, Invoice, Locale } from "./types";

/** Úřední složka (Official records): a one-time profile, proof packets and a submission log. All data stays local. */

export type PacketPurpose = "mortgage" | "rental" | "grant" | "tender" | "custom";

export type PacketSource =
  | { type: "document"; docId?: ID }
  | { type: "income_confirmation"; from: DayKey; to: DayKey }
  | { type: "tax_return"; year: number }
  | { type: "manual" };

export interface PacketItem {
  id: ID;
  label: string;
  source: PacketSource;
  /** Day the proof was satisfied (document picked, proof generated or manual tick). */
  doneAt?: string;
  /** Proof's last valid day, when it is not read from a document. */
  validUntil?: DayKey;
}

export interface PaperworkAddress {
  label: string;
  street: string;
  city: string;
  zip: string;
  country?: string;
}

export interface HouseholdMember {
  name: string;
  relation: string;
  born?: DayKey;
}

export interface PaperworkProfile {
  kind: "profile";
  id: "profile";
  businessId?: string;
  vatId?: string;
  addresses: PaperworkAddress[];
  bankAccount?: string;
  healthInsurer?: string;
  household: HouseholdMember[];
  updatedAt: string;
}

export interface PaperworkPacket {
  kind: "packet";
  id: ID;
  purpose: PacketPurpose;
  title: string;
  targetDate?: DayKey;
  items: PacketItem[];
  createdAt: string;
  updatedAt: string;
}

export const SUBMISSION_STATUSES = ["draft", "filed", "waiting", "answered", "rejected", "withdrawn"] as const;
export type SubmissionStatus = (typeof SUBMISSION_STATUSES)[number];
/** Statuses that still wait on an answer; the rest are terminal for reminders and Today. */
export const OPEN_SUBMISSION_STATUSES: SubmissionStatus[] = ["filed", "waiting"];

export interface PaperworkSubmission {
  kind: "submission";
  id: ID;
  title: string;
  authority: string;
  contactId?: ID;
  packetId?: ID;
  filedOn?: DayKey;
  responseDue?: DayKey;
  reference?: string;
  status: SubmissionStatus;
  /** Append-only log; a status change adds an entry, never rewrites one. */
  history: { at: string; status: SubmissionStatus; note?: string }[];
  createdAt: string;
  updatedAt: string;
}

/** A closed accounting period: invoices, expenses and bank transactions dated inside it are read-only until unlocked. */
export interface PeriodLock {
  kind: "lock";
  id: ID;
  from: DayKey;
  to: DayKey;
  label: string;
  lockedAt: string;
  /** When the accountant packet for the period was last downloaded. */
  exportedAt?: string;
  updatedAt: string;
}

export type PaperworkItem = PaperworkProfile | PaperworkPacket | PaperworkSubmission | PeriodLock;

export const MAX_PAPERWORK = 500;
export const MAX_PACKET_ITEMS = 100;

const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown, max = 2000): v is string => typeof v === "string" && v.length <= max && !v.includes("\0");
const filled = (v: unknown, max = 200): v is string => text(v, max) && !!v.trim();
const isId = (v: unknown): v is ID => typeof v === "string" && v.length > 0 && v.length <= 100;
const timestamp = (v: unknown): v is string => typeof v === "string" && Number.isFinite(Date.parse(v));
const optional = (v: unknown, check: (v: unknown) => boolean) => v === undefined || v === null || check(v);

function validSource(v: unknown): v is PacketSource {
  if (!obj(v)) return false;
  if (v.type === "manual") return true;
  if (v.type === "document") return optional(v.docId, isId);
  if (v.type === "income_confirmation") return realJobDay(v.from) && realJobDay(v.to) && (v.from as string) <= (v.to as string);
  if (v.type === "tax_return") return Number.isInteger(v.year) && (v.year as number) >= 2000 && (v.year as number) <= 2200;
  return false;
}

function validPacketItem(v: unknown): v is PacketItem {
  return obj(v) && isId(v.id) && filled(v.label, 300) && validSource(v.source)
    && optional(v.doneAt, timestamp) && optional(v.validUntil, realJobDay);
}

function validAddress(v: unknown): v is PaperworkAddress {
  return obj(v) && filled(v.label, 100) && text(v.street, 300) && text(v.city, 200) && text(v.zip, 20) && optional(v.country, (c) => text(c, 100));
}

function validMember(v: unknown): v is HouseholdMember {
  return obj(v) && text(v.name, 200) && text(v.relation, 100) && optional(v.born, realJobDay);
}

/** Shared boundary for backups and store actions; `kind` decides the shape. */
export function validPaperwork(v: unknown): v is PaperworkItem {
  if (!obj(v)) return false;
  if (v.kind === "profile") {
    const p = v as unknown as PaperworkProfile;
    return p.id === "profile"
      && optional(p.businessId, (s) => text(s, 20)) && optional(p.vatId, (s) => text(s, 20))
      && optional(p.bankAccount, (s) => text(s, 50)) && optional(p.healthInsurer, (s) => text(s, 100))
      && Array.isArray(p.addresses) && p.addresses.length <= 20 && p.addresses.every(validAddress)
      && Array.isArray(p.household) && p.household.length <= 50 && p.household.every(validMember)
      && timestamp(p.updatedAt);
  }
  if (v.kind === "packet") {
    const p = v as unknown as PaperworkPacket;
    return isId(p.id) && ["mortgage", "rental", "grant", "tender", "custom"].includes(p.purpose)
      && filled(p.title, 200) && optional(p.targetDate, realJobDay)
      && Array.isArray(p.items) && p.items.length <= MAX_PACKET_ITEMS && p.items.every(validPacketItem)
      && new Set(p.items.map((i) => i.id)).size === p.items.length
      && timestamp(p.createdAt) && timestamp(p.updatedAt);
  }
  if (v.kind === "submission") {
    const s = v as unknown as PaperworkSubmission;
    return isId(s.id) && filled(s.title, 200) && filled(s.authority, 200)
      && optional(s.contactId, isId) && optional(s.packetId, isId)
      && optional(s.filedOn, realJobDay) && optional(s.responseDue, realJobDay)
      && optional(s.reference, (r) => text(r, 100))
      && (SUBMISSION_STATUSES as readonly string[]).includes(s.status)
      && Array.isArray(s.history) && s.history.length <= 500
      && s.history.every((h) => obj(h) && timestamp(h.at) && (SUBMISSION_STATUSES as readonly string[]).includes(h.status) && optional(h.note, (n) => text(n, 500)))
      && timestamp(s.createdAt) && timestamp(s.updatedAt);
  }
  if (v.kind === "lock") {
    const l = v as unknown as PeriodLock;
    return isId(l.id) && realJobDay(l.from) && realJobDay(l.to) && l.from <= l.to && filled(l.label, 50)
      && timestamp(l.lockedAt) && optional(l.exportedAt, timestamp) && timestamp(l.updatedAt);
  }
  return false;
}

const now = () => new Date().toISOString();

/** Czech health insurers (code, short name) for the profile select. */
export const CZECH_INSURERS: ReadonlyArray<readonly [string, string]> = [
  ["111", "VZP"],
  ["201", "VoZP"],
  ["205", "ČPZP"],
  ["207", "OZP"],
  ["209", "ZPŠ"],
  ["211", "ZP MV ČR"],
  ["213", "RBP"],
];

/** Czech IČO: 8 digits, mod-11 checksum (vyhl. 559/2004 Sb.). */
export function icoOk(v: string): boolean {
  const s = v.trim();
  if (!/^\d{8}$/.test(s)) return false;
  const digits = [...s].map(Number);
  const mod = [8, 7, 6, 5, 4, 3, 2].reduce((sum, w, i) => sum + digits[i] * w, 0) % 11;
  return digits[7] === (11 - mod) % 10;
}

/** Czech DIČ: CZ + IČO (8 digits, checksum) or birth number (9/10 digits). */
export function dicOk(v: string): boolean {
  const s = v.trim().toUpperCase();
  if (!/^CZ\d{8,10}$/.test(s)) return false;
  const digits = s.slice(2);
  if (digits.length === 8) return icoOk(digits);
  // Birth number: YYMMDD — the month must be a real one (women add 50; +20/+70 schemes apply to ten-digit numbers only).
  const mm = Number(digits.slice(2, 4));
  const norm = digits.length === 10 ? mm - (mm > 70 ? 70 : mm > 50 ? 50 : mm > 20 ? 20 : 0) : mm - (mm > 50 ? 50 : 0);
  return norm >= 1 && norm <= 12;
}

/** Czech account "prefix-number/bank": numeric parts pass mod-11 (weights 6,3,7,9,10,5,8,4,2,1, right-aligned). */
export function bankAccountOk(v: string): boolean {
  const m = /^(?:(\d{1,6})-)?(\d{1,10})\/(\d{4})$/.exec(v.trim().replace(/\s+/g, ""));
  if (!m || /^0+$/.test(m[2]) || (m[1] !== undefined && /^0+$/.test(m[1]))) return false;
  const weights = [6, 3, 7, 9, 10, 5, 8, 4, 2, 1];
  const mod11 = (digits: string) => {
    const w = weights.slice(weights.length - digits.length);
    return [...digits].reduce((sum, d, i) => sum + Number(d) * w[i], 0) % 11 === 0;
  };
  return (m[1] === undefined || mod11(m[1])) && mod11(m[2]);
}

export function newProfile(): PaperworkProfile {
  return { kind: "profile", id: "profile", addresses: [], household: [], updatedAt: now() };
}

/** The one profile in the domain, or a fresh unsaved one. */
export function profileOf(items: PaperworkItem[]): PaperworkProfile {
  return items.find((i): i is PaperworkProfile => i.kind === "profile") ?? newProfile();
}

export function packetsOf(items: PaperworkItem[]): PaperworkPacket[] {
  return items.filter((i): i is PaperworkPacket => i.kind === "packet");
}

export function submissionsOf(items: PaperworkItem[]): PaperworkSubmission[] {
  return items.filter((i): i is PaperworkSubmission => i.kind === "submission");
}

export function locksOf(items: PaperworkItem[]): PeriodLock[] {
  return items.filter((i): i is PeriodLock => i.kind === "lock");
}

/** The lock covering `day`, if any; locked records refuse edits. */
export function lockOn(items: PaperworkItem[], day: DayKey | undefined): PeriodLock | undefined {
  return day ? locksOf(items).find((l) => l.from <= day && day <= l.to) : undefined;
}

export function newPacket(purpose: PacketPurpose, title: string, items: Omit<PacketItem, "id">[], targetDate?: DayKey): PaperworkPacket {
  return { kind: "packet", id: uid(), purpose, title: title.trim(), targetDate, items: items.map((i) => ({ ...i, id: uid() })), createdAt: now(), updatedAt: now() };
}

export function newSubmission(title: string, authority: string): PaperworkSubmission {
  return { kind: "submission", id: uid(), title: title.trim(), authority: authority.trim(), status: "draft", history: [], createdAt: now(), updatedAt: now() };
}

/** Appends a status change to `history`; returns the same submission when nothing changed. */
export function setSubmissionStatus(submission: PaperworkSubmission, status: SubmissionStatus, note?: string): PaperworkSubmission {
  if (submission.status === status && !note) return submission;
  return {
    ...submission,
    status,
    history: status === submission.status ? submission.history : [...submission.history, { at: now(), status, ...(note ? { note } : {}) }],
    updatedAt: now(),
  };
}

export type PacketItemState = "ready" | "expired" | "expiring" | "missing";

export interface PacketItemStatus {
  item: PacketItem;
  state: PacketItemState;
  /** The day the proof stops being valid, from the linked document or `validUntil`. */
  expires?: DayKey;
  doc?: Doc;
}

/** Resolves one packet item against the document store: linked document missing means unlinked, not done. */
function itemStatus(item: PacketItem, docs: Doc[]): { expires?: DayKey; doc?: Doc } {
  if (item.source.type === "document" && item.source.docId) {
    const docId = item.source.docId;
    const doc = docs.find((d) => d.id === docId);
    return { expires: doc?.expires ?? item.validUntil, doc };
  }
  return { expires: item.validUntil };
}

export function packetItemStatus(item: PacketItem, docs: Doc[], today: DayKey): PacketItemStatus {
  const { expires, doc } = itemStatus(item, docs);
  // A linked document that was deleted since drops the proof — marking it done again clears the stale link.
  if (item.source.type === "document" && item.source.docId && !doc) return { item, state: "missing", expires, doc };
  if (item.doneAt) return { item, state: expires && expires < today ? "expired" : "ready", expires, doc };
  if (expires && expires < today) return { item, state: "expired", expires, doc };
  if (doc && docStatus(doc, today) === "soon") return { item, state: "expiring", expires, doc };
  return { item, state: "missing", expires, doc };
}

export interface PacketStatus {
  items: PacketItemStatus[];
  /** Not done and not expired — work left to collect. */
  missing: PacketItemStatus[];
  /** Done or linked proofs whose validity runs out before the target date (or today). */
  expiring: PacketItemStatus[];
  ready: PacketItemStatus[];
  complete: boolean;
}

/** Missing, expiring and ready items of a packet. An item counts as expiring when its proof dies before the packet's target date. */
export function packetStatus(packet: PaperworkPacket, docs: Doc[], today: DayKey): PacketStatus {
  const items = packet.items.map((item) => packetItemStatus(item, docs, today));
  const expiring = items.filter((i) => {
    if (i.state === "expired") return true;
    if (i.state === "expiring") return true;
    return !!i.expires && !!packet.targetDate && i.expires < packet.targetDate;
  });
  const missing = items.filter((i) => i.state === "missing");
  const ready = items.filter((i) => i.state === "ready" && !expiring.includes(i));
  return { items, missing, expiring, ready, complete: missing.length === 0 && expiring.length === 0 };
}

/** Days until the answer deadline: negative when overdue, undefined when there is nothing to wait for. */
export function submissionDue(submission: PaperworkSubmission, today: DayKey): number | undefined {
  if (!submission.responseDue || !OPEN_SUBMISSION_STATUSES.includes(submission.status)) return undefined;
  return diffDays(submission.responseDue, today);
}

/** Open submissions sorted by how late the answer is, overdue first. */
export function dueSubmissions(submissions: PaperworkSubmission[], today: DayKey): PaperworkSubmission[] {
  return submissions
    .filter((s) => submissionDue(s, today) !== undefined)
    .sort((a, b) => (submissionDue(a, today)! - submissionDue(b, today)!) || a.title.localeCompare(b.title));
}

/** Packet items whose proof dies before the packet's target date — the ones worth a reminder. */
export function expiringProofs(items: PaperworkItem[], docs: Doc[], today: DayKey): { packet: PaperworkPacket; status: PacketItemStatus }[] {
  return packetsOf(items).flatMap((packet) =>
    packetStatus(packet, docs, today).expiring.map((status) => ({ packet, status })));
}

/** Human-readable description of what a packet export contains — shown before the file is created. */
export function packetExportContents(packet: PaperworkPacket): { overview: boolean; proofs: number; json: boolean } {
  return { overview: true, proofs: packet.items.filter((i) => i.source.type === "income_confirmation").length, json: true };
}

/** Paid invoices inside [from, to] with totals per currency; CZK totals only for rows already in CZK. */
export function incomeRows(invoices: Invoice[], from: DayKey, to: DayKey) {
  const rows = invoices
    .filter((i) => i.paidOn && i.paidOn >= from && i.paidOn <= to)
    .sort((a, b) => a.paidOn!.localeCompare(b.paidOn!) || a.number.localeCompare(b.number));
  const totals: Record<string, number> = {};
  for (const row of rows) totals[row.currency] = (totals[row.currency] ?? 0) + row.amount;
  return { rows, totals };
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Printable income-confirmation page built from paid invoices; printed or saved as PDF through the browser dialog. */
export function incomeConfirmation(invoices: Invoice[], profile: PaperworkProfile, from: DayKey, to: DayKey, locale: Locale, contact?: { name?: string }): string {
  const cs = locale === "cs";
  const { rows, totals } = incomeRows(invoices, from, to);
  const money = (amount: number, currency: string) => new Intl.NumberFormat(cs ? "cs-CZ" : "en-GB", { style: "currency", currency }).format(amount);
  const L = (a: string, b: string) => (cs ? a : b);
  const address = profile.addresses[0];
  const lines = [
    `<!doctype html><html lang="${cs ? "cs" : "en"}"><head><meta charset="utf-8"><title>${escapeHtml(L("Potvrzení o příjmech", "Income confirmation"))}</title>`,
    `<style>body{font-family:-apple-system,'Segoe UI',sans-serif;max-width:720px;margin:40px auto;padding:0 20px;color:#111}h1{font-size:20px}table{width:100%;border-collapse:collapse;margin:24px 0}th,td{text-align:left;padding:8px 10px;border-bottom:1px solid #ddd;font-size:14px}tfoot td{font-weight:700}.meta{color:#444;font-size:13px;line-height:1.6}.foot{margin-top:48px;font-size:12px;color:#666}@media print{body{margin:0}}</style></head><body>`,
    `<h1>${escapeHtml(L("Potvrzení o příjmech", "Income confirmation"))}</h1>`,
    `<p class="meta">${escapeHtml(contact?.name ?? "")}${contact?.name ? "<br>" : ""}${profile.businessId ? `${escapeHtml(L("IČO", "Business ID"))}: ${escapeHtml(profile.businessId)}<br>` : ""}${profile.vatId ? `${escapeHtml(L("DIČ", "VAT ID"))}: ${escapeHtml(profile.vatId)}<br>` : ""}${address ? escapeHtml([address.street, address.city, address.zip].filter(Boolean).join(", ")) : ""}</p>`,
    `<p>${escapeHtml(L("Období", "Period"))}: ${escapeHtml(from)} – ${escapeHtml(to)}</p>`,
    `<table><thead><tr><th>${escapeHtml(L("Faktura", "Invoice"))}</th><th>${escapeHtml(L("Klient", "Client"))}</th><th>${escapeHtml(L("Uhrazeno", "Paid"))}</th><th>${escapeHtml(L("Částka", "Amount"))}</th></tr></thead><tbody>`,
    ...rows.map((r) => `<tr><td>${escapeHtml(r.number)}</td><td>${escapeHtml(r.client)}</td><td>${escapeHtml(r.paidOn!)}</td><td>${escapeHtml(money(r.amount, r.currency))}</td></tr>`),
    `</tbody><tfoot>${Object.entries(totals).map(([currency, amount]) => `<tr><td colspan="3">${escapeHtml(L("Celkem", "Total"))} ${currency}</td><td>${escapeHtml(money(amount, currency))}</td></tr>`).join("")}</tfoot></table>`,
    `<p class="foot">${escapeHtml(L("Vygenerováno z Personal OS, bez záruky. Hodnoty odpovídají uhrazeným fakturám v lokálním úložišti.", "Generated by Personal OS without warranty. Values reflect paid invoices in local storage."))} ${escapeHtml(dayKey())}</p>`,
    `</body></html>`,
  ];
  return lines.join("");
}

/** Checklist overview page bundled in a packet export: sources, state and validity. */
export function packetOverviewHtml(packet: PaperworkPacket, statuses: PacketStatus, locale: Locale): string {
  const cs = locale === "cs";
  const L = (a: string, b: string) => (cs ? a : b);
  const stateLabel = (s: PacketItemState) => ({ ready: L("Připraveno", "Ready"), expired: L("Prošlé", "Expired"), expiring: L("Brzy vyprší", "Expiring"), missing: L("Chybí", "Missing") })[s];
  const rows = statuses.items.map((s) => {
    const { item, expires, doc } = s;
    // Ready here still flags as expiring when the proof dies before the packet's target date.
    const state = s.state === "ready" && statuses.expiring.includes(s) ? "expiring" as const : s.state;
    const src = item.source.type === "document"
      ? `${L("Dokument", "Document")}${doc ? `: ${doc.title}${doc.number ? ` (${doc.number})` : ""}` : ""}`
      : item.source.type === "income_confirmation" ? L("Potvrzení o příjmech", "Income confirmation") : item.source.type === "tax_return" ? L("Daňové přiznání", "Tax return") : L("Ručně", "Manual");
    return `<tr><td>${escapeHtml(item.label)}</td><td>${escapeHtml(src)}</td><td>${escapeHtml(stateLabel(state))}</td><td>${escapeHtml(expires ?? "—")}</td></tr>`;
  }).join("");
  return `<!doctype html><html lang="${cs ? "cs" : "en"}"><head><meta charset="utf-8"><title>${escapeHtml(packet.title)}</title><style>body{font-family:-apple-system,'Segoe UI',sans-serif;max-width:720px;margin:40px auto;padding:0 20px;color:#111}table{width:100%;border-collapse:collapse;margin:24px 0}th,td{text-align:left;padding:8px 10px;border-bottom:1px solid #ddd;font-size:14px}</style></head><body><h1>${escapeHtml(packet.title)}</h1><p>${escapeHtml(L("Cílové datum", "Target date"))}: ${escapeHtml(packet.targetDate ?? "—")}</p><table><thead><tr><th>${escapeHtml(L("Doklad", "Proof"))}</th><th>${escapeHtml(L("Zdroj", "Source"))}</th><th>${escapeHtml(L("Stav", "State"))}</th><th>${escapeHtml(L("Platnost do", "Valid until"))}</th></tr></thead><tbody>${rows}</tbody></table></body></html>`;
}

/** A contact usable as the authority link on a submission — keeps the reference type-checkable at call sites. */
export function submissionContact(submission: PaperworkSubmission, people: Contact[]): Contact | undefined {
  return submission.contactId ? people.find((c) => c.id === submission.contactId) : undefined;
}
