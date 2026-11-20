import { addDays, dayKey, diffDays, fromDayKey } from "./dates";
import type { DayKey, Locale } from "./types";

const tag = (locale: Locale) => (locale === "cs" ? "cs-CZ" : "en-GB");

const cache = new Map<string, Intl.DateTimeFormat>();
function fmt(locale: Locale, options: Intl.DateTimeFormatOptions) {
  const key = locale + JSON.stringify(options);
  let f = cache.get(key);
  if (!f) cache.set(key, (f = new Intl.DateTimeFormat(tag(locale), options)));
  return f;
}

export function formatLongDate(locale: Locale, d: Date = new Date()) {
  const s = fmt(locale, { weekday: "long", day: "numeric", month: "long" }).format(d);
  return s.charAt(0).toLocaleUpperCase(tag(locale)) + s.slice(1);
}

/** `listopad 2026` / `November 2026` for a `YYYY-MM` month. */
export function formatMonth(locale: Locale, month: string) {
  const s = fmt(locale, { month: "long", year: "numeric" }).format(fromDayKey(`${month}-01`));
  return s.charAt(0).toLocaleUpperCase(tag(locale)) + s.slice(1);
}

/** `lis` / `Nov` for a `YYYY-MM` month. */
export function formatMonthShort(locale: Locale, month: string) {
  return fmt(locale, { month: "short" }).format(fromDayKey(`${month}-01`));
}

/** `20. listopadu` / `20 November`. */
export function formatDayMonth(locale: Locale, key: DayKey) {
  return fmt(locale, { day: "numeric", month: "long" }).format(fromDayKey(key));
}

export function formatShortDay(locale: Locale, key: DayKey) {
  return fmt(locale, { day: "numeric", month: "short" }).format(fromDayKey(key));
}

export function formatWeekday(locale: Locale, key: DayKey, width: "short" | "narrow" | "long" = "short") {
  return fmt(locale, { weekday: width }).format(fromDayKey(key));
}

export function formatDue(locale: Locale, due: DayKey, today: DayKey = dayKey()): string {
  const d = diffDays(due, today);
  const rel = (cs: string, en: string) => (locale === "cs" ? cs : en);
  if (d === 0) return rel("Dnes", "Today");
  if (d === 1) return rel("Zítra", "Tomorrow");
  if (d === -1) return rel("Včera", "Yesterday");
  if (d > 1 && d < 7) {
    const s = fmt(locale, { weekday: "long" }).format(fromDayKey(due));
    return s.charAt(0).toLocaleUpperCase(tag(locale)) + s.slice(1);
  }
  const sameYear = due.slice(0, 4) === today.slice(0, 4);
  return fmt(locale, sameYear ? { day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" }).format(fromDayKey(due));
}

export function formatRelativeTime(locale: Locale, iso: string, now: Date = new Date()): string {
  const then = new Date(iso);
  const minutes = Math.round((now.getTime() - then.getTime()) / 60_000);
  const rtf = new Intl.RelativeTimeFormat(tag(locale), { numeric: "auto", style: "short" });
  if (minutes < 1) return locale === "cs" ? "právě teď" : "just now";
  if (minutes < 60) return rtf.format(-minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (hours < 24) return rtf.format(-hours, "hour");
  const days = diffDays(dayKey(now), dayKey(then));
  if (days < 7) return rtf.format(-days, "day");
  return fmt(locale, { day: "numeric", month: "short" }).format(then);
}

export function formatNumber(locale: Locale, n: number, options?: Intl.NumberFormatOptions) {
  return new Intl.NumberFormat(tag(locale), options).format(n);
}

/** Days of the week containing `today`, starting on `weekStartsOn`. */
export function weekDays(today: DayKey, weekStartsOn: 0 | 1): DayKey[] {
  const offset = (fromDayKey(today).getDay() - weekStartsOn + 7) % 7;
  const start = addDays(today, -offset);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}
