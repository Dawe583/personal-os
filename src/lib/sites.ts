import type { ID } from "./types";

/** Pure rules of Project status: watched sites, their uptime history and latest deploys. */

export interface SiteCheck {
  at: string;
  ok: boolean;
  /** HTTP status, 0 when the request failed or timed out. */
  status: number;
  ms: number;
}

export interface Site {
  id: ID;
  name: string;
  url: string;
  /** "owner/repo" whose GitHub deployments are shown (Vercel and Netlify post them there). */
  repo?: string;
  pinned: boolean;
  /** Newest last, capped at `MAX_CHECKS`. */
  checks: SiteCheck[];
  createdAt: string;
  updatedAt: string;
}

export const MAX_SITES = 50;
/** About two days of checks every five minutes, small enough for the unload copy in localStorage. */
export const MAX_CHECKS = 600;
/** How often the open screen checks again. */
export const CHECK_EVERY_MS = 5 * 60_000;
/** Slower than this counts as degraded. */
export const SLOW_MS = 1500;

const text = (v: unknown, max: number) => typeof v === "string" && v.length <= max;
const filled = (v: unknown, max = 200) => text(v, max) && (v as string).trim().length > 0;
const timestamp = (v: unknown) => typeof v === "string" && !Number.isNaN(Date.parse(v));
const REPO = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}$/;

export const validRepo = (v: unknown): v is string => typeof v === "string" && REPO.test(v);

/** Adds https:// when missing; returns undefined for anything that is not a public http(s) URL. */
export function normalizeUrl(input: string): string | undefined {
  const raw = input.trim();
  if (!raw) return;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
    if (url.protocol !== "https:" && url.protocol !== "http:") return;
    if (url.username || url.password || !/\.|^\[/.test(url.hostname)) return;
    if (privateHost(url.hostname)) return;
    url.hash = "";
    return url.toString();
  } catch {
    return;
  }
}

/** Hostnames and IP literals that must never be fetched by the server: loopback, private, link-local and metadata ranges. */
export function privateHost(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal")) return true;
  const v4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  if (h.includes(":")) {
    if (h === "::" || h === "::1") return true;
    const mapped = h.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return privateHost(mapped[1]);
    const hex = h.match(/^::(?:ffff:)?(?:0:)?([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (hex) {
      const [hi, lo] = [parseInt(hex[1], 16), parseInt(hex[2], 16)];
      return privateHost(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
    }
    return /^(fc|fd|fe8|fe9|fea|feb)/.test(h);
  }
  return false;
}

const validCheck = (v: unknown): v is SiteCheck => {
  if (!v || typeof v !== "object") return false;
  const c = v as Record<string, unknown>;
  return timestamp(c.at) && typeof c.ok === "boolean" && Number.isInteger(c.status) && (c.status as number) >= 0 && (c.status as number) < 1000
    && typeof c.ms === "number" && Number.isFinite(c.ms) && (c.ms as number) >= 0;
};

/** Same address apart from http vs https, so switching scheme keeps a site's history. */
export function sameSite(a: string, b: string): boolean {
  const strip = (u: string) => u.replace(/^https?:\/\//, "");
  return strip(a) === strip(b);
}

export function validSite(v: unknown): v is Site {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  const s = v as Record<string, unknown>;
  return filled(s.id, 100) && filled(s.name, 80) && typeof s.url === "string" && s.url.length <= 500 && normalizeUrl(s.url) === s.url
    && (s.repo === undefined || validRepo(s.repo)) && typeof s.pinned === "boolean"
    && Array.isArray(s.checks) && s.checks.every(validCheck)
    && timestamp(s.createdAt) && timestamp(s.updatedAt);
}

/** Appends a check, keeping the newest `MAX_CHECKS`. */
export function addCheck(site: Site, check: SiteCheck): Site {
  return { ...site, checks: [...site.checks, check].slice(-MAX_CHECKS) };
}

export type SiteState = "up" | "slow" | "down" | "unknown";

export function siteState(site: Pick<Site, "checks">): SiteState {
  const last = site.checks.at(-1);
  if (!last) return "unknown";
  if (!last.ok) return "down";
  return last.ms > SLOW_MS ? "slow" : "up";
}

/** Share of successful checks since `from`, or undefined without checks. */
export function uptime(checks: SiteCheck[], from?: Date): number | undefined {
  const inRange = from ? checks.filter((c) => Date.parse(c.at) >= from.getTime()) : checks;
  if (!inRange.length) return;
  return inRange.filter((c) => c.ok).length / inRange.length;
}

/** Median and 95th percentile response time of successful checks. */
export function latency(checks: SiteCheck[]): { p50: number; p95: number } | undefined {
  const ms = checks.filter((c) => c.ok).map((c) => c.ms).sort((a, b) => a - b);
  if (!ms.length) return;
  const mid = ms.length >> 1;
  const p50 = ms.length % 2 ? ms[mid] : (ms[mid - 1] + ms[mid]) / 2;
  return { p50: Math.round(p50), p95: Math.round(ms[Math.min(ms.length - 1, Math.floor(0.95 * ms.length))]) };
}

export interface Bucket {
  start: string;
  /** undefined when nothing was checked in the bucket. */
  uptime?: number;
  checks: number;
  failures: number;
  avgMs?: number;
}

/** Splits the last `count` periods of `hours` each (ending at `now`) into buckets, oldest first, for the status strip. */
export function buckets(checks: SiteCheck[], now: Date, count: number, hours: number): Bucket[] {
  const size = hours * 3600_000;
  const end = now.getTime();
  const out: Bucket[] = Array.from({ length: count }, (_, i) => ({ start: new Date(end - (count - i) * size).toISOString(), checks: 0, failures: 0 }));
  const sums = new Array<number>(count).fill(0);
  const oks = new Array<number>(count).fill(0);
  for (const c of checks) {
    const i = count - 1 - Math.floor((end - Date.parse(c.at)) / size);
    if (i < 0 || i >= count) continue;
    out[i].checks++;
    if (c.ok) { oks[i]++; sums[i] += c.ms; } else out[i].failures++;
  }
  return out.map((b, i) => (b.checks ? { ...b, uptime: oks[i] / b.checks, ...(oks[i] ? { avgMs: Math.round(sums[i] / oks[i]) } : {}) } : b));
}

export interface Incident {
  start: string;
  /** First successful check after it, undefined while still down. */
  end?: string;
  failures: number;
  status: number;
}

/** Runs of consecutive failed checks, newest first. */
export function incidents(checks: SiteCheck[]): Incident[] {
  const out: Incident[] = [];
  let open: Incident | undefined;
  for (const c of checks) {
    if (!c.ok) {
      if (open) open.failures++;
      else { open = { start: c.at, failures: 1, status: c.status }; out.push(open); }
    } else if (open) {
      open.end = c.at;
      open = undefined;
    }
  }
  return out.reverse();
}

/** Whether a site is due for a check. */
export const isDue = (site: Pick<Site, "checks">, now: Date) => {
  const last = site.checks.at(-1);
  return !last || now.getTime() - Date.parse(last.at) >= CHECK_EVERY_MS - 5_000;
};

/** Overall state: down beats slow beats up; unknown only when nothing has been checked. */
export function overall(sites: Pick<Site, "checks">[]): SiteState {
  const states = sites.map(siteState);
  if (states.includes("down")) return "down";
  if (states.includes("slow")) return "slow";
  return states.includes("up") ? "up" : "unknown";
}

export type DeployState = "success" | "failure" | "error" | "pending" | "in_progress" | "queued" | "inactive";

export interface Deploy {
  id: number;
  environment: string;
  ref: string;
  sha: string;
  createdAt: string;
  state: DeployState;
  url?: string;
  creator?: string;
}

const DEPLOY_STATES = new Set<string>(["success", "failure", "error", "pending", "in_progress", "queued", "inactive"]);

/** Maps a GitHub deployment plus its newest status. */
export function toDeploy(d: Record<string, unknown>, status?: Record<string, unknown>): Deploy {
  const state = String(status?.state ?? "pending");
  const url = status?.environment_url || status?.target_url;
  const creator = (d.creator as Record<string, unknown> | null)?.login;
  return {
    id: Number(d.id),
    environment: String(d.environment ?? "production"),
    ref: String(d.ref ?? ""),
    sha: String(d.sha ?? "").slice(0, 7),
    createdAt: String(d.created_at ?? ""),
    state: (DEPLOY_STATES.has(state) ? state : "pending") as DeployState,
    ...(typeof url === "string" && /^https?:\/\//.test(url) ? { url } : {}),
    ...(typeof creator === "string" ? { creator } : {}),
  };
}

/** Guesses "owner/repo" from a github.com URL, else undefined. */
export function repoFromInput(input: string): string | undefined {
  const raw = input.trim().replace(/^https?:\/\/(www\.)?github\.com\//i, "").replace(/\.git$/, "").replace(/\/+$/, "");
  const [owner, name] = raw.split("/");
  const repo = owner && name ? `${owner}/${name}` : "";
  return validRepo(repo) ? repo : undefined;
}

/** A short name from the URL's host, e.g. "app.example.com" → "app.example.com", "www.x.cz" → "x.cz". */
export const nameFromUrl = (url: string) => new URL(url).hostname.replace(/^www\./, "");
