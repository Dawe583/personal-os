import type { GithubEvent } from "./github";
import type { TimeEntry } from "./time";
import type { DayKey, ID, Job } from "./types";

/** Pure rules for turning GitHub activity into suggested draft time entries. */

export interface GithubSuggestion {
  /** Stable id: `${date}|${repo}` — dismissed/confirmed ids live in localStorage. */
  id: string;
  date: DayKey;
  repo: string;
  commits: number;
  prs: number;
  /** Up to three PR titles for the note preview. */
  titles: string[];
  minutes: number;
  jobId?: ID;
  /** PR urls/titles already counted, for dedupe across feed events. */
  prKeys: Set<string>;
}

const HANDLED_KEY = "personal-os:github-time-done:v1";
const MAX_SUGGESTION_AGE_DAYS = 30;
/** Rough effort estimate: 20 min per commit plus 30 min per PR touched, clamped per day+repo. */
const MIN_MINUTES = 15;
const MAX_MINUTES = 240;

export function handledGithubIds(): Set<string> {
  try {
    const v = JSON.parse(localStorage.getItem(HANDLED_KEY) ?? "[]");
    return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

export function markGithubHandled(id: string): Set<string> {
  const set = handledGithubIds();
  set.add(id);
  // Keep the marker list bounded; events older than the feed never reappear anyway.
  try { localStorage.setItem(HANDLED_KEY, JSON.stringify([...set].slice(-500))); } catch { /* storage unavailable */ }
  return set;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Best-effort repo → job match: the repo's short name equals or is contained in the job title (or vice versa). */
export function guessJob(repo: string, jobs: Job[]): ID | undefined {
  const short = norm(repo.split("/").pop() ?? repo);
  if (!short) return undefined;
  for (const j of jobs) {
    const title = norm(j.title);
    if (title && (title === short || title.includes(short) || short.includes(title))) return j.id;
  }
  return undefined;
}

export function githubNote(s: Pick<GithubSuggestion, "repo" | "titles">): string {
  const head = `GitHub: ${s.repo}`;
  const titles = s.titles.filter(Boolean);
  return titles.length ? `${head} — ${titles.join("; ")}`.slice(0, 500) : head;
}

/** Groups push/PR events into one suggestion per day and repo, newest first. */
export function suggestGithubEntries(events: GithubEvent[], jobs: Job[], handled: ReadonlySet<string>, entries: TimeEntry[], today: DayKey): GithubSuggestion[] {
  const groups = new Map<string, GithubSuggestion>();
  for (const e of events) {
    if (e.date > today) continue;
    const ageDays = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${e.date}T00:00:00Z`)) / 86_400_000);
    if (ageDays > MAX_SUGGESTION_AGE_DAYS) continue;
    const id = `${e.date}|${e.repo}`;
    let g = groups.get(id);
    if (!g) {
      g = { id, date: e.date, repo: e.repo, commits: 0, prs: 0, titles: [], minutes: 0, jobId: guessJob(e.repo, jobs), prKeys: new Set() };
      groups.set(id, g);
    }
    g.commits += e.commits;
    if (e.type === "pr") {
      // Opening and merging the same PR are two feed events but one piece of work.
      const key = e.url ?? e.title;
      if (key && g.prKeys.has(key)) continue;
      if (key) g.prKeys.add(key);
      g.prs += 1;
      if (e.title && !g.titles.includes(e.title) && g.titles.length < 3) g.titles.push(e.title);
    }
  }
  const out = [...groups.values()].filter((g) => {
    if (handled.has(g.id)) return false;
    // A day+repo already logged once (note prefix) counts as handled — covers entries from earlier versions or other devices.
    const head = `GitHub: ${g.repo}`;
    return !entries.some((e) => e.date === g.date && (e.note === head || e.note?.startsWith(`${head} —`)));
  });
  for (const g of out) g.minutes = Math.min(MAX_MINUTES, Math.max(MIN_MINUTES, g.commits * 20 + g.prs * 30));
  return out.sort((a, b) => b.date.localeCompare(a.date) || a.repo.localeCompare(b.repo));
}
