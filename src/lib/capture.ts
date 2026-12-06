import { addDays, addMonthsClamped, diffDays, weekdayOf } from "./dates";
import type { DayKey, Priority, Project, Recurrence } from "./types";

/** What natural-language capture read from a line like `Pay rent every month 1.12. !! #home`. */
export interface ParsedCapture {
  title: string;
  priority: Priority;
  due?: DayKey;
  /** `HH:MM`; a time without a date means today. */
  time?: string;
  tags: string[];
  recurrence: Recurrence;
}

/** Folds case and diacritics so `Zítra`, `zitra` and `ZÍTRA` read the same. */
function fold(word: string): string {
  return word.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase().replace(/[.,;:]+$/, "");
}

/** Lookup tables without a prototype, so words like `constructor` are never read as dates. */
const table = <T>(entries: Record<string, T>): Record<string, T> => Object.assign(Object.create(null), entries);

/** Weekday names as `Date.getDay()` numbers. Short Czech forms (po, st, ne) are left out: they are common words. */
const WEEKDAYS = table<number>({
  sunday: 0, monday: 1, mon: 1, tuesday: 2, tue: 2, tues: 2, wednesday: 3, wed: 3, thursday: 4, thu: 4, thurs: 4, friday: 5, fri: 5, saturday: 6,
  nedele: 0, nedeli: 0, pondeli: 1, utery: 2, streda: 3, stredu: 3, ctvrtek: 4, patek: 5, sobota: 6, sobotu: 6,
});

const RELATIVE = table<number>({ today: 0, dnes: 0, tonight: 0, tomorrow: 1, zitra: 1, pozitri: 2 });

const UNITS = table<"day" | "week" | "month">({
  day: "day", days: "day", den: "day", dny: "day", dni: "day", dnu: "day",
  week: "week", weeks: "week", tyden: "week", tydny: "week", tydnu: "week",
  month: "month", months: "month", mesic: "month", mesice: "month", mesicu: "month",
});

const NUMBERS = table<number>({ a: 1, an: 1, one: 1, two: 2, three: 3, jeden: 1, dva: 2, dve: 2, tri: 3, ctyri: 4, pet: 5 });

const RECURRENCE_WORDS = table<Recurrence>({
  daily: "daily", denne: "daily", weekly: "weekly", tydne: "weekly", monthly: "monthly", mesicne: "monthly", weekdays: "weekdays",
});

/** `every day`, `každý týden`, `každé pondělí` … the second word, folded, as a rhythm or a weekday. */
const EVERY = new Set(["every", "kazdy", "kazde", "kazdou"]);
const EVERY_UNIT = table<Recurrence>({
  day: "daily", den: "daily", week: "weekly", tyden: "weekly", month: "monthly", mesic: "monthly", weekday: "weekdays", workday: "weekdays",
});

/** Next given weekday strictly after `today`. */
function nextWeekday(today: DayKey, weekday: number): DayKey {
  const ahead = (weekday - weekdayOf(today) + 7) % 7 || 7;
  return addDays(today, ahead);
}

function shift(today: DayKey, n: number, unit: "day" | "week" | "month"): DayKey {
  return unit === "month" ? addMonthsClamped(today, n) : addDays(today, unit === "week" ? n * 7 : n);
}

const dayKeyOf = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

function exists(y: number, m: number, d: number): boolean {
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}

/** `15.12.`, `15. 12.`, `15.12.2026` (day first) or `2026-12-15`; without a year, the next time that day comes. */
function explicitDate(word: string, today: DayKey): DayKey | undefined {
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(word);
  if (iso) {
    const [y, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
    return exists(y, m, d) ? dayKeyOf(y, m, d) : undefined;
  }
  const dm = /^(\d{1,2})\.(\d{1,2})\.(\d{4})?$/.exec(word);
  if (!dm) return undefined;
  const [d, m] = [Number(dm[1]), Number(dm[2])];
  if (dm[3]) return exists(Number(dm[3]), m, d) ? dayKeyOf(Number(dm[3]), m, d) : undefined;
  // 29.2. can be up to eight years away.
  for (let y = Number(today.slice(0, 4)); y <= Number(today.slice(0, 4)) + 8; y++) {
    if (exists(y, m, d) && diffDays(dayKeyOf(y, m, d), today) >= 0) return dayKeyOf(y, m, d);
  }
  return undefined;
}

/** `14:00`, `9:30`, `3pm`, `11:15am` as `HH:MM`. */
function clock(word: string): string | undefined {
  const pad = (h: number, m: number) => `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  const h24 = /^(\d{1,2}):(\d{2})$/.exec(word);
  if (h24) return Number(h24[1]) < 24 && Number(h24[2]) < 60 ? pad(Number(h24[1]), Number(h24[2])) : undefined;
  const h12 = /^(\d{1,2})(?::(\d{2}))?(am|pm)$/.exec(word);
  if (!h12) return undefined;
  const [h, m] = [Number(h12[1]), Number(h12[2] ?? 0)];
  if (h < 1 || h > 12 || m > 59) return undefined;
  return pad((h % 12) + (h12[3] === "pm" ? 12 : 0), m);
}

const AT = new Set(["at", "v", "ve", "o", "od"]);

interface Phrase {
  words: number;
  due?: DayKey;
  time?: string;
  /** The due only follows from a weekday rhythm (`every monday`) and gives way to an explicit date. */
  soft?: boolean;
  recurrence?: Recurrence;
}

/** Reads a date or rhythm phrase that ends `words` (already folded), longest first. */
function trailingPhrase(words: string[], raw: string[], today: DayKey): Phrase | undefined {
  const n = words.length;
  const at = (back: number) => words[n - back];
  const last = at(1);
  if (last === undefined) return undefined;

  // Three words: "day after tomorrow", "in 3 days", "za 2 týdny", "every working day".
  if (n >= 3) {
    if (at(3) === "day" && at(2) === "after" && last === "tomorrow") return { words: 3, due: addDays(today, 2) };
    if ((at(3) === "in" || at(3) === "za") && UNITS[last]) {
      const count = /^\d{1,3}$/.test(at(2)) ? Number(at(2)) : NUMBERS[at(2)];
      if (count) return { words: 3, due: shift(today, count, UNITS[last]) };
    }
    if (AT.has(at(3)) && (last === "am" || last === "pm") && clock(`${at(2)}${last}`)) return { words: 3, time: clock(`${at(2)}${last}`) };
    if (EVERY.has(at(3)) && (at(2) === "working" || at(2) === "pracovni") && (last === "day" || last === "den")) return { words: 3, recurrence: "weekdays" };
  }

  if (n >= 2) {
    const prev = at(2);
    if (AT.has(prev) && clock(last)) return { words: 2, time: clock(last) };
    if ((last === "am" || last === "pm") && clock(`${prev}${last}`)) return { words: 2, time: clock(`${prev}${last}`) };
    if (EVERY.has(prev)) {
      if (EVERY_UNIT[last]) return { words: 2, recurrence: EVERY_UNIT[last] };
      if (last in WEEKDAYS) return { words: 2, recurrence: "weekly", due: nextWeekday(today, WEEKDAYS[last]), soft: true };
    }
    if ((prev === "pracovni" && last === "dny") || (prev === "work" && last === "days")) return { words: 2, recurrence: "weekdays" };
    if ((prev === "in" || prev === "za") && UNITS[last]) return { words: 2, due: shift(today, 1, UNITS[last]) };
    if ((prev === "next" || prev === "pristi") && UNITS[last] && UNITS[last] !== "day") return { words: 2, due: shift(today, 1, UNITS[last]) };
    if ((prev === "next" || prev === "pristi" || prev === "on" || prev === "v" || prev === "ve") && last in WEEKDAYS) {
      return { words: 2, due: nextWeekday(today, WEEKDAYS[last]) };
    }
    // "15. 12." typed with a space.
    const joined = explicitDate(`${raw[n - 2]}${raw[n - 1]}`, today);
    if (/^\d{1,2}\.$/.test(raw[n - 2]) && joined) return { words: 2, due: joined };
    if ((prev === "on" || prev === "by" || prev === "do") && explicitDate(raw[n - 1], today)) return { words: 2, due: explicitDate(raw[n - 1], today) };
  }

  if (clock(last)) return { words: 1, time: clock(last) };
  if (last in RELATIVE) return { words: 1, due: addDays(today, RELATIVE[last]) };
  if (last in WEEKDAYS) return { words: 1, due: nextWeekday(today, WEEKDAYS[last]) };
  if (RECURRENCE_WORDS[last]) return { words: 1, recurrence: RECURRENCE_WORDS[last] };
  const date = explicitDate(raw[n - 1], today);
  if (date) return { words: 1, due: date };
  return undefined;
}

/**
 * Reads natural-language capture in Czech and English. `!p1`-`!p3` (or `!`, `!!`, `!!!`) set the priority with p1 the
 * highest and `#tag` collects tags anywhere in the line. At the end of the line, up to one date (`tomorrow`, `pátek`,
 * `next week`, `za 3 dny`, `15.12.`), one time (`14:00`, `v 9:30`, `at 3pm`) and one rhythm (`every week`, `denně`, `každé pondělí`) are read in either order.
 * A timed or repeating task without a date starts on `fallbackDue` (today unless the capture was opened for another day).
 * The rest is the title; a phrase is never read when it is the whole title.
 */
export function parseCapture(text: string, today: DayKey, fallbackDue: DayKey = today): ParsedCapture {
  let priority: Priority = 0;
  const tags: string[] = [];
  const raw = text.trim().split(/\s+/).filter(Boolean).filter((word) => {
    const p = /^!p([1-3])$/i.exec(word);
    if (p) {
      priority = (4 - Number(p[1])) as Priority;
      return false;
    }
    if (/^!{1,3}$/.test(word)) {
      priority = word.length as Priority;
      return false;
    }
    const tag = /^#([\p{L}\d_-]+)$/u.exec(word);
    if (tag) {
      const name = tag[1].toLocaleLowerCase();
      if (!tags.includes(name)) tags.push(name);
      return false;
    }
    return true;
  });

  let due: DayKey | undefined;
  let softDue = false;
  let time: string | undefined;
  let recurrence: Recurrence = "none";
  for (let i = 0; i < 3; i++) {
    const words = raw.map(fold);
    const phrase = trailingPhrase(words, raw, today);
    if (!phrase || phrase.words >= raw.length) break;
    const takeDue = !!phrase.due && (!due || (softDue && !phrase.soft));
    const takeRecurrence = !!phrase.recurrence && recurrence === "none";
    if (phrase.recurrence && !takeRecurrence) break;
    if (phrase.due && !takeDue && !phrase.soft) break;
    if (phrase.time && time) break;
    if (!takeDue && !takeRecurrence && !phrase.time) break;
    if (takeDue) [due, softDue] = [phrase.due, !!phrase.soft];
    if (phrase.time) time = phrase.time;
    if (phrase.recurrence) recurrence = phrase.recurrence;
    raw.splice(raw.length - phrase.words);
  }
  if (time) due ??= fallbackDue;
  if (recurrence !== "none") {
    due ??= fallbackDue;
    if (recurrence === "weekdays") while (weekdayOf(due) === 0 || weekdayOf(due) === 6) due = addDays(due, 1);
  }
  return { title: raw.join(" "), priority, due, ...(time ? { time } : {}), tags, recurrence };
}

/** Matches capture tags to projects: the first tag naming a project files the task there, other tags stay in the title. */
export function resolveCapture(parsed: ParsedCapture, projects: Pick<Project, "id" | "name">[], fallbackProjectId?: string) {
  const norm = (s: string) => s.toLocaleLowerCase().replace(/[\s_-]+/g, "");
  const tagged = parsed.tags.map((tag) => ({ tag, project: projects.find((p) => norm(p.name) === norm(tag)) }));
  const projectIndex = tagged.findIndex((x) => x.project);
  const project = (projectIndex >= 0 ? tagged[projectIndex].project : undefined) ?? projects.find((p) => p.id === fallbackProjectId);
  const title = [parsed.title, ...tagged.filter((x, index) => !x.project || index !== projectIndex).map((x) => `#${x.tag}`)].filter(Boolean).join(" ");
  return { title, projectId: project?.id, taggedProject: tagged.some((x) => x.project) };
}
