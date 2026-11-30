import { addDays, dayKey } from "./dates";
import { toEvent, toItem, toRepo, toUser, type ContributionDay, type GithubEvent, type GithubRepo, type GithubSnapshot } from "./github";

const SNAPSHOT_KEY = "personal-os:github:v1";
const TOKEN_KEY = "personal-os:github-token:v1";
/** A snapshot younger than this is shown without asking GitHub again. */
export const GITHUB_FRESH_MS = 10 * 60_000;

export class GithubError extends Error {
  constructor(readonly code: "not_found" | "rate_limited" | "unauthorized" | "network", readonly resetAt?: number) {
    super(code);
  }
}

/** The token lives on this device only: it is never part of a backup or sync. */
export const githubToken = () => { try { return localStorage.getItem(TOKEN_KEY) ?? ""; } catch { return ""; } };
export function setGithubToken(token: string) {
  try { if (token.trim()) localStorage.setItem(TOKEN_KEY, token.trim()); else localStorage.removeItem(TOKEN_KEY); } catch { /* storage unavailable */ }
}

export function cachedSnapshot(login: string): GithubSnapshot | undefined {
  try {
    const s = JSON.parse(localStorage.getItem(SNAPSHOT_KEY) ?? "null") as GithubSnapshot | null;
    return s && s.login.toLowerCase() === login.toLowerCase() ? s : undefined;
  } catch {
    return undefined;
  }
}

export function clearSnapshot() {
  try { localStorage.removeItem(SNAPSHOT_KEY); } catch { /* storage unavailable */ }
}

async function api<T>(path: string, token: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`https://api.github.com${path}`, { headers: { Accept: "application/vnd.github+json", ...(token ? { Authorization: `Bearer ${token}` } : {}) } });
  } catch {
    throw new GithubError("network");
  }
  if (res.status === 404) throw new GithubError("not_found");
  if (res.status === 401) throw new GithubError("unauthorized");
  if (res.status === 403 || res.status === 429) throw new GithubError("rate_limited", Number(res.headers.get("x-ratelimit-reset")) * 1000 || undefined);
  if (!res.ok) throw new GithubError("network");
  return res.json() as Promise<T>;
}

async function calendar(login: string): Promise<ContributionDay[] | undefined> {
  try {
    const res = await fetch(`/api/github/contributions?user=${encodeURIComponent(login)}`);
    return res.ok ? ((await res.json()) as { days: ContributionDay[] }).days : undefined;
  } catch {
    return undefined;
  }
}

type Search = { total_count: number; items: Record<string, unknown>[] };
const search = (q: string, token: string) => api<Search>(`/search/issues?q=${encodeURIComponent(q)}&sort=updated&order=desc&per_page=50`, token).then((r) => ({ items: r.items.map(toItem), total: r.total_count ?? r.items.length }));

/** Own repositories by latest push, up to 300; with the owner's token this includes private ones. */
async function repositories(login: string, token: string, own: boolean): Promise<GithubRepo[]> {
  const base = own ? "/user/repos?affiliation=owner&sort=pushed&per_page=100" : `/users/${login}/repos?sort=pushed&per_page=100&type=owner`;
  const out: GithubRepo[] = [];
  for (let page = 1; page <= 3; page++) {
    const batch = await api<Record<string, unknown>[]>(`${base}&page=${page}`, token);
    out.push(...batch.map(toRepo));
    if (batch.length < 100) break;
  }
  return out;
}

/** Recent push/PR events for time suggestions; two pages, best-effort (undefined on any failure). */
async function events(login: string, token: string): Promise<GithubEvent[] | undefined> {
  try {
    const out: GithubEvent[] = [];
    for (let page = 1; page <= 2; page++) {
      const batch = await api<Record<string, unknown>[]>(`/users/${login}/events?per_page=100&page=${page}`, token);
      for (const raw of batch) { const e = toEvent(raw); if (e) out.push(e); }
      if (batch.length < 100) break;
    }
    return out;
  } catch {
    return undefined;
  }
}

/** Keeps the overview for offline use. */
export function saveSnapshot(snapshot: GithubSnapshot): void {
  try { localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(snapshot)); } catch { /* full storage only loses the offline copy */ }
}

/** Fetches the overview from GitHub (about six requests); the caller saves it with `saveSnapshot`. */
export async function fetchSnapshot(login: string, token = githubToken()): Promise<GithubSnapshot> {
  const me = token ? await api<Record<string, unknown>>("/user", token) : undefined;
  const own = !!me && String(me.login).toLowerCase() === login.toLowerCase();
  const user = toUser(own ? me! : await api<Record<string, unknown>>(`/users/${login}`, token));
  const since = addDays(dayKey(), -30);
  const [repos, openPrs, mergedPrs, issues, reviews, days, activity] = await Promise.all([
    repositories(user.login, token, own),
    search(`is:pr is:open author:${user.login}`, token),
    search(`is:pr is:merged author:${user.login} merged:>=${since}`, token),
    search(`is:issue is:open involves:${user.login}`, token),
    token ? search(`is:pr is:open review-requested:${user.login}`, token) : Promise.resolve(undefined),
    calendar(user.login),
    events(user.login, token),
  ]);
  const totals = { openPrs: openPrs.total, mergedPrs: mergedPrs.total, issues: issues.total, ...(reviews ? { reviews: reviews.total } : {}) };
  const snapshot: GithubSnapshot = { login: user.login, fetchedAt: new Date().toISOString(), user, repos, openPrs: openPrs.items, mergedPrs: mergedPrs.items, issues: issues.items, ...(reviews ? { reviews: reviews.items } : {}), totals, ...(days ? { calendar: days } : {}), ...(activity ? { activity } : {}) };
  return snapshot;
}
