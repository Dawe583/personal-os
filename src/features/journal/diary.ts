import { addDays } from "@/lib/dates";
import type { DayKey, DiaryEntry, Mood } from "@/lib/types";

export const MOODS: Mood[] = [1, 2, 3, 4, 5];

/** Mood per day for the `days` days ending today; null where nothing was written. */
export function moodSeries(entries: DiaryEntry[], today: DayKey, days: number): { date: DayKey; mood: Mood | null }[] {
  const byDay = new Map(entries.map((e) => [e.date, e.mood]));
  return Array.from({ length: days }, (_, i) => {
    const date = addDays(today, i - days + 1);
    return { date, mood: byDay.get(date) ?? null };
  });
}

/** Average mood over the `days` days ending today, or null with no pages. */
export function averageMood(entries: DiaryEntry[], today: DayKey, days: number): number | null {
  const moods = moodSeries(entries, today, days).flatMap((d) => (d.mood ? [d.mood] : []));
  return moods.length ? Math.round((moods.reduce((a, b) => a + b, 0) / moods.length) * 10) / 10 : null;
}

/** Days written in a row, counting back from today, or from yesterday while today is still blank. */
export function writingStreak(entries: DiaryEntry[], today: DayKey): number {
  const days = new Set(entries.map((e) => e.date));
  let day = days.has(today) ? today : addDays(today, -1);
  let streak = 0;
  while (days.has(day)) {
    streak++;
    day = addDays(day, -1);
  }
  return streak;
}

/** Pages written on this date a month ago and in earlier years, newest first. */
export function onThisDay(entries: DiaryEntry[], today: DayKey): DiaryEntry[] {
  const monthDay = today.slice(5);
  const [y, m, d] = today.split("-").map(Number);
  const prev = new Date(Date.UTC(y, m - 2, d));
  const monthAgo = prev.getUTCDate() === d ? prev.toISOString().slice(0, 10) : null;
  return entries.filter((e) => e.date < today && (e.date.slice(5) === monthDay || e.date === monthAgo)).sort((a, b) => b.date.localeCompare(a.date));
}

/** Pages whose text has every word of the query, newest first. */
export function searchDiary(entries: DiaryEntry[], query: string): DiaryEntry[] {
  const words = query.toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return entries.filter((e) => words.every((w) => e.text.toLocaleLowerCase().includes(w))).sort((a, b) => b.date.localeCompare(a.date));
}
