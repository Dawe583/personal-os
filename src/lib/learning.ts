import { addDays } from "./dates";
import type { Book, DayKey, Flashcard, Grade } from "./types";

export const MIN_EASE = 1.3;
export const START_EASE = 2.5;

/**
 * SM-2 style scheduling. "again" sends the card back for today and costs ease; the other grades
 * grow the interval, always so that hard < good < easy.
 */
export function schedule(card: Flashcard, grade: Grade, today: DayKey): Flashcard {
  if (grade === "again") {
    return { ...card, interval: 0, reps: 0, lapses: card.lapses + 1, ease: Math.max(MIN_EASE, round2(card.ease - 0.2)), due: today };
  }
  const interval = nextIntervals(card)[grade];
  const ease = grade === "hard" ? Math.max(MIN_EASE, round2(card.ease - 0.15)) : grade === "easy" ? round2(card.ease + 0.15) : card.ease;
  return { ...card, interval, ease, reps: card.reps + 1, due: addDays(today, interval) };
}

/** Days until the card is due again for each passing grade. */
export function nextIntervals(card: Flashcard): Record<Exclude<Grade, "again">, number> {
  const prev = Math.max(1, card.interval);
  const hard = card.reps === 0 ? 1 : Math.max(1, Math.round(prev * 1.2));
  const good = Math.max(hard + 1, card.reps === 0 ? 2 : card.reps === 1 ? 4 : Math.round(prev * card.ease));
  const easy = Math.max(good + 1, card.reps === 0 ? 4 : Math.round(prev * card.ease * 1.3));
  return { hard, good, easy };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Applies an edit to a book, keeping its dates and progress consistent: starting a book dates it,
 * finishing one dates it and moves to its last page, and reaching the last page finishes it.
 */
export function patchBook(book: Book, patch: Partial<Omit<Book, "id" | "createdAt" | "updatedAt">>, today: DayKey): Book {
  const next: Book = { ...book, ...patch };
  if (next.pages !== undefined) next.page = Math.min(Math.max(0, Math.round(next.page)), next.pages);
  else next.page = Math.max(0, Math.round(next.page));
  if (patch.page !== undefined && next.pages && next.page >= next.pages && patch.status === undefined) next.status = "done";
  else if (patch.page !== undefined && next.page > 0 && next.status === "want") next.status = "reading";
  if (next.status !== "want" && !next.startedOn) next.startedOn = today;
  if (next.status === "done") {
    next.finishedOn ??= today;
    if (next.pages) next.page = next.pages;
  } else delete next.finishedOn;
  if (next.status === "want") delete next.startedOn;
  return next;
}
