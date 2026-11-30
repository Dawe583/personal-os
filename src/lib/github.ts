import { addDays, dayKey, diffDays } from "./dates";
import type { DayKey } from "./types";

/** GitHub's own login rule: 1–39 letters, digits or single inner hyphens. */
export const GITHUB_LOGIN = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i;
export const validGithubLogin = (v: unknown): v is string => typeof v === "string" && GITHUB_LOGIN.test(v);

export interface ContributionDay { date: DayKey; count: number; level: 0 | 1 | 2 | 3 | 4 }

export interface GithubUser { login: string; name?: string; avatar: string; bio?: string; url: string; repos: number; followers: number; following: number }
export interface GithubRepo { name: string; url: string; description?: string; language?: string; stars: number; forks: number; issues: number; pushedAt: string; fork: boolean; archived: boolean; private: boolean }
export interface GithubItem { title: string; url: string; number: number; repo: string; updatedAt: string; createdAt: string; closedAt?: string; draft: boolean; comments: number }

export interface GithubSnapshot {
  login: string;
  fetchedAt: string;
  user: GithubUser;
  repos: GithubRepo[];
  openPrs: GithubItem[];
  mergedPrs: GithubItem[];
  issues: GithubItem[];
  /** Only with a token: PRs waiting for the user's review. */
  reviews?: GithubItem[];
  /** Full search counts; the lists hold only the most recent matches. */
  totals?: Partial<Record<"openPrs" | "mergedPrs" | "issues" | "reviews", number>>;
  /** Missing when github.com could not be reached for the calendar. */
  calendar?: ContributionDay[];
  /** Push and pull-request events (last ~2 pages of the event feed); missing when unreachable or on old caches. */
  activity?: GithubEvent[];
}

/** One GitHub event relevant to worked time. */
export interface GithubEvent {
  type: "push" | "pr";
  date: DayKey;
  repo: string;              // "owner/name"
  commits: number;           // push payload size; 0 for PR events
  title?: string;            // PR title
  url?: string;
  merged?: boolean;
}

/** Reads the day cells and their tooltips from github.com/users/<login>/contributions. */
export function parseContributions(html: string): ContributionDay[] {
  const counts = new Map<string, number>();
  for (const m of html.matchAll(/<tool-tip\b[^>]*\bfor="([^"]+)"[^>]*>([^<]*)<\/tool-tip>/g)) {
    const n = /^\s*([\d,.\s]+)\s+contribution/i.exec(m[2]);
    counts.set(m[1], n ? Number(n[1].replace(/[,.\s]/g, "")) : 0);
  }
  const days: ContributionDay[] = [];
  for (const m of html.matchAll(/<td\b[^>]*ContributionCalendar-day[^>]*>/g)) {
    const tag = m[0];
    const date = /data-date="(\d{4}-\d{2}-\d{2})"/.exec(tag)?.[1];
    const level = Number(/data-level="([0-4])"/.exec(tag)?.[1] ?? 0) as ContributionDay["level"];
    const id = /\bid="([^"]+)"/.exec(tag)?.[1];
    if (!date) continue;
    days.push({ date, level, count: (id ? counts.get(id) : undefined) ?? (level ? 1 : 0) });
  }
  return days.sort((a, b) => a.date.localeCompare(b.date));
}

export interface ContributionStats { total: number; current: number; longest: number; best?: ContributionDay; activeDays: number; weekdays: number[]; last7: number; prev7: number }

export function contributionStats(days: ContributionDay[], today: DayKey): ContributionStats {
  const byDate = new Map(days.map((d) => [d.date, d.count]));
  const count = (k: DayKey) => byDate.get(k) ?? 0;
  let longest = 0;
  let run = 0;
  let prev: DayKey | undefined;
  let best: ContributionDay | undefined;
  const weekdays = Array<number>(7).fill(0);
  for (const d of days) {
    if (d.count > 0) {
      run = prev && diffDays(d.date, prev) === 1 ? run + 1 : 1;
      prev = d.date;
      longest = Math.max(longest, run);
      if (!best || d.count > best.count) best = d;
    }
    weekdays[new Date(`${d.date}T12:00:00Z`).getUTCDay()] += d.count;
  }
  // A streak still counts when today has nothing yet.
  let current = 0;
  for (let k = count(today) ? today : addDays(today, -1); count(k) > 0; k = addDays(k, -1)) current++;
  const sum = (from: number, to: number) => { let s = 0; for (let i = from; i < to; i++) s += count(addDays(today, -i)); return s; };
  return { total: days.reduce((s, d) => s + d.count, 0), current, longest, best, activeDays: days.filter((d) => d.count > 0).length, weekdays, last7: sum(0, 7), prev7: sum(7, 14) };
}

/** Weeks (columns of seven days, Sunday first, as on GitHub) for the heatmap. */
export function calendarWeeks(days: ContributionDay[]): (ContributionDay | undefined)[][] {
  if (!days.length) return [];
  const weeks: (ContributionDay | undefined)[][] = [];
  let week: (ContributionDay | undefined)[] = Array(new Date(`${days[0].date}T12:00:00Z`).getUTCDay()).fill(undefined);
  for (const d of days) {
    week.push(d);
    if (week.length === 7) { weeks.push(week); week = []; }
  }
  if (week.length) weeks.push(week);
  return weeks;
}

/** Share of the user's own, non-fork repositories per language, largest first. */
export function languageShare(repos: GithubRepo[]): { language: string; count: number; share: number }[] {
  const own = repos.filter((r) => !r.fork && r.language);
  const counts = new Map<string, number>();
  for (const r of own) counts.set(r.language!, (counts.get(r.language!) ?? 0) + 1);
  return [...counts].map(([language, count]) => ({ language, count, share: count / own.length })).sort((a, b) => b.count - a.count || a.language.localeCompare(b.language));
}

const LANGUAGE_COLORS: Record<string, string> = { TypeScript: "#3178c6", JavaScript: "#f1e05a", Python: "#3572A5", Rust: "#dea584", Go: "#00ADD8", Swift: "#F05138", Kotlin: "#A97BFF", Java: "#b07219", "C#": "#178600", "C++": "#f34b7d", C: "#555555", HTML: "#e34c26", CSS: "#663399", SCSS: "#c6538c", Shell: "#89e051", PHP: "#4F5D95", Ruby: "#701516", Dart: "#00B4AB", Vue: "#41b883", Svelte: "#ff3e00", "Jupyter Notebook": "#DA5B0B", Lua: "#000080", Solidity: "#AA6746", MDX: "#fcb32c" };
export function languageColor(language: string): string {
  return LANGUAGE_COLORS[language] ?? `oklch(0.65 0.13 ${[...language].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7)})`;
}

type Raw = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v : undefined);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

export function toUser(r: Raw): GithubUser {
  return { login: String(r.login), name: str(r.name), avatar: String(r.avatar_url ?? ""), bio: str(r.bio), url: String(r.html_url ?? `https://github.com/${r.login}`), repos: num(r.public_repos) + num(r.total_private_repos), followers: num(r.followers), following: num(r.following) };
}

export function toRepo(r: Raw): GithubRepo {
  return { name: String(r.full_name ?? r.name), url: String(r.html_url), description: str(r.description), language: str(r.language), stars: num(r.stargazers_count), forks: num(r.forks_count), issues: num(r.open_issues_count), pushedAt: String(r.pushed_at ?? r.updated_at ?? ""), fork: r.fork === true, archived: r.archived === true, private: r.private === true };
}

export function toItem(r: Raw): GithubItem {
  const pr = (r.pull_request ?? {}) as Raw;
  return { title: String(r.title), url: String(r.html_url), number: num(r.number), repo: String(r.repository_url ?? "").replace(/^https:\/\/api\.github\.com\/repos\//, ""), updatedAt: String(r.updated_at), createdAt: String(r.created_at), closedAt: str(pr.merged_at) ?? str(r.closed_at), draft: r.draft === true, comments: num(r.comments) };
}

/** One raw /users/<login>/events item → a time-relevant event; others return undefined. */
export function toEvent(r: Raw): GithubEvent | undefined {
  const repo = String((r.repo as Raw | undefined)?.name ?? "");
  const stamp = Date.parse(String(r.created_at ?? ""));
  if (!repo || !Number.isFinite(stamp)) return undefined;
  const date = dayKey(new Date(stamp));
  if (r.type === "PushEvent") {
    const payload = (r.payload ?? {}) as Raw;
    // The events feed sometimes omits size/commits; a PushEvent still means at least one commit.
    const commits = num(payload.size) || (Array.isArray(payload.commits) ? payload.commits.length : 0) || 1;
    return { type: "push", date, repo, commits };
  }
  if (r.type === "PullRequestEvent") {
    const payload = (r.payload ?? {}) as Raw;
    const action = String(payload.action ?? "");
    const pr = (payload.pull_request ?? {}) as Raw;
    const merged = action === "closed" && pr.merged === true;
    if (action !== "opened" && !merged) return undefined;
    return { type: "pr", date, repo, commits: 0, title: str(pr.title), url: str(pr.html_url), merged };
  }
  return undefined;
}

/** Days a PR or issue has been waiting since it was opened. */
export const ageDays = (item: Pick<GithubItem, "createdAt">, today: DayKey) => Math.max(0, diffDays(today, item.createdAt.slice(0, 10)));
