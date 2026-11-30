import { describe, expect, it } from "vitest";
import { ageDays, calendarWeeks, contributionStats, languageShare, parseContributions, toEvent, toItem, validGithubLogin, type ContributionDay, type GithubRepo } from "./github";

const cell = (i: number, date: string, level: number) => `<td tabindex="0" data-ix="${i}" style="width: 11px" data-date="${date}" id="contribution-day-component-${i}" data-level="${level}" role="gridcell" class="ContributionCalendar-day"></td>`;
const tip = (i: number, text: string) => `<tool-tip id="t${i}" for="contribution-day-component-${i}" popover="manual" class="sr-only">${text}</tool-tip>`;
const day = (date: string, count: number): ContributionDay => ({ date, count, level: count ? 2 : 0 });
const repo = (over: Partial<GithubRepo>): GithubRepo => ({ name: "a/b", url: "", stars: 0, forks: 0, issues: 0, pushedAt: "", fork: false, archived: false, private: false, ...over });

describe("github", () => {
  it("accepts only GitHub-shaped logins", () => {
    expect(["Dawe583", "a", "my-name"].every(validGithubLogin)).toBe(true);
    expect(["", "-a", "a-", "a--b", "a/b", "x".repeat(40), 5].some(validGithubLogin)).toBe(false);
  });

  it("reads days, levels and counts from the contribution calendar", () => {
    const html = cell(1, "2026-11-02", 3) + cell(0, "2026-11-01", 0) + cell(2, "2026-11-03", 1) + tip(0, "No contributions on November 1st.") + tip(1, "1,204 contributions on November 2nd.") + tip(2, "1 contribution on November 3rd.");
    expect(parseContributions(html)).toEqual([{ date: "2026-11-01", count: 0, level: 0 }, { date: "2026-11-02", count: 1204, level: 3 }, { date: "2026-11-03", count: 1, level: 1 }]);
    expect(parseContributions("<td class=\"ContributionCalendar-day\" data-date=\"2026-01-01\" data-level=\"2\">")[0].count).toBe(1);
  });

  it("counts streaks, the best day and the last two weeks", () => {
    const days = ["2026-11-10", "2026-11-11", "2026-11-12", "2026-11-14", "2026-11-15", "2026-11-16", "2026-11-17", "2026-11-18"].map((d, i) => day(d, i + 1));
    const s = contributionStats([...days, day("2026-11-19", 0)], "2026-11-19");
    expect(s).toMatchObject({ total: 36, current: 5, longest: 5, activeDays: 8, last7: 30, prev7: 6 });
    expect(s.best?.date).toBe("2026-11-18");
    expect(contributionStats(days, "2026-11-20").current).toBe(0);
    expect(s.weekdays.reduce((a, b) => a + b, 0)).toBe(36);
  });

  it("lays days out in Sunday-first weeks", () => {
    const weeks = calendarWeeks([day("2026-11-18", 1), day("2026-11-19", 0), day("2026-11-20", 0), day("2026-11-21", 0), day("2026-11-22", 2)]);
    expect(weeks).toHaveLength(2);
    expect(weeks[0].slice(0, 3)).toEqual([undefined, undefined, undefined]);
    expect(weeks[1][0]?.date).toBe("2026-11-22");
  });

  it("shares languages across own repositories", () => {
    const share = languageShare([repo({ language: "TypeScript" }), repo({ language: "TypeScript" }), repo({ language: "Go" }), repo({ language: "Go", fork: true }), repo({})]);
    expect(share).toEqual([{ language: "TypeScript", count: 2, share: 2 / 3 }, { language: "Go", count: 1, share: 1 / 3 }]);
  });

  it("keeps push events whose payload omits size and commits", () => {
    const ev = toEvent({ type: "PushEvent", created_at: "2026-11-29T10:00:00Z", repo: { name: "a/site" }, payload: {} });
    expect(ev).toMatchObject({ type: "push", date: "2026-11-29", repo: "a/site", commits: 1 });
  });

  it("maps search results and their age", () => {
    const item = toItem({ title: "Fix", html_url: "https://github.com/a/b/pull/3", number: 3, repository_url: "https://api.github.com/repos/a/b", created_at: "2026-11-10T08:00:00Z", updated_at: "2026-11-12T08:00:00Z", draft: true, comments: 2, pull_request: { merged_at: "2026-11-12T09:00:00Z" } });
    expect(item).toMatchObject({ repo: "a/b", number: 3, draft: true, closedAt: "2026-11-12T09:00:00Z" });
    expect(ageDays(item, "2026-11-17")).toBe(7);
  });
});
