import { githubToken } from "./github-client";
import { toDeploy, type Deploy, type SiteCheck } from "./sites";

/** Browser side of Project status: uptime probes through our API and deploys straight from GitHub. */

const DEPLOYS_KEY = "personal-os:deploys:v1";
export const DEPLOYS_TTL = 10 * 60_000;

/** One uptime check, or undefined when our own API could not be reached (offline, rate-limited, server error) so no outage is recorded for the site. */
export async function probe(url: string): Promise<SiteCheck | undefined> {
  const at = new Date().toISOString();
  try {
    const res = await fetch(`/api/status/check?url=${encodeURIComponent(url)}`, { cache: "no-store", signal: AbortSignal.timeout(15_000) });
    if (res.status === 400) return { at, ok: false, status: 0, ms: 0 };
    if (!res.ok) return;
    const body = (await res.json()) as { ok?: boolean; status?: number; ms?: number };
    return { at, ok: !!body.ok, status: Number(body.status) || 0, ms: Math.max(0, Number(body.ms) || 0) };
  } catch {
    return;
  }
}

interface CachedDeploys { fetchedAt: string; deploys: Deploy[]; account: string }

/** Short hash of the GitHub token, so deploys fetched with one account are never shown for another. */
function account(token = githubToken()): string {
  if (!token) return "";
  let h = 2166136261;
  for (let i = 0; i < token.length; i++) h = Math.imul(h ^ token.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

function writeCache(repo: string, entry?: CachedDeploys) {
  const all = readCache();
  if (entry) all[repo] = entry; else delete all[repo];
  try { localStorage.setItem(DEPLOYS_KEY, JSON.stringify(all)); } catch { /* the offline copy is optional */ }
}

function readCache(): Record<string, CachedDeploys> {
  try { return JSON.parse(localStorage.getItem(DEPLOYS_KEY) ?? "{}") as Record<string, CachedDeploys>; } catch { return {}; }
}

export function cachedDeploys(repo: string): CachedDeploys | undefined {
  const entry = readCache()[repo];
  return entry && typeof entry.account === "string" && entry.account === account() ? entry : undefined;
}

const gh = async <T,>(path: string, token: string): Promise<T> => {
  const res = await fetch(`https://api.github.com${path}`, { headers: { Accept: "application/vnd.github+json", ...(token ? { Authorization: `Bearer ${token}` } : {}) } });
  if (!res.ok) throw new Error(res.status === 404 || res.status === 401 ? "not-found" : res.status === 403 || res.status === 429 ? "rate-limit" : "github");
  return (await res.json()) as T;
};

/** Latest deployments of a repo with each one's newest status (about seven requests), cached for ten minutes. */
export async function fetchDeploys(repo: string, force = false): Promise<CachedDeploys> {
  const cached = cachedDeploys(repo);
  if (!force && cached && Date.now() - Date.parse(cached.fetchedAt) < DEPLOYS_TTL) return cached;
  const token = githubToken();
  const list = await gh<Record<string, unknown>[]>(`/repos/${repo}/deployments?per_page=6`, token).catch((e: Error) => {
    if (e.message === "not-found") writeCache(repo);
    throw e;
  });
  const deploys = await Promise.all(list.map(async (d) => {
    const statuses = await gh<Record<string, unknown>[]>(`/repos/${repo}/deployments/${Number(d.id)}/statuses?per_page=1`, token)
      // A deployment deleted mid-refresh has no statuses; it must not read as a missing repo.
      .catch((e: Error) => { if (e.message === "not-found") return []; throw e; });
    return toDeploy(d, statuses[0]);
  }));
  const next = { fetchedAt: new Date().toISOString(), deploys, account: account(token) };
  writeCache(repo, next);
  return next;
}
