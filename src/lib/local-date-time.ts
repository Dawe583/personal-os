export interface LocalDateTimeCandidate {
  /** The instant represented by these local calendar fields. */
  instant: string;
  /** Offset east of UTC, in seconds, at this occurrence. */
  offsetSeconds: number;
}

const formatter = (timeZone: string) => new Intl.DateTimeFormat("en-CA", {
  timeZone,
  calendar: "gregory",
  numberingSystem: "latn",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

function localPartsAt(instant: number, format: Intl.DateTimeFormat) {
  const parts = format.formatToParts(new Date(instant));
  const part = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((item) => item.type === type)?.value);
  return { year: part("year"), month: part("month"), day: part("day"), hour: part("hour"), minute: part("minute"), second: part("second") };
}

/** Resolve a wall-clock date and time to every matching instant in an IANA zone. */
export function localDateTimeCandidates(day: string, time: string, timeZone: string): LocalDateTimeCandidate[] {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(time);
  if (!dateMatch || !timeMatch) return [];
  const [, yearText, monthText, dayText] = dateMatch;
  const [, hourText, minuteText] = timeMatch;
  const year = Number(yearText);
  const month = Number(monthText);
  const date = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  if (year < 1900 || month < 1 || month > 12 || date < 1 || date > 31 || hour > 23 || minute > 59) return [];

  const wall = Date.UTC(year, month - 1, date, hour, minute);
  const wallDate = new Date(wall);
  if (wallDate.getUTCFullYear() !== year || wallDate.getUTCMonth() !== month - 1 || wallDate.getUTCDate() !== date) return [];

  const format = formatter(timeZone);
  const offsets = new Set<number>();
  // Sample both sides of the local date. This captures the zone offsets around
  // a transition without relying on Date's implicit "earlier" disambiguation.
  for (let hours = -48; hours <= 48; hours += 6) {
    const sample = wall + hours * 60 * 60 * 1000;
    const local = localPartsAt(sample, format);
    offsets.add(Date.UTC(local.year, local.month - 1, local.day, local.hour, local.minute, local.second) - sample);
  }

  const matches = new Map<number, LocalDateTimeCandidate>();
  for (const offsetMs of offsets) {
    const candidate = wall - offsetMs;
    const local = localPartsAt(candidate, format);
    if (local.year !== year || local.month !== month || local.day !== date || local.hour !== hour || local.minute !== minute || local.second !== 0) continue;
    matches.set(candidate, { instant: new Date(candidate).toISOString(), offsetSeconds: offsetMs / 1000 });
  }
  return [...matches.entries()].sort(([left], [right]) => left - right).map(([, candidate]) => candidate);
}

export function formatUtcOffset(offsetSeconds: number): string {
  const sign = offsetSeconds < 0 ? "−" : "+";
  const absolute = Math.abs(offsetSeconds);
  const hours = Math.floor(absolute / 3600);
  const minutes = Math.floor((absolute % 3600) / 60);
  const seconds = absolute % 60;
  return `UTC${sign}${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}${seconds ? `:${String(seconds).padStart(2, "0")}` : ""}`;
}
