import { describe, expect, it } from "vitest";
import { MAX_AI_EXAMPLES, addAiExample, compareCandidates, exampleScores, scoreCompare, validAiExample, type AiExample } from "./evals";

const base = {
  task: "inquiry_reply" as const,
  area: "jobs" as const,
  provider: "lan",
  model: "llama3.1",
  input: "sys\n\n---\n\nuser",
  output: "draft",
  outcome: "approved" as const,
};

const ts = (i: number) => new Date(1_700_000_000_000 + i * 1000).toISOString();

const ex = (i: number, over: Partial<AiExample> = {}): AiExample => ({ ...base, id: `e${i}`, createdAt: ts(i), ...over });

describe("ai evals", () => {
  it("validates example shape", () => {
    expect(validAiExample(ex(1))).toBe(true);
    expect(validAiExample({})).toBe(false);
    expect(validAiExample({ ...ex(1), outcome: "nope" })).toBe(false);
    expect(validAiExample({ ...ex(1), area: "moon" })).toBe(false);
  });

  it("caps the log at 500 newest", () => {
    let list: AiExample[] = [];
    for (let i = 0; i < MAX_AI_EXAMPLES + 20; i++) list = addAiExample(list, base, ts(i));
    expect(list).toHaveLength(MAX_AI_EXAMPLES);
    expect(list[0].createdAt).toBe(ts(20));
    expect(list[list.length - 1].createdAt).toBe(ts(MAX_AI_EXAMPLES + 19));
  });

  it("rejects invalid examples without mutating the list", () => {
    const list = [ex(1)];
    expect(addAiExample(list, { ...base, area: "moon" as never })).toBe(list);
  });

  it("scores providers by kept share", () => {
    const list = [
      ex(1, { outcome: "approved" }),
      ex(2, { outcome: "edited" }),
      ex(3, { outcome: "rejected" }),
      ex(4, { provider: "cloud", model: "c", outcome: "rejected" }),
    ];
    const scores = exampleScores(list);
    expect(scores[0]).toMatchObject({ provider: "lan", kept: 2, total: 3 });
    expect(scores[1]).toMatchObject({ provider: "cloud", kept: 0, total: 1 });
  });

  it("takes newest examples for compare and scores results", () => {
    const list = Array.from({ length: 25 }, (_, i) => ex(i));
    const picked = compareCandidates(list);
    expect(picked).toHaveLength(20);
    expect(picked[0].id).toBe("e24");
    expect(scoreCompare(["a", "b", "tie", "a"])).toEqual({ aWins: 2, bWins: 1, ties: 1, total: 4 });
  });
});
