import { describe, expect, it } from "vitest";
import { projectGoalCenter, type GoalCenterInput } from "./goal-center";
import { emptyBudget, emptyHealth, emptyLearning } from "./seed";
import type { Goal, Habit, Task } from "./types";

const goal = (patch: Partial<Goal> = {}): Goal => ({
  id: "g1",
  title: "Read 20 books",
  target: 20,
  current: 7,
  unit: "books",
  due: "2026-12-31",
  color: "#000",
  milestones: [],
  createdAt: new Date(2026, 10, 1).toISOString(),
  ...patch,
});

const task = (patch: Partial<Task> = {}): Task => ({
  id: "t1",
  title: "Order books",
  status: "todo",
  priority: 1,
  createdAt: "2026-12-01T09:00:00.000Z",
  order: 0,
  ...patch,
});

const habit = (patch: Partial<Habit> = {}): Habit => ({
  id: "h1",
  name: "Read 20 minutes",
  emoji: "📚",
  color: "#000",
  days: [0, 1, 2, 3, 4, 5, 6],
  log: [],
  createdAt: "2026-11-01T09:00:00.000Z",
  ...patch,
});

const input = (patch: Partial<GoalCenterInput> = {}): GoalCenterInput => ({
  goals: [],
  tasks: [],
  habits: [],
  budget: emptyBudget(),
  health: emptyHealth(),
  learning: emptyLearning(),
  today: "2026-12-07",
  ...patch,
});

describe("projectGoalCenter", () => {
  it("links tasks and habits, estimates linear pace, and chooses the urgent work first", () => {
    const center = projectGoalCenter(input({
      goals: [goal()],
      tasks: [task({ goalId: "g1", due: "2026-12-06" })],
      habits: [habit({ goalId: "g1" })],
    }));

    const item = center.items[0];
    expect(item.pace.status).toBe("behind");
    expect(item.pace.expected).toBeCloseTo(12, 1);
    expect(item.pace.requiredPerDay).toBeCloseTo(13 / 25);
    expect(item.tasks.map((entry) => entry.id)).toEqual(["t1"]);
    expect(item.habits.map((entry) => entry.id)).toEqual(["h1"]);
    expect(item.nextStep).toMatchObject({ kind: "task", id: "t1", href: "/tasks?task=t1" });
    expect(item.attention.map((entry) => entry.kind)).toEqual(expect.arrayContaining(["behindPace", "overdueTask", "habitToday"]));
  });

  it("marks reached goals complete even when their deadline passes", () => {
    const center = projectGoalCenter(input({
      goals: [goal({ current: 20, due: "2026-12-01" })],
      today: "2026-12-07",
    }));

    expect(center.items[0].pace.status).toBe("complete");
    expect(center.items[0].attention).toEqual([]);
    expect(center.summary).toMatchObject({ active: 0, complete: 1 });
  });

  it("counts the due-soon summary over the same 14 days as the label", () => {
    const center = projectGoalCenter(input({
      goals: [
        goal({ id: "soon", due: "2026-12-20" }),
        goal({ id: "later", due: "2027-01-05" }),
      ],
    }));

    expect(center.summary.dueSoon).toBe(1);
  });

  it("keeps deadline-free goals unscheduled but still reports progress", () => {
    const center = projectGoalCenter(input({ goals: [goal({ due: undefined, current: 5, target: 10 })] }));
    expect(center.items[0].pace.status).toBe("unscheduled");
    expect(center.items[0].progress).toBe(0.5);
  });

  it("denominates net-worth and account sources in the budget currency", () => {
    const budget = { ...emptyBudget(), currency: "EUR", accounts: [{ id: "usd", name: "USD account", currency: "USD", balance: 100, balanceOn: "2026-01-01", provider: "manual" as const, createdAt: "" }] };
    const center = projectGoalCenter(input({
      goals: [
        goal({ id: "net", source: { kind: "netWorth" }, target: 150 }),
        goal({ id: "account", source: { kind: "account", refId: "usd" }, target: 90 }),
      ],
      budget,
      netWorth: 2500,
      fxRates: { EUR: 25, USD: 20 },
    }));

    expect(center.metrics.netWorth).toBe(100);
    expect(center.items.find((item) => item.goal.id === "net")?.current).toBe(100);
    expect(center.items.find((item) => item.goal.id === "account")?.current).toBe(80);
  });

  it("does not compare a foreign live source when its rate is unavailable", () => {
    const budget = { ...emptyBudget(), currency: "EUR", accounts: [{ id: "usd", name: "USD account", currency: "USD", balance: 100, balanceOn: "2026-01-01", provider: "manual" as const, createdAt: "" }] };
    const center = projectGoalCenter(input({
      goals: [goal({ source: { kind: "account", refId: "usd" }, target: 90 })],
      budget,
      fxRates: { EUR: 25 },
    }));

    expect(center.items[0].current).toBeNull();
    expect(center.items[0].pace.status).not.toBe("complete");
  });

  it("flags a live goal whose source no longer resolves", () => {
    const center = projectGoalCenter(input({
      goals: [goal({ source: { kind: "account", refId: "missing" } })],
    }));

    expect(center.items[0].current).toBeNull();
    expect(center.items[0].attention).toContainEqual(expect.objectContaining({ kind: "missingSource", severity: "high" }));
  });

  it("uses milestones as the next step when no linked work is open", () => {
    const center = projectGoalCenter(input({
      goals: [goal({ milestones: [
        { id: "m1", title: "Build the list", done: true },
        { id: "m2", title: "First ten", done: false },
      ] })],
    }));

    expect(center.items[0].milestones).toMatchObject({ done: 1, total: 2 });
    expect(center.items[0].nextStep).toMatchObject({ kind: "milestone", id: "m2", href: "/goals?goal=g1" });
  });

  it("does not offer manual progress as the next step for a live goal", () => {
    const budget = emptyBudget();
    budget.categories = [{ id: "c1", name: "Savings", color: "#000" }];
    const live = projectGoalCenter(input({ goals: [goal({ source: { kind: "budgetCategory", refId: "c1" } })], budget }));
    const manual = projectGoalCenter(input({ goals: [goal()] }));

    expect(live.items[0].nextStep).toBeUndefined();
    expect(manual.items[0].nextStep).toMatchObject({ kind: "progress" });
  });

  it("sorts goals needing attention ahead of quiet goals", () => {
    const center = projectGoalCenter(input({
      goals: [
        goal({ id: "quiet", title: "Quiet", current: 19, due: undefined }),
        goal({ id: "urgent", title: "Urgent", current: 1, due: "2026-12-01" }),
      ],
    }));

    expect(center.items.map((item) => item.goal.id)).toEqual(["urgent", "quiet"]);
  });

  it("summarizes live health and learning metrics", () => {
    const health = emptyHealth();
    health.goals.weight = 76;
    health.days = [
      { date: "2026-12-01", weight: 78, workouts: [], updatedAt: "" },
      { date: "2026-12-06", weight: 77.2, workouts: [], updatedAt: "" },
    ];
    const learning = emptyLearning();
    learning.yearlyBooks = 12;
    learning.books = [
      { id: "b1", title: "Done", status: "done", page: 10, finishedOn: "2026-03-01", createdAt: "", updatedAt: "" },
      { id: "b2", title: "Old", status: "done", page: 10, finishedOn: "2025-03-01", createdAt: "", updatedAt: "" },
    ];
    learning.reviews = { "2026-12-06": 8, "2026-11-20": 30 };

    const center = projectGoalCenter(input({ health, learning }));
    expect(center.metrics.weight).toMatchObject({ current: 77.2, target: 76, deltaToTarget: 1.2, measuredOn: "2026-12-06" });
    expect(center.metrics.books).toEqual({ finishedThisYear: 1, yearlyTarget: 12 });
    expect(center.metrics.reviewedCards7d).toBe(8);
  });
});
