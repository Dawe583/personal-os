import { expect, it } from "vitest";
import { weeklyTaskLoad } from "./capacity";

it("counts open tasks due across New Year and separates missing estimates", () => {
  expect(weeklyTaskLoad([
    { status: "todo", due: "2026-12-28", estimateMin: 30 },
    { status: "doing", due: "2027-01-03", estimateMin: 45 },
    { status: "todo", due: "2027-01-01" },
    { status: "done", due: "2027-01-01", estimateMin: 60 },
    { status: "todo", due: "2027-01-04", estimateMin: 20 },
    { status: "todo" },
  ], "2027-01-01", 1)).toEqual({ estimatedMinutes: 75, unestimatedCount: 1 });
});

it("respects a Sunday start even on a daylight saving transition", () => {
  const tasks = [{ status: "todo", due: "2027-03-28", estimateMin: 30 }] as const;
  expect(weeklyTaskLoad(tasks, "2027-03-29", 0).estimatedMinutes).toBe(30);
  expect(weeklyTaskLoad(tasks, "2027-03-29", 1)).toEqual({ estimatedMinutes: 0, unestimatedCount: 0 });
});
