import { describe, expect, it } from "vitest";
import type { DiaryEntry, Mood } from "@/lib/types";
import { averageMood, moodSeries, onThisDay, searchDiary, writingStreak } from "./diary";

const page = (date: string, mood: Mood, text = ""): DiaryEntry => ({ id: date, date, mood, text, createdAt: "", updatedAt: "" });

describe("journal", () => {
  const entries = [page("2026-11-18", 2, "Rainy walk"), page("2026-11-20", 4, "Walk in the park with Eva"), page("2026-11-21", 5)];

  it("lays out moods per day with gaps", () => {
    expect(moodSeries(entries, "2026-11-21", 4)).toEqual([
      { date: "2026-11-18", mood: 2 }, { date: "2026-11-19", mood: null }, { date: "2026-11-20", mood: 4 }, { date: "2026-11-21", mood: 5 },
    ]);
  });

  it("averages only the days written in the window", () => {
    expect(averageMood(entries, "2026-11-21", 3)).toBe(4.5);
    expect(averageMood(entries, "2026-11-10", 3)).toBeNull();
  });

  it("counts the streak from today, or from yesterday while today is blank", () => {
    expect(writingStreak(entries, "2026-11-21")).toBe(2);
    expect(writingStreak(entries, "2026-11-22")).toBe(2);
    expect(writingStreak(entries, "2026-11-23")).toBe(0);
  });

  it("finds pages from a month and years ago, skipping month ends that don't exist", () => {
    const old = [page("2025-11-21", 3), page("2026-10-21", 4), page("2026-10-22", 1), page("2026-02-28", 2)];
    expect(onThisDay(old, "2026-11-21").map((e) => e.date)).toEqual(["2026-10-21", "2025-11-21"]);
    expect(onThisDay(old, "2026-03-31")).toEqual([]);
  });

  it("searches text by every word, newest first", () => {
    expect(searchDiary(entries, "walk").map((e) => e.date)).toEqual(["2026-11-20", "2026-11-18"]);
    expect(searchDiary(entries, "walk eva").map((e) => e.date)).toEqual(["2026-11-20"]);
  });
});
