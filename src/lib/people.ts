import { addDays, dayKey, diffDays } from "./dates";
import type { Contact, DayKey } from "./types";

export const CADENCES = [7, 14, 30, 90, 365] as const;
export const MAX_TOUCHES = 2000;
export const MAX_CONTACT_TEXT = 2000;

const BIRTHDAY = /^(?:(\d{4})-)?(\d{2})-(\d{2})$/;

/** `YYYY-MM-DD` or `MM-DD` naming a real day; 29 February is allowed without a year. */
export function isBirthday(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const m = BIRTHDAY.exec(value);
  if (!m) return false;
  const year = m[1] ? Number(m[1]) : 2000;
  const d = new Date(Date.UTC(year, Number(m[2]) - 1, Number(m[3])));
  return d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]) && (!m[1] || d.getUTCFullYear() === year);
}

const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

/** The next time the birthday comes round, today included; 29 February falls on the 28th in other years. */
export function nextBirthday(birthday: string, today: DayKey): { on: DayKey; inDays: number; turns?: number } | undefined {
  const m = BIRTHDAY.exec(birthday);
  if (!m || !isBirthday(birthday)) return undefined;
  const at = (y: number) => `${y}-${m[2]}-${m[2] === "02" && m[3] === "29" && !isLeap(y) ? "28" : m[3]}`;
  let year = Number(today.slice(0, 4));
  if (at(year) < today) year += 1;
  const on = at(year);
  const turns = m[1] ? year - Number(m[1]) : undefined;
  return { on, inDays: diffDays(on, today), ...(turns !== undefined && turns > 0 ? { turns } : {}) };
}

export const lastTouch = (c: Contact): DayKey | undefined => c.touches.reduce<DayKey | undefined>((max, t) => (!max || t.on > max ? t.on : max), undefined);

/** When to get in touch next: `every` days after the last touch, or after the contact was added. */
export function nextReachOut(c: Contact): DayKey | undefined {
  if (!c.every) return undefined;
  return addDays(lastTouch(c) ?? dayKey(new Date(c.createdAt)), c.every);
}

/** Contacts due today or overdue, most overdue first. */
export function dueToReachOut(contacts: Contact[], today: DayKey): { contact: Contact; due: DayKey; overdue: number }[] {
  return contacts
    .map((contact) => ({ contact, due: nextReachOut(contact) }))
    .filter((x): x is { contact: Contact; due: DayKey } => !!x.due && x.due <= today)
    .map((x) => ({ ...x, overdue: diffDays(today, x.due) }))
    .sort((a, b) => a.due.localeCompare(b.due) || a.contact.name.localeCompare(b.contact.name));
}

/** 1 right after a touch, ½ when the next one is due, 0 at twice the cadence. */
export function warmth(c: Contact, today: DayKey): number | undefined {
  if (!c.every) return undefined;
  const since = diffDays(today, lastTouch(c) ?? dayKey(new Date(c.createdAt)));
  return Math.min(1, Math.max(0, 1 - since / (2 * c.every)));
}

export function upcomingBirthdays(contacts: Contact[], today: DayKey, days: number) {
  return contacts
    .flatMap((contact) => {
      const next = contact.birthday ? nextBirthday(contact.birthday, today) : undefined;
      return next && next.inDays <= days ? [{ contact, ...next }] : [];
    })
    .sort((a, b) => a.inDays - b.inDays || a.contact.name.localeCompare(b.contact.name));
}

/** Touches per week over the last `weeks` weeks, oldest first; the last week ends today. */
export function touchesPerWeek(contacts: Contact[], today: DayKey, weeks: number): number[] {
  const counts = Array<number>(weeks).fill(0);
  for (const c of contacts)
    for (const t of c.touches) {
      const ago = diffDays(today, t.on);
      if (ago >= 0 && ago < weeks * 7) counts[weeks - 1 - Math.floor(ago / 7)] += 1;
    }
  return counts;
}

export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => [...w][0]?.toUpperCase()).join("");

export function avatarHue(name: string): number {
  let h = 7;
  for (const ch of name) h = (h * 33 + ch.charCodeAt(0)) % 360;
  return h;
}
