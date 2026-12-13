/** Pure reader for subscribed iCalendar feeds (RFC 5545): parses VEVENTs and expands their recurrences for a time window. */
import { normalizeUrl } from "./sites";

export interface FeedEvent {
  uid: string;
  title: string;
  location?: string;
  /** Epoch ms; an all-day event starts at local midnight. */
  start: number;
  end: number;
  allDay: boolean;
  transparent?: boolean;
}

interface Wall { y: number; m: number; d: number; h: number; mi: number; s: number }
interface Stamp { wall: Wall; date: boolean; zone?: string }
interface Rule { freq: "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY"; interval: number; count?: number; until?: Stamp; byDay: { n: number; dow: number }[]; byMonthDay: number[]; byMonth: number[]; bySetPos: number[] }

export interface ParsedEvent {
  uid: string;
  title: string;
  location?: string;
  start: Stamp;
  /** Length in ms, or whole days for all-day events. */
  ms: number;
  days: number;
  rule?: Rule;
  exdates: Stamp[];
  recurrenceId?: Stamp;
  cancelled: boolean;
  transparent?: boolean;
}

/** Feeds larger than this are refused before parsing. */
export const MAX_FEED_BYTES = 5_000_000;
const MAX_EVENTS = 20_000;
const MAX_STEPS = 20_000;
const DOW = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

/** A public http(s) feed address, with `webcal://` read as https; undefined for anything else. */
export const feedUrl = (input: string) => normalizeUrl(input.trim().replace(/^webcals?:\/\//i, "https://"));

export const isCalendarText = (text: string) => /^\uFEFF?\s*BEGIN:VCALENDAR/i.test(text);

const unescape = (v: string) => v.replace(/\\([\\;,nN])/g, (_, c: string) => (c === "n" || c === "N" ? "\n" : c));

function stamp(value: string, params: Record<string, string>): Stamp | undefined {
  const m = value.trim().match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/);
  if (!m) return;
  const wall = { y: +m[1], m: +m[2], d: +m[3], h: +(m[4] ?? 0), mi: +(m[5] ?? 0), s: +(m[6] ?? 0) };
  if (wall.m < 1 || wall.m > 12 || wall.d < 1 || wall.d > 31 || wall.h > 23 || wall.mi > 59 || wall.s > 60) return;
  const date = !m[4] || params.VALUE === "DATE";
  return { wall, date, zone: m[7] ? "UTC" : params.TZID?.replace(/^"|"$/g, "") };
}

function duration(value: string): number | undefined {
  const m = value.trim().match(/^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/);
  if (!m) return;
  const ms = ((+(m[2] ?? 0) * 7 + +(m[3] ?? 0)) * 86_400 + +(m[4] ?? 0) * 3600 + +(m[5] ?? 0) * 60 + +(m[6] ?? 0)) * 1000;
  return m[1] === "-" ? 0 : ms;
}

function rule(value: string): Rule | undefined {
  const parts = Object.fromEntries(value.split(";").map((p) => p.split("=") as [string, string]).map(([k, v]) => [k?.toUpperCase(), v ?? ""]));
  const freq = parts.FREQ?.toUpperCase();
  if (freq !== "DAILY" && freq !== "WEEKLY" && freq !== "MONTHLY" && freq !== "YEARLY") return;
  const ints = (v?: string) => (v ? v.split(",").map(Number).filter((n) => Number.isInteger(n) && n !== 0) : []);
  const byDay = (parts.BYDAY ? parts.BYDAY.split(",") : []).flatMap((d) => {
    const m = d.trim().toUpperCase().match(/^([+-]?\d{1,2})?(SU|MO|TU|WE|TH|FR|SA)$/);
    return m ? [{ n: m[1] ? +m[1] : 0, dow: DOW.indexOf(m[2]) }] : [];
  });
  const interval = Math.max(1, Math.min(1000, Number(parts.INTERVAL) || 1));
  const count = parts.COUNT ? Math.max(0, Number(parts.COUNT) || 0) : undefined;
  return { freq, interval, count, until: parts.UNTIL ? stamp(parts.UNTIL, {}) : undefined, byDay, byMonthDay: ints(parts.BYMONTHDAY), byMonth: ints(parts.BYMONTH), bySetPos: ints(parts.BYSETPOS) };
}

/** Parses the VEVENTs of a feed; malformed events are skipped rather than failing the whole calendar. */
export function parseFeed(text: string): ParsedEvent[] {
  const lines = text.replace(/\r\n?/g, "\n").replace(/\n[ \t]/g, "").split("\n");
  const events: ParsedEvent[] = [];
  let current: Record<string, { value: string; params: Record<string, string> }[]> | undefined;
  let depth = 0;
  for (const line of lines) {
    const colon = line.search(/:(?=(?:[^"]*"[^"]*")*[^"]*$)/);
    if (colon < 0) continue;
    const [name, ...rawParams] = line.slice(0, colon).split(";");
    const key = name.toUpperCase();
    const value = line.slice(colon + 1);
    if (key === "BEGIN") {
      if (value.toUpperCase() === "VEVENT" && !current) { current = {}; depth = 0; } else if (current) depth++;
      continue;
    }
    if (key === "END") {
      if (current && depth > 0) { depth--; continue; }
      if (current && value.toUpperCase() === "VEVENT") {
        const event = toEvent(current);
        if (event) events.push(event);
        current = undefined;
        if (events.length >= MAX_EVENTS) break;
      }
      continue;
    }
    if (!current || depth > 0) continue;
    const params = Object.fromEntries(rawParams.map((p) => { const i = p.indexOf("="); return [p.slice(0, i).toUpperCase(), p.slice(i + 1)]; }));
    (current[key] ??= []).push({ value, params });
  }
  return events;
}

function toEvent(props: Record<string, { value: string; params: Record<string, string> }[]>): ParsedEvent | undefined {
  const one = (k: string) => props[k]?.[0];
  const dtstart = one("DTSTART");
  const start = dtstart && stamp(dtstart.value, dtstart.params);
  if (!start) return;
  const end = one("DTEND") && stamp(one("DTEND")!.value, one("DTEND")!.params);
  const dur = one("DURATION") && duration(one("DURATION")!.value);
  let ms = 0;
  let days = start.date ? 1 : 0;
  if (start.date) {
    if (end) days = Math.max(1, Math.round((Date.UTC(end.wall.y, end.wall.m - 1, end.wall.d) - Date.UTC(start.wall.y, start.wall.m - 1, start.wall.d)) / 86_400_000));
    else if (dur) days = Math.max(1, Math.round(dur / 86_400_000));
  } else if (end) ms = Math.max(0, instant(end) - instant(start));
  else if (dur !== undefined) ms = dur;
  const rrule = one("RRULE");
  const recurrenceId = one("RECURRENCE-ID");
  return {
    uid: unescape(one("UID")?.value ?? "") || `${start.wall.y}${start.wall.m}${start.wall.d}${start.wall.h}${start.wall.mi}:${one("SUMMARY")?.value ?? ""}`,
    title: unescape(one("SUMMARY")?.value ?? "").trim(),
    location: unescape(one("LOCATION")?.value ?? "").trim() || undefined,
    start,
    ms,
    days,
    rule: rrule ? rule(rrule.value) : undefined,
    exdates: (props.EXDATE ?? []).flatMap((p) => p.value.split(",").flatMap((v) => stamp(v, p.params) ?? [])),
    recurrenceId: recurrenceId ? stamp(recurrenceId.value, recurrenceId.params) : undefined,
    cancelled: one("STATUS")?.value.trim().toUpperCase() === "CANCELLED",
    ...(one("TRANSP")?.value.trim().toUpperCase() === "TRANSPARENT" ? { transparent: true } : {}),
  };
}

const formats = new Map<string, Intl.DateTimeFormat | null>();
function format(zone: string): Intl.DateTimeFormat | null {
  if (!formats.has(zone)) {
    try {
      formats.set(zone, new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" }));
    } catch {
      formats.set(zone, null);
    }
  }
  return formats.get(zone)!;
}

/** Explicit timestamps use the earlier copy of a fold and the offset before a gap (RFC 5545 §3.3.5). */
function resolveStamp({ wall: w, date, zone }: Stamp): { ms: number; gap?: boolean } {
  if (date) return { ms: new Date(w.y, w.m - 1, w.d).getTime() };
  const guess = Date.UTC(w.y, w.m - 1, w.d, w.h, w.mi, w.s);
  if (zone === "UTC") return { ms: guess };
  // shortcut: unknown zone names (e.g. Outlook's Windows names) read as floating time; map them if such feeds show up.
  const f = zone ? format(zone) : null;
  if (!f) {
    const local = new Date(w.y, w.m - 1, w.d, w.h, w.mi, w.s);
    return { ms: local.getTime(), gap: local.getTime() - local.getTimezoneOffset() * 60_000 !== guess };
  }
  const offset = (t: number) => {
    const p = Object.fromEntries(f.formatToParts(t).map((x) => [x.type, Number(x.value)]));
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - t;
  };
  // Try the pre-transition offset first. If neither candidate round-trips,
  // the clock skipped this wall time. The size of the jump need not be an hour.
  const before = offset(guess - 86_400_000);
  const first = guess - before;
  const actual = offset(first);
  if (actual === before) return { ms: first };
  const other = guess - actual;
  return offset(other) === actual ? { ms: other } : { ms: first, gap: true };
}

const instant = (stamp: Stamp) => resolveStamp(stamp).ms;
const sameDay = (a: Wall, b: Wall) => a.y === b.y && a.m === b.m && a.d === b.d;
const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const weekday = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d)).getUTCDay();
const shiftDay = (y: number, m: number, d: number, n: number) => { const t = new Date(Date.UTC(y, m - 1, d + n)); return [t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()] as const; };

/** Candidate days of one month of a MONTHLY or YEARLY rule, sorted; BYMONTHDAY and BYDAY together keep only days matching both. */
function monthDays(y: number, m: number, r: Rule, startDay: number): number[] {
  const last = daysIn(y, m);
  const byMonthDay = r.byMonthDay.map((d) => (d > 0 ? d : last + d + 1)).filter((d) => d >= 1 && d <= last);
  const byDay: number[] = [];
  for (const { n, dow } of r.byDay) {
    const all = Array.from({ length: last }, (_, i) => i + 1).filter((d) => weekday(y, m, d) === dow);
    if (n === 0) byDay.push(...all);
    else { const pick = n > 0 ? all[n - 1] : all[all.length + n]; if (pick) byDay.push(pick); }
  }
  let days: number[];
  if (r.byMonthDay.length && r.byDay.length) days = byMonthDay.filter((d) => byDay.includes(d));
  else if (r.byMonthDay.length) days = byMonthDay;
  else if (r.byDay.length) days = byDay;
  else days = startDay <= last ? [startDay] : [];
  return [...new Set(days)].sort((a, b) => a - b);
}

/** Wall-clock start dates of a recurring event, in order, until the rule ends or `toMs` passes. */
function* recurrences(e: ParsedEvent, toMs: number): Generator<{ wall: Wall; start: number }> {
  const r = e.rule!;
  const s = e.start.wall;
  const first = instant(e.start);
  const untilMs = r.until ? instant(r.until.date && !e.start.date ? { ...r.until, wall: { ...r.until.wall, h: 23, mi: 59, s: 59 }, date: false, zone: e.start.zone } : r.until) : Infinity;
  let emitted = 0;
  const at = (y: number, m: number, d: number): Wall => ({ ...s, y, m, d });
  for (let step = 0; step < MAX_STEPS; step++) {
    let batch: Wall[];
    if (r.freq === "DAILY") {
      const [y, m, d] = shiftDay(s.y, s.m, s.d, step * r.interval);
      batch = [at(y, m, d)];
    } else if (r.freq === "WEEKLY") {
      const back = (weekday(s.y, s.m, s.d) + 6) % 7; // weeks start on Monday (WKST default)
      const [y, m, d] = shiftDay(s.y, s.m, s.d, step * 7 * r.interval - back);
      const dows = r.byDay.length ? r.byDay.map((x) => (x.dow + 6) % 7) : [back];
      batch = [...new Set(dows)].sort((a, b) => a - b).map((offset) => at(...shiftDay(y, m, d, offset)));
    } else {
      const months = r.freq === "MONTHLY" ? [((s.m - 1 + step * r.interval) % 12) + 1] : (r.byMonth.length ? [...r.byMonth].sort((a, b) => a - b) : [s.m]);
      const y = r.freq === "MONTHLY" ? s.y + Math.floor((s.m - 1 + step * r.interval) / 12) : s.y + step * r.interval;
      batch = months.flatMap((m) => monthDays(y, m, r, s.d).map((d) => at(y, m, d)));
    }
    // BYMONTH limits finer frequencies; BYDAY and BYMONTHDAY limit DAILY; BYSETPOS picks from the whole period's set.
    if (r.byMonth.length && r.freq !== "YEARLY") batch = batch.filter((w) => r.byMonth.includes(w.m));
    if (r.freq === "DAILY" && r.byDay.length) batch = batch.filter((w) => r.byDay.some((x) => x.dow === weekday(w.y, w.m, w.d)));
    if (r.freq === "DAILY" && r.byMonthDay.length) batch = batch.filter((w) => r.byMonthDay.some((d) => (d > 0 ? d : daysIn(w.y, w.m) + d + 1) === w.d));
    if (r.bySetPos.length && r.freq !== "DAILY") { const all = batch; batch = r.bySetPos.map((p) => (p > 0 ? all[p - 1] : all[all.length + p])).filter((w): w is Wall => w !== undefined).sort((a, b) => a.y - b.y || a.m - b.m || a.d - b.d); }
    for (const wall of batch) {
      const { ms: start, gap } = resolveStamp({ ...e.start, wall });
      if (start < first) continue;
      if (start > untilMs || (r.count !== undefined && emitted >= r.count) || start >= toMs) return;
      // Only RRULE-generated gaps are omitted, before counting. DTSTART is explicit (§3.3.10).
      if (gap && !sameDay(wall, s)) continue;
      emitted++;
      yield { wall, start };
    }
  }
}

/** Occurrences overlapping [fromMs, toMs), sorted by start. Moved or cancelled instances (RECURRENCE-ID) replace the ones the rule would make. */
export function occurrences(events: ParsedEvent[], fromMs: number, toMs: number): FeedEvent[] {
  const overrides = new Map<string, Stamp[]>();
  for (const e of events) if (e.recurrenceId) overrides.set(e.uid, [...(overrides.get(e.uid) ?? []), e.recurrenceId]);
  const out: FeedEvent[] = [];
  const push = (e: ParsedEvent, wall: Wall, start: number) => {
    const end = e.start.date ? new Date(wall.y, wall.m - 1, wall.d + e.days).getTime() : start + e.ms;
    if (start < toMs && (end > fromMs || (end === start && start >= fromMs))) out.push({ uid: e.uid, title: e.title, location: e.location, start, end, allDay: e.start.date, ...(e.transparent ? { transparent: true } : {}) });
  };
  for (const e of events) {
    if (e.cancelled) continue;
    if (!e.rule || e.recurrenceId) { push(e, e.start.wall, instant(e.start)); continue; }
    const skip = [...e.exdates, ...(overrides.get(e.uid) ?? [])];
    for (const { wall, start } of recurrences(e, toMs)) {
      if (skip.some((x) => x.date || e.start.date ? sameDay(x.wall, wall) : instant(x) === start)) continue;
      push(e, wall, start);
    }
  }
  return out.sort((a, b) => a.start - b.start || a.end - b.end);
}
