import { describe, expect, it } from "vitest";
import { emptyData } from "./seed";
import { change, headline, mergeReflection, netWorthMove, previousPeriod, reflectionBlock, reviewPeriod, savedReflection, shiftAnchor, summarize } from "./review";

describe("review periods", () => {
  it("counts a week in progress up to today and compares the same days of last week", () => {
    const week = reviewPeriod("week", "2026-11-25", 1, "2026-11-25");
    expect([week.from, week.to, week.days.length]).toEqual(["2026-11-23", "2026-11-29", 3]);
    const prev = previousPeriod(week, 1);
    expect([prev.from, prev.days]).toEqual(["2026-11-16", ["2026-11-16", "2026-11-17", "2026-11-18"]]);
    expect(reviewPeriod("week", "2026-11-25", 0, "2026-12-30").from).toBe("2026-11-22");
  });

  it("compares a finished month with the whole month before, across years", () => {
    const jan = reviewPeriod("month", "2027-01-31", 1, "2027-03-01");
    expect([jan.from, jan.to, jan.days.length]).toEqual(["2027-01-01", "2027-01-31", 31]);
    const dec = previousPeriod(jan, 1);
    expect([dec.from, dec.days.length]).toEqual(["2026-12-01", 31]);
    const mar = reviewPeriod("month", shiftAnchor(jan, 2), 1, "2027-03-31");
    expect(previousPeriod(mar, 1).days.length).toBe(28);
  });
});

describe("summarize", () => {
  const data = emptyData();
  data.budget = { ...data.budget, categories: [{ id: "food", name: "Food", color: "#f00" }, { id: "pay", name: "Salary", color: "#0f0", income: true }], transactions: [
    { id: "1", date: "2026-11-23", amount: -250.5, description: "Shop", categoryId: "food", createdAt: "" },
    { id: "2", date: "2026-11-24", amount: 30000, description: "Pay", categoryId: "pay", createdAt: "" },
    { id: "3", date: "2026-11-16", amount: -999, description: "Old", createdAt: "" },
  ] };
  data.invoices = [
    { id: "i1", number: "1", client: "A", issued: "2026-11-23", due: "2026-12-07", amount: 1000, currency: "EUR", createdAt: "", updatedAt: "" },
    { id: "i2", number: "2", client: "B", issued: "2026-10-01", due: "2026-10-15", amount: 500, currency: "CZK", paidOn: "2026-11-24", createdAt: "", updatedAt: "" },
    { id: "i3", number: "3", client: "C", issued: "2026-10-01", due: "2026-10-15", amount: 9, currency: "CZK", createdAt: "", updatedAt: "" },
  ];
  data.tasks = [{ id: "t", title: "Ship", status: "done", priority: 0, order: 0, createdAt: "2026-11-20T10:00:00", completedAt: "2026-11-24T10:00:00" }];
  data.habits = [{ id: "h", name: "Run", emoji: "🏃", color: "", days: [0, 1, 2, 3, 4, 5, 6], log: ["2026-11-23"], createdAt: "2026-01-01T00:00:00" }];
  data.diary = [{ id: "d", date: "2026-11-24", mood: 4, text: "", createdAt: "", updatedAt: "" }, { id: "e", date: "2026-11-25", mood: 2, text: "", createdAt: "", updatedAt: "" }];
  data.health = { ...data.health, days: [{ date: "2026-11-23", sleep: 7, weight: 80, workouts: [{ id: "w", kind: "run", minutes: 30 }], updatedAt: "" }, { date: "2026-11-25", sleep: 8, weight: 79.5, workouts: [], updatedAt: "" }] };
  data.timeEntries = [{ id: "te", date: "2026-11-24", minutes: 90, billable: true, createdAt: "", updatedAt: "" }];
  const days = reviewPeriod("week", "2026-11-25", 1, "2026-11-25").days;
  const s = summarize(data, days, { "2026-11-25": { sessions: 2, minutes: 50 } });

  it("adds up every module over the period only", () => {
    expect(s.money).toMatchObject({ income: 30000, spent: 250.5, net: 29749.5, top: [{ id: "food", total: 250.5 }] });
    expect(s.invoices).toEqual({ issued: 1, paid: 1, issuedBy: { EUR: 1000 }, paidBy: { CZK: 500 }, overdue: 1 });
    expect(s.tasks).toEqual({ done: 1, created: 0, titles: ["Ship"] });
    expect(s.habits).toEqual({ rate: 33, checks: 1, best: { name: "Run", emoji: "🏃", rate: 33 } });
    expect(s.mood).toEqual({ average: 3, written: 2 });
    expect(s.health).toEqual({ sleep: 7.5, active: 30, workouts: 1, weight: { first: 80, last: 79.5 } });
    expect(s.time).toEqual({ tracked: 90, billable: 90, focus: 50, sessions: 2 });
    expect(s.daily.spent).toEqual([250.5, 0, 0]);
    expect(s.daily.mood).toEqual([null, 4, 2]);
    expect(s.daily.time).toEqual([0, 90, 50]);
    expect(headline(s, "time")).toBe(140);
  });

  it("leaves unknown values empty instead of zero", () => {
    const blank = summarize(emptyData(), days, {});
    expect([blank.habits.rate, blank.mood.average, blank.health.sleep, blank.health.weight]).toEqual([null, null, null, null]);
    expect(change(blank.mood.average, 3)).toBeNull();
    expect(change(5, 0)).toEqual({ diff: 5, share: null });
    expect(change(90, 120)).toEqual({ diff: -30, share: -0.25 });
  });
});

describe("net worth move", () => {
  it("takes the day before the period and its last counted day", () => {
    const points = [{ date: "2026-11-20", total: 100 }, { date: "2026-11-22", total: 120 }, { date: "2026-11-24", total: 150 }];
    expect(netWorthMove(points, { from: "2026-11-23", days: ["2026-11-23", "2026-11-24", "2026-11-25"] })).toEqual({ start: 120, end: 150 });
    expect(netWorthMove(points, { from: "2026-11-01", days: ["2026-11-01"] })).toBeNull();
  });
});

describe("reflection in the journal", () => {
  const period = { from: "2026-11-23", to: "2026-11-29" };
  const block = (wins: string) => reflectionBlock("Weekly review", period, [{ heading: "Wins", text: wins }, { heading: "Hard", text: "  " }]);

  it("appends to the page and replaces its own block on a second save", () => {
    expect(block("Shipped")).toBe("Weekly review · 2026-11-23 – 2026-11-29\n\nWins\nShipped\n\n———");
    const first = mergeReflection("Morning run.", block("Shipped"), period);
    expect(first).toBe(`Morning run.\n\n${block("Shipped")}`);
    const again = mergeReflection(`${first}\n\nEvening note.`, block("Shipped twice"), period);
    expect(again).toBe(`Morning run.\n\n${block("Shipped twice")}\n\nEvening note.`);
    expect(mergeReflection("", block("x"), period)).toBe(block("x"));
    expect(savedReflection([{ id: "d", date: "2026-11-29", mood: 3, text: again, createdAt: "", updatedAt: "" }], period)).toBe("2026-11-29");
    expect(savedReflection([], period)).toBeUndefined();
  });
});
