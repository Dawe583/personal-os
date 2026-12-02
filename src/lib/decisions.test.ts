import { describe, expect, it } from "vitest";
import { createBackup, parseBackup, summarizeBackup } from "./backup";
import { finishDecision, startDecision, type DecisionPlan } from "./decisions";
import { emptyData } from "./seed";

const plan: DecisionPlan = {
  question: " Batch client calls? ", options: ["Two days", "All week"], choice: 0, reason: "More focus",
  experiment: "Try two days for a week", forecast: "Two focus blocks", criteria: "Replies within a working day",
  reviewOn: "2027-02-28", taskId: "task-1",
};
const startedAt = "2027-02-21T11:00:00.000Z";
const reviewedAt = "2027-02-28T16:00:00.000Z";

describe("Decision Lab", () => {
  it("keeps the forecast and criteria unchanged after a single review", () => {
    const decision = startDecision(plan, "d1", startedAt)!;
    const review = { result: "Three blocks", learning: "Keep the afternoon free", next: "continue" as const };
    const finished = finishDecision(decision, review, reviewedAt)!;
    expect(decision).not.toHaveProperty("review");
    expect(finished).toEqual({ ...decision, review: { ...review, reviewedAt } });
    expect(decision.question).toBe("Batch client calls?");
    expect(finishDecision(finished, { ...review, result: "A new result" }, reviewedAt)).toBeUndefined();
    expect(finishDecision(decision, { ...review, result: " " }, reviewedAt)).toBeUndefined();
  });

  it("rejects duplicate choices, missing evidence and dates that do not exist", () => {
    expect(startDecision({ ...plan, reviewOn: "2027-02-29" }, "d1", startedAt)).toBeUndefined();
    expect(startDecision({ ...plan, options: ["Same", " same "] }, "d1", startedAt)).toBeUndefined();
    expect(startDecision({ ...plan, forecast: " " }, "d1", startedAt)).toBeUndefined();
  });

  it("restores private history and accepts earlier backups without decisions", () => {
    const decision = startDecision(plan, "d1", startedAt)!;
    const reviewed = finishDecision(decision, { result: "Three blocks", learning: "Keep it", next: "continue" }, reviewedAt)!;
    const backup = createBackup({ ...emptyData(), decisions: [reviewed] });
    expect(parseBackup(JSON.stringify(backup)).data.decisions).toEqual([reviewed]);
    expect(summarizeBackup(backup.data).decisions).toBe(1);
    expect(parseBackup(JSON.stringify({ ...backup, version: 31, data: { ...backup.data, decisions: undefined } })).data.decisions).toEqual([]);
    expect(() => parseBackup(JSON.stringify({ ...backup, data: { ...backup.data, decisions: [reviewed, reviewed] } }))).toThrow(/decisions/);
  });
});
