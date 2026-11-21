import { addDays, diffDays } from "@/lib/dates";
import type { Book, DayKey, Flashcard } from "@/lib/types";

export const finishedIn = (books: Book[], year: number) => books.filter((b) => b.status === "done" && b.finishedOn?.startsWith(`${year}-`));

/** Books you should have finished by today to stay on pace for the yearly goal. */
export function goalPace(goal: number, today: DayKey): number {
  const year = Number(today.slice(0, 4));
  const elapsed = diffDays(today, `${year}-01-01`) + 1;
  const length = diffDays(`${year + 1}-01-01`, `${year}-01-01`);
  return Math.round((goal * elapsed) / length * 10) / 10;
}

export const isDue = (c: Flashcard, today: DayKey) => c.due <= today;

/** Due cards, the most overdue first. */
export const dueCards = (cards: Flashcard[], today: DayKey, deck?: string) =>
  cards.filter((c) => isDue(c, today) && (!deck || c.deck === deck)).sort((a, b) => a.due.localeCompare(b.due) || a.createdAt.localeCompare(b.createdAt));

export function decks(cards: Flashcard[], today: DayKey) {
  const map = new Map<string, { deck: string; total: number; due: number; mastered: number }>();
  for (const c of cards) {
    const d = map.get(c.deck) ?? { deck: c.deck, total: 0, due: 0, mastered: 0 };
    d.total += 1;
    if (isDue(c, today)) d.due += 1;
    if (c.interval >= 21) d.mastered += 1;
    map.set(c.deck, d);
  }
  return [...map.values()].sort((a, b) => a.deck.localeCompare(b.deck));
}

/** Review counts for the last `weeks` whole weeks, oldest first, each week Monday to Sunday. */
export function reviewHeat(reviews: Record<DayKey, number>, today: DayKey, weeks = 16): { day: DayKey; count: number; future: boolean }[][] {
  const weekday = (new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7;
  const start = addDays(today, -weekday - (weeks - 1) * 7);
  return Array.from({ length: weeks }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => {
      const day = addDays(start, w * 7 + d);
      return { day, count: reviews[day] ?? 0, future: day > today };
    }),
  );
}

/** Consecutive days with at least one review, ending today or yesterday. */
export function reviewStreak(reviews: Record<DayKey, number>, today: DayKey): number {
  let day = reviews[today] ? today : addDays(today, -1);
  let n = 0;
  while (reviews[day]) {
    n += 1;
    day = addDays(day, -1);
  }
  return n;
}

/** A stable cover colour for a title. */
export function coverHue(title: string): number {
  let h = 0;
  for (const ch of title) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}
