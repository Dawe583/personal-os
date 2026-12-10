import type { ID, Locale, Offer } from "./types";

export interface ServicePackage {
  id: ID;
  name: string;
  description: string;
  currency: string;
  priceMinor: number;
  deliveryDays: number;
  scope: string;
  /** Optional internal minimum price. It is never included in client-facing text. */
  priceFloorMinor?: number;
  /** Reusable delivery steps; absent on packages saved before playbooks were added. */
  deliveryChecklist?: string[];
  /** Internal evidence to capture during delivery; never copied to a client message. */
  evidenceTemplate?: string;
  sourceOfferIds: ID[];
  createdAt: string;
  updatedAt: string;
}

const text = (value: unknown, max: number) => typeof value === "string" && value.length <= max && !value.includes("\0");
const money = (value: unknown) => typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= 100_000_000_000;
const dayCount = (value: unknown) => typeof value === "number" && Number.isSafeInteger(value) && value >= 1 && value <= 3650;
const timestamp = (value: unknown) => typeof value === "string" && Number.isFinite(Date.parse(value));

export function validServicePackage(value: unknown): value is ServicePackage {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const item = value as Partial<ServicePackage>;
  return text(item.id, 100) && text(item.name, 200) && !!item.name?.trim() && text(item.description, 2000)
    && text(item.currency, 3) && money(item.priceMinor) && dayCount(item.deliveryDays) && text(item.scope, 8000)
    && (item.priceFloorMinor === undefined || (money(item.priceFloorMinor) && item.priceFloorMinor <= (item.priceMinor ?? -1)))
    && (item.deliveryChecklist === undefined || (Array.isArray(item.deliveryChecklist) && item.deliveryChecklist.length <= 50 && item.deliveryChecklist.every((step) => text(step, 300) && !!step.trim())))
    && (item.evidenceTemplate === undefined || text(item.evidenceTemplate, 4000))
    && Array.isArray(item.sourceOfferIds) && item.sourceOfferIds.length <= 50 && item.sourceOfferIds.every((id) => text(id, 100))
    && timestamp(item.createdAt) && timestamp(item.updatedAt);
}

export function packageFromOffers(offers: Offer[], name: string, description: string, deliveryDays: number): Omit<ServicePackage, "id" | "createdAt" | "updatedAt"> | undefined {
  const candidates = offers.filter((offer) => offer.status === "approved" && offer.work.length > 0);
  if (!candidates.length) return;
  const currency = candidates[0].currency;
  const sameCurrency = candidates.filter((offer) => offer.currency === currency);
  const work = new Map<string, { minutes: number; rateMinor: number }>();
  for (const offer of sameCurrency) for (const item of offer.work) {
    const current = work.get(item.title.trim().toLowerCase());
    work.set(item.title.trim().toLowerCase(), { minutes: (current?.minutes ?? 0) + item.minutes, rateMinor: current?.rateMinor ?? item.rateMinor });
  }
  const items = [...work.values()];
  const priceMinor = Math.round(items.reduce((sum, item) => sum + (item.minutes / sameCurrency.length) * item.rateMinor / 60, 0));
  return { name: name.trim(), description: description.trim(), currency, priceMinor, deliveryDays, scope: items.map((item, index) => `- ${[...work.keys()][index]}`).join("\n"), sourceOfferIds: sameCurrency.map((offer) => offer.id) };
}

/** Plain-text catalog entry of one package, ready to paste into a client message. */
export function packageClientText(pkg: ServicePackage, locale: Locale): string {
  const cs = locale === "cs";
  const amount = new Intl.NumberFormat(cs ? "cs-CZ" : "en-GB", { style: "currency", currency: pkg.currency }).format(pkg.priceMinor / 100);
  return [
    `${pkg.name} — ${amount}`,
    "",
    ...(pkg.description ? [pkg.description, ""] : []),
    cs ? "Co dostaneš:" : "What you get:",
    pkg.scope,
    ...(pkg.deliveryChecklist?.length ? ["", cs ? "Postup dodání:" : "Delivery steps:", ...pkg.deliveryChecklist.map((step) => `- ${step}`)] : []),
    "",
    `${cs ? "Dodání" : "Delivery"}: ${pkg.deliveryDays} ${cs ? "dní" : "days"}`,
    `${cs ? "Cena bez DPH" : "Price excluding VAT"}: ${amount}`,
    "",
    cs ? "Cenová nabídka není faktura ani daňový doklad." : "This quote is not an invoice or tax document.",
  ].join("\n");
}
