import { addDays, dayKey } from "./dates";
import { JOB_CURRENCIES, realJobDay } from "./jobs";
import type { Job, Locale, Offer, OfferExpense, OfferWork } from "./types";

export const MAX_OFFER_ITEMS = 200;
const MAX_MONEY = 100_000_000_000;
const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown, max = 2000): v is string => typeof v === "string" && v.length <= max && !v.includes("\0");
const filled = (v: unknown, max = 200): v is string => text(v, max) && !!v.trim();
const integer = (v: unknown, max: number): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0 && v <= max;
const timestamp = (v: unknown): v is string => typeof v === "string" && realJobDay(v.slice(0, 10)) && Number.isFinite(Date.parse(v));
const optional = (v: unknown, check: (v: unknown) => boolean) => v === undefined || check(v);
const money = (v: unknown): v is number => integer(v, MAX_MONEY);

function workItem(v: unknown): v is OfferWork {
  return obj(v) && filled(v.id, 100) && filled(v.title) && integer(v.minutes, 6_000_000) && v.minutes > 0 && integer(v.rateMinor, 100_000_000);
}
function expenseItem(v: unknown): v is OfferExpense {
  return obj(v) && filled(v.id, 100) && filled(v.title) && money(v.costMinor) && money(v.priceMinor);
}
function items<T extends { id: string }>(v: unknown, check: (v: unknown) => v is T): v is T[] {
  return Array.isArray(v) && v.length <= MAX_OFFER_ITEMS && v.every(check) && new Set(v.map((x) => x.id)).size === v.length;
}

/** Shared boundary for backups and store actions. Each stage carries exactly the evidence it needs. */
export function validOffer(v: unknown): v is Offer {
  if (!obj(v)) return false;
  const stage = v.status === "open" ? v.sentAt === undefined && v.decidedAt === undefined && v.decisionNote === undefined
    : v.status === "sent" ? timestamp(v.sentAt) && v.decidedAt === undefined && v.decisionNote === undefined
      : (v.status === "approved" || v.status === "declined") && timestamp(v.sentAt) && timestamp(v.decidedAt) && filled(v.decisionNote, 2000);
  return stage && filled(v.id, 100) && filled(v.title) && filled(v.client) && JOB_CURRENCIES.includes(v.currency as typeof JOB_CURRENCIES[number])
    && text(v.inquiry, 8000) && optional(v.source, (s) => text(s, 200)) && realJobDay(v.receivedOn) && text(v.scope, 8000)
    && items(v.work, workItem) && items(v.expenses, expenseItem) && (v.work as unknown[]).length + (v.expenses as unknown[]).length <= MAX_OFFER_ITEMS
    && integer(v.contingencyPercent, 100) && integer(v.discountPercent, 100) && optional(v.costRateMinor, (r) => integer(r, 100_000_000))
    && optional(v.validUntil, realJobDay) && optional(v.deliveryDays, (d) => integer(d, 3650))
    && (v.jobId === undefined || v.status === "approved" && filled(v.jobId, 100))
    && timestamp(v.createdAt) && timestamp(v.updatedAt);
}

/** "inquiry" until the first calculation line exists; sent offers past validity are "expired". */
export function offerStage(offer: Offer, today: string): "inquiry" | "draft" | "sent" | "expired" | "approved" | "declined" {
  if (offer.status === "open") return offer.work.length + offer.expenses.length ? "draft" : "inquiry";
  if (offer.status === "sent" && offer.validUntil && offer.validUntil < today) return "expired";
  return offer.status;
}

export function offerTotals(offer: Offer) {
  const buffer = (n: number) => Math.round(n * (100 + offer.contingencyPercent) / 100);
  const baseMinutes = offer.work.reduce((sum, w) => sum + w.minutes, 0);
  const plannedMinutes = buffer(baseMinutes);
  const workPriceMinor = buffer(offer.work.reduce((sum, w) => sum + Math.round(w.minutes * w.rateMinor / 60), 0));
  const expensePriceMinor = offer.expenses.reduce((sum, e) => sum + e.priceMinor, 0);
  const expenseCostMinor = offer.expenses.reduce((sum, e) => sum + e.costMinor, 0);
  const subtotalMinor = workPriceMinor + expensePriceMinor;
  const discountMinor = Math.round(subtotalMinor * offer.discountPercent / 100);
  const priceMinor = subtotalMinor - discountMinor;
  // Missing internal cost is unknown, never free labour.
  const costMinor = plannedMinutes > 0 && offer.costRateMinor === undefined ? undefined
    : Math.round(plannedMinutes * (offer.costRateMinor ?? 0) / 60) + expenseCostMinor;
  const marginMinor = costMinor === undefined ? undefined : priceMinor - costMinor;
  return { baseMinutes, plannedMinutes, workPriceMinor, expensePriceMinor, expenseCostMinor, subtotalMinor, discountMinor, priceMinor, costMinor, marginMinor,
    marginPercent: marginMinor === undefined || priceMinor === 0 ? undefined : marginMinor / priceMinor * 100,
    hourlyMinor: plannedMinutes ? Math.round(priceMinor / (plannedMinutes / 60)) : undefined };
}

/** The agreed scope a converted job keeps: the offer scope followed by every priced item. */
export const offerJobScope = (offer: Offer) => [offer.scope.trim(), "", ...offer.work.map((w) => `- ${w.title}`), ...offer.expenses.map((e) => `- ${e.title}`)].join("\n");

/** Only an offer that can later become a job may be sent: planned work, a scope that fits the job and a validity not yet past. */
export const canSendOffer = (offer: Offer, today = dayKey()) => {
  const q = offerTotals(offer);
  return offer.status === "open" && !!offer.scope.trim() && q.plannedMinutes > 0 && q.priceMinor > 0 && offerJobScope(offer).length <= 8000
    && (offer.validUntil === undefined || offer.validUntil >= today);
};

/** Client output is an explicit allowlist: no internal costs, rates, margin, buffer or inquiry notes. */
export function offerClientText(offer: Offer, locale: Locale): string {
  const cs = locale === "cs";
  const q = offerTotals(offer);
  const amount = (minor: number) => new Intl.NumberFormat(cs ? "cs-CZ" : "en-GB", { style: "currency", currency: offer.currency }).format(minor / 100);
  const hours = (minutes: number) => `${new Intl.NumberFormat(cs ? "cs-CZ" : "en-GB", { maximumFractionDigits: 2 }).format(minutes / 60)} h`;
  return [cs ? `Cenová nabídka: ${offer.title}` : `Offer: ${offer.title}`, offer.client, "",
    cs ? "Rozsah:" : "Scope:", offer.scope, "",
    cs ? "Položky:" : "Items:",
    ...offer.work.map((w) => `- ${w.title} (${hours(Math.round(w.minutes * (100 + offer.contingencyPercent) / 100))})`),
    ...offer.expenses.map((e) => `- ${e.title}`), "",
    ...(q.discountMinor ? [`${cs ? "Mezisoučet" : "Subtotal"}: ${amount(q.subtotalMinor)}`, `${cs ? "Sleva" : "Discount"} ${offer.discountPercent} %: −${amount(q.discountMinor)}`] : []),
    `${cs ? "Celková cena bez DPH" : "Total price excluding VAT"}: ${amount(q.priceMinor)}`,
    ...(offer.deliveryDays !== undefined ? [`${cs ? "Dodání" : "Delivery"}: ${offer.deliveryDays} ${cs ? "dní od schválení" : "days after approval"}`] : []),
    ...(offer.validUntil ? [`${cs ? "Platnost nabídky do" : "Valid until"}: ${offer.validUntil}`] : []),
    "", cs ? "Nabídka není faktura ani daňový doklad." : "This offer is not an invoice or tax document."].join("\n");
}

/** An approved offer becomes a fixed-price job whose immutable baseline is the accepted calculation. */
export function offerToJob(offer: Offer, today: string): Pick<Job, "title" | "client" | "currency" | "baselinePriceMinor" | "baselineMinutes" | "baselineScope"> & Partial<Pick<Job, "baselineDue" | "costRateMinor" | "directCostMinor">> | undefined {
  const q = offerTotals(offer);
  const baselineScope = offerJobScope(offer);
  if (offer.status !== "approved" || offer.jobId || q.plannedMinutes <= 0 || baselineScope.length > 8000) return;
  const approvedOn = offer.decidedAt ? dayKey(new Date(offer.decidedAt)) : today;
  return { title: offer.title, client: offer.client, currency: offer.currency, baselinePriceMinor: q.priceMinor, baselineMinutes: q.plannedMinutes,
    baselineScope, directCostMinor: q.expenseCostMinor,
    ...(offer.costRateMinor === undefined ? {} : { costRateMinor: offer.costRateMinor }),
    ...(offer.deliveryDays === undefined ? {} : { baselineDue: addDays(approvedOn, offer.deliveryDays) }) };
}
