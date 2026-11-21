import { describe, expect, it } from "vitest";
import { nextIntervals, patchBook, schedule } from "./learning";
import type { Book, Flashcard } from "./types";

const card = (extra: Partial<Flashcard> = {}): Flashcard => ({ id: "c", deck: "D", front: "f", back: "b", due: "2026-11-24", interval: 0, ease: 2.5, reps: 0, lapses: 0, createdAt: "2026-11-01T00:00:00Z", ...extra });
const book = (extra: Partial<Book> = {}): Book => ({ id: "b", title: "T", status: "want", pages: 200, page: 0, createdAt: "x", updatedAt: "x", ...extra });
const today = "2026-11-24";

describe("schedule", () => {
  it("grows intervals with hard < good < easy and dates the next review", () => {
    expect(nextIntervals(card())).toEqual({ hard: 1, good: 2, easy: 4 });
    expect(nextIntervals(card({ reps: 1, interval: 2 }))).toEqual({ hard: 2, good: 4, easy: 7 });
    expect(nextIntervals(card({ reps: 3, interval: 10 }))).toEqual({ hard: 12, good: 25, easy: 33 });
    expect(schedule(card({ reps: 3, interval: 10 }), "good", today)).toMatchObject({ interval: 25, reps: 4, due: "2026-12-19", ease: 2.5 });
    expect(schedule(card({ reps: 3, interval: 10 }), "easy", today).ease).toBe(2.65);
  });

  it("sends a forgotten card back for today and lowers ease, never below 1.3", () => {
    expect(schedule(card({ reps: 4, interval: 30 }), "again", today)).toMatchObject({ interval: 0, reps: 0, lapses: 1, ease: 2.3, due: today });
    expect(schedule(card({ ease: 1.35 }), "again", today).ease).toBe(1.3);
    expect(schedule(card({ ease: 1.35 }), "hard", today).ease).toBe(1.3);
  });
});

describe("patchBook", () => {
  it("starts, finishes and resets dates as the status changes", () => {
    const started = patchBook(book(), { page: 20 }, today);
    expect(started).toMatchObject({ status: "reading", startedOn: today, page: 20 });
    const done = patchBook(started, { page: 250 }, "2026-11-30");
    expect(done).toMatchObject({ status: "done", page: 200, startedOn: today, finishedOn: "2026-11-30" });
    const again = patchBook(done, { status: "reading" }, today);
    expect(again.finishedOn).toBeUndefined();
    expect(patchBook(again, { status: "want" }, today).startedOn).toBeUndefined();
  });

  it("keeps the page within the book and allows books without a page count", () => {
    expect(patchBook(book({ status: "reading" }), { page: -5 }, today).page).toBe(0);
    expect(patchBook(book({ pages: undefined, status: "reading" }), { page: 999 }, today)).toMatchObject({ page: 999, status: "reading" });
    expect(patchBook(book({ status: "reading", page: 50 }), { status: "done" }, today)).toMatchObject({ page: 200, finishedOn: today });
  });
});
