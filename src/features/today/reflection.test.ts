import { expect, it } from "vitest";
import { reflectionDraft, reviewSnapshot, reviewTag, nextMonday } from "./reflection";
import type { Task } from "@/lib/types";

it("builds a localized weekly snapshot from dated tasks, scheduled habits and completed sessions", () => {
  const task: Task = { id: "t", title: "Finish [draft]", status: "done", completedAt: "2026-11-20T12:00:00", order: 0, priority: 0, createdAt: "2026-11-19T12:00:00" };
  const snapshot = reviewSnapshot([task, { ...task, id: "old", completedAt: "2026-11-14T12:00:00" }], [
    { id: "h", name: "Habit", color: "blue", emoji: "", days: [1, 2], log: ["2026-11-16"], createdAt: "2026-11-15T12:00:00" },
  ], {
    "2026-11-14": { sessions: 1, minutes: 25 },
    "2026-11-20": { sessions: 2, minutes: 50 },
  }, "2026-11-21");

  expect(snapshot).toMatchObject({ completed: [task], habitPercent: 50, focus: { sessions: 2, minutes: 50 } });
  expect(reflectionDraft(snapshot, "en")).toMatchObject({ title: "Weekly review · 2026-11-16", tags: [reviewTag("2026-11-21")] });
  expect(reflectionDraft(snapshot, "en").body).toContain("Finish \\[draft\\]");
  expect(reflectionDraft(snapshot, "cs").body).toContain("Relace Focusu: 2 · 50 min");
  expect(nextMonday("2026-11-22")).toBe("2026-11-23");
});

it("writes one shutdown section per day into the reflection and adds to it on a rerun", async () => {
  const { shutdownSection, withShutdown } = await import("./reflection");
  const first = shutdownSection("2026-11-24", { done: ["Ship *it*"], carried: [], win: " Shipped ", next: "" }, "en");
  expect(first).toBe("### Shutdown · 2026-11-24\n\n- Done today: 1\n  - Ship \\*it\\*\n- Moved to tomorrow: 0\n- Today's win: Shipped");
  const body = withShutdown("Intro\n\n## What went well?\n", first);
  expect(body).toBe(`Intro\n\n## What went well?\n\n${first}\n`);
  const again = withShutdown(`${body}My own words\n\n### Shutdown · 2026-11-25\n\n- later`, shutdownSection("2026-11-24", { done: [], carried: ["Call"], win: "", next: "Plan" }, "en"));
  expect(again.match(/### Shutdown · 2026-11-24/g)).toHaveLength(1);
  expect(again).toContain("Ship \\*it\\*");
  expect(again).toContain("My own words\n\n- Done today: 0\n- Moved to tomorrow: 1\n  - Call\n- First step tomorrow: Plan\n\n### Shutdown · 2026-11-25\n\n- later");
});
