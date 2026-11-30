import { describe, expect, it } from "vitest";
import type { GithubEvent } from "./github";
import { guessJob, githubNote, suggestGithubEntries } from "./github-time";
import type { TimeEntry } from "./time";
import type { Job } from "./types";

const today = "2026-11-30";
const job = (id: string, title: string): Job => ({ id, title, client: "Acme", currency: "CZK", status: "active", baselinePriceMinor: 0, baselineMinutes: 0, baselineScope: "", baselineDirectCostMinor: 0, directCostMinor: 0, work: [], changes: [], createdAt: "", updatedAt: "" });
const push = (date: string, repo: string, commits: number): GithubEvent => ({ type: "push", date, repo, commits });
const pr = (date: string, repo: string, title: string): GithubEvent => ({ type: "pr", date, repo, commits: 0, title, merged: true });
const entry = (date: string, note: string): TimeEntry => ({ id: "e1", date, minutes: 60, billable: true, note, createdAt: "", updatedAt: "" });

describe("suggestGithubEntries", () => {
  it("groups by day and repo with a clamped minutes estimate", () => {
    const events = [push("2026-11-29", "a/site", 2), push("2026-11-29", "a/site", 1), pr("2026-11-29", "a/site", "Ship it"), push("2026-11-29", "a/api", 1)];
    const out = suggestGithubEntries(events, [], new Set(), [], today);
    expect(out).toHaveLength(2);
    const site = out.find((g) => g.repo === "a/site")!;
    expect(site.commits).toBe(3);
    expect(site.prs).toBe(1);
    expect(site.titles).toEqual(["Ship it"]);
    expect(site.minutes).toBe(90); // 3×20 + 1×30
    expect(site.id).toBe("2026-11-29|a/site");
  });

  it("clamps minutes between 15 and 240", () => {
    expect(suggestGithubEntries([push("2026-11-29", "a/x", 1)], [], new Set(), [], today)[0].minutes).toBe(20);
    expect(suggestGithubEntries([push("2026-11-29", "a/x", 40)], [], new Set(), [], today)[0].minutes).toBe(240);
  });

  it("skips handled ids, already-logged day+repo, future and old dates", () => {
    const events = [
      push("2026-11-29", "a/done", 1),            // handled
      push("2026-11-28", "a/logged", 1),          // existing entry note
      push("2026-12-01", "a/future", 1),          // future
      push("2026-10-01", "a/old", 1),             // >30 days
      push("2026-11-29", "a/new", 1),
    ];
    const out = suggestGithubEntries(events, [], new Set(["2026-11-29|a/done"]), [entry("2026-11-28", "GitHub: a/logged")], today);
    expect(out.map((g) => g.repo)).toEqual(["a/new"]);
  });

  it("ignores non-merge PR actions by relying on event typing", () => {
    const out = suggestGithubEntries([pr("2026-11-29", "a/site", "Opened")], [], new Set(), [], today);
    expect(out[0].prs).toBe(1);
  });

  it("counts a same-day opened+merged PR once", () => {
    const url = "https://github.com/a/site/pull/1";
    const open: GithubEvent = { type: "pr", date: "2026-11-29", repo: "a/site", commits: 0, title: "Ship it", url };
    const merge: GithubEvent = { type: "pr", date: "2026-11-29", repo: "a/site", commits: 0, title: "Ship it", url, merged: true };
    const out = suggestGithubEntries([open, merge], [], new Set(), [], today);
    expect(out[0].prs).toBe(1);
    expect(out[0].minutes).toBe(30);
  });

  it("does not treat a logged prefix repo as logged", () => {
    const out = suggestGithubEntries([push("2026-11-28", "a/site", 1)], [], new Set(), [entry("2026-11-28", "GitHub: a/site-admin")], today);
    expect(out).toHaveLength(1);
  });
});

describe("guessJob", () => {
  const jobs = [job("j1", "Personal OS"), job("j2", "Acme website")];
  it("matches the repo short name against job titles", () => {
    expect(guessJob("Dawe583/personal-os", jobs)).toBe("j1");
    expect(guessJob("me/acme-website", jobs)).toBe("j2");
    expect(guessJob("me/other", jobs)).toBeUndefined();
  });

  it("does not match a job whose title normalizes to nothing", () => {
    expect(guessJob("me/other", [job("j9", "")])).toBeUndefined();
  });
});

describe("githubNote", () => {
  it("builds a stable note from repo and titles", () => {
    expect(githubNote({ repo: "a/site", titles: [] })).toBe("GitHub: a/site");
    expect(githubNote({ repo: "a/site", titles: ["Ship it"] })).toBe("GitHub: a/site — Ship it");
  });
});
