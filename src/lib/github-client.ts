import { addDays, dayKey } from "./dates";
import { toItem, toRepo, toUser, type ContributionDay, type GithubSnapshot } from "./github";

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

type Search = { items: Record<string, unknown>[] };
const search = (q: string, token: string) => api<Search>(`/search/issues?q=${encodeURIComponent(q)}&sort=updated&order=desc&per_page=30`, token).then((r) => r.items.map(toItem));

/** Fetches the overview from GitHub (about six requests) and keeps it for offline use. */
export async function fetchSnapshot(login: string, token = githubToken()): Promise<GithubSnapshot> {
  const user = toUser(await api<Record<string, unknown>>(token ? "/user" : `/users/${login}`, token).then((u) => (token && String(u.login).toLowerCase() !== login.toLowerCase() ? api<Record<string, unknown>>(`/users/${login}`, token) : u)));
  const since = addDays(dayKey(), -30);
  const [repos, openPrs, mergedPrs, issues, reviews, days] = await Promise.all([
    api<Record<string, unknown>[]>(`/users/${user.login}/repos?sort=pushed&per_page=100&type=owner`, token).then((r) => r.map(toRepo)),
    search(`is:pr is:open author:${user.login}`, token),
    search(`is:pr is:merged author:${user.login} merged:>=${since}`, token),
    search(`is:issue is:open involves:${user.login}`, token),
    token ? search(`is:pr is:open review-requested:${user.login}`, token) : Promise.resolve(undefined),
    calendar(user.login),
  ]);
  const snapshot: GithubSnapshot = { login: user.login, fetchedAt: new Date().toISOString(), user, repos, openPrs, mergedPrs, issues, ...(reviews ? { reviews } : {}), ...(days ? { calendar: days } : {}) };
  try { localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(snapshot)); } catch { /* full storage only loses the offline copy */ }
  return snapshot;
}
