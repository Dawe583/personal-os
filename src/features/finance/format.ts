import type { Locale } from "@/lib/types";

const tag = (locale: Locale) => (locale === "cs" ? "cs-CZ" : "en-GB");

const cache = new Map<string, Intl.NumberFormat>();
function nf(locale: Locale, options: Intl.NumberFormatOptions): Intl.NumberFormat {
  const key = locale + JSON.stringify(options);
  let f = cache.get(key);
  if (!f) cache.set(key, (f = new Intl.NumberFormat(tag(locale), options)));
  return f;
}

/** Decimals that keep a price readable at its magnitude: 7,175.83 · 42.531 · 0.0818. */
export function priceDecimals(value: number): number {
  const v = Math.abs(value);
  return v >= 10 || v === 0 ? 2 : v >= 1 ? 3 : v >= 0.01 ? 4 : 6;
}

export function formatPrice(locale: Locale, value: number, decimals = priceDecimals(value)): string {
  return nf(locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(value);
}

/** Signed change in the same decimals as its price. */
export function formatChange(locale: Locale, change: number, price: number): string {
  const decimals = priceDecimals(price);
  return nf(locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals, signDisplay: "exceptZero" }).format(change);
}

/** An amount of money. Falls back to a plain number when the holdings mix currencies. */
export function formatMoney(locale: Locale, value: number, currency: string | null, signed = false): string {
  const digits = Math.abs(value) >= 100_000 ? 0 : 2;
  const base: Intl.NumberFormatOptions = { minimumFractionDigits: digits, maximumFractionDigits: digits, signDisplay: signed ? "exceptZero" : "auto" };
  try {
    return nf(locale, currency ? { ...base, style: "currency", currency, currencyDisplay: "narrowSymbol" } : base).format(value);
  } catch {
    return nf(locale, base).format(value);
  }
}

/** A held quantity: whole shares stay whole, fractions keep up to six decimals. */
export function formatQuantity(locale: Locale, value: number): string {
  return nf(locale, { maximumFractionDigits: 6 }).format(value);
}

export function formatPercent(locale: Locale, percent: number, signed = true): string {
  return nf(locale, { style: "percent", minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: signed ? "exceptZero" : "auto" }).format(percent / 100);
}

export function formatPlain(locale: Locale, value: number): string {
  return nf(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value);
}

export function formatVolume(locale: Locale, value: number): string {
  return nf(locale, { notation: "compact", maximumFractionDigits: value >= 100 ? 1 : 2 }).format(value);
}

const dates = new Map<string, Intl.DateTimeFormat>();
function df(locale: Locale, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = locale + JSON.stringify(options);
  let f = dates.get(key);
  if (!f) dates.set(key, (f = new Intl.DateTimeFormat(tag(locale), options)));
  return f;
}

/** Daily and weekly bars are dates (kept in UTC so the date never shifts); intraday bars are local times. */
export function formatBarTime(locale: Locale, unixSeconds: number, daily: boolean): string {
  return daily ? df(locale, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(unixSeconds * 1000) : df(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(unixSeconds * 1000);
}

/** `14:32:05` today, `19 Nov 14:32` otherwise. */
export function formatAsOf(locale: Locale, iso: string, now: number = Date.now()): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  const sameDay = new Date(ms).toDateString() === new Date(now).toDateString();
  return sameDay ? df(locale, { hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(ms) : df(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(ms);
}

export function tickLabel(locale: Locale, unixSeconds: number, type: "year" | "month" | "day" | "time", daily: boolean): string {
  const zone = daily ? { timeZone: "UTC" } : {};
  const ms = unixSeconds * 1000;
  if (type === "year") return df(locale, { year: "numeric", ...zone }).format(ms);
  if (type === "month") return df(locale, { month: "short", ...zone }).format(ms);
  if (type === "day") return df(locale, { day: "numeric", month: "short", ...zone }).format(ms);
  return df(locale, { hour: "2-digit", minute: "2-digit" }).format(ms);
}

export const localeTag = tag;
