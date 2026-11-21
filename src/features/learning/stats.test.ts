import { describe, expect, it } from "vitest";
import type { Book, Flashcard } from "@/lib/types";
import { coverHue, decks, dueCards, finishedIn, goalPace, reviewHeat, reviewStreak } from "./stats";

const card = (id: string, deck: string, due: string, interval = 0): Flashcard => ({ id, deck, front: id, back: id, due, interval, ease: 2.5, reps: 0, lapses: 0, createdAt: "2026-01-01T00:00:00Z" });

describe("learning stats", () => {
  it("counts books finished in a year and the pace for the goal", () => {
    const books = [
      { status: "done", finishedOn: "2026-03-01" },
      { status: "done", finishedOn: "2025-12-31" },
      { status: "reading" },
    ] as Book[];
    expect(finishedIn(books, 2026)).toHaveLength(1);
    expect(goalPace(12, "2026-01-01")).toBe(0);
    expect(goalPace(12, "2026-07-02")).toBe(6);
    expect(goalPace(12, "2026-12-31")).toBe(12);
  });

  it("lists due cards most overdue first and summarises decks", () => {
    const cards = [card("a", "ES", "2026-11-24"), card("b", "ES", "2026-11-20", 30), card("c", "FI", "2026-12-01", 3)];
    expect(dueCards(cards, "2026-11-24").map((c) => c.id)).toEqual(["b", "a"]);
    expect(dueCards(cards, "2026-11-24", "FI")).toEqual([]);
    expect(decks(cards, "2026-11-24")).toEqual([
      { deck: "ES", total: 2, due: 2, mastered: 1 },
      { deck: "FI", total: 1, due: 0, mastered: 0 },
    ]);
  });

  it("lays reviews out in Monday-first weeks and counts the streak", () => {
    const reviews = { "2026-11-24": 5, "2026-11-23": 2, "2026-11-22": 1, "2026-11-20": 4 };
    const heat = reviewHeat(reviews, "2026-11-24", 2);
    expect(heat[0][0].day).toBe("2026-11-16");
    expect(heat[1][1]).toEqual({ day: "2026-11-24", count: 5, future: false });
    expect(heat[1][6].future).toBe(true);
    expect(reviewStreak(reviews, "2026-11-24")).toBe(3);
    expect(reviewStreak(reviews, "2026-11-25")).toBe(3);
    expect(reviewStreak(reviews, "2026-11-26")).toBe(0);
    expect(coverHue("Dune")).toBe(coverHue("Dune"));
  });
});
