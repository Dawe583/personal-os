import { fold } from "./domain";
import type { ID } from "./types";

/** Pure rules of Snippets: saved commands, code and prompts with placeholders and quick search. */

export const SNIPPET_KINDS = ["command", "code", "prompt", "text"] as const;
export type SnippetKind = (typeof SNIPPET_KINDS)[number];

export interface Snippet {
  id: ID;
  title: string;
  kind: SnippetKind;
  body: string;
  /** Highlighting hint for code, e.g. "ts" or "sql". */
  language?: string;
  tags: string[];
  pinned: boolean;
  /** How many times it was copied. */
  uses: number;
  lastUsedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export const MAX_SNIPPETS = 2000;
export const MAX_SNIPPET_BODY = 20_000;
export const MAX_SNIPPET_TAGS = 12;

const text = (v: unknown, max: number) => typeof v === "string" && v.length <= max;
const filled = (v: unknown, max = 200) => text(v, max) && (v as string).trim().length > 0;
const timestamp = (v: unknown) => typeof v === "string" && !Number.isNaN(Date.parse(v));
const TAG = /^[\p{L}\p{N}][\p{L}\p{N}_.+#-]{0,31}$/u;

export function validSnippet(v: unknown): v is Snippet {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  const s = v as Record<string, unknown>;
  return filled(s.id, 100) && filled(s.title) && SNIPPET_KINDS.includes(s.kind as SnippetKind)
    && filled(s.body, MAX_SNIPPET_BODY) && (s.language === undefined || (text(s.language, 20) && TAG.test(s.language as string)))
    && Array.isArray(s.tags) && s.tags.length <= MAX_SNIPPET_TAGS && s.tags.every((t) => typeof t === "string" && TAG.test(t))
    && new Set(s.tags).size === s.tags.length
    && typeof s.pinned === "boolean" && Number.isSafeInteger(s.uses) && (s.uses as number) >= 0
    && (s.lastUsedAt === undefined || timestamp(s.lastUsedAt)) && timestamp(s.createdAt) && timestamp(s.updatedAt);
}

/** Lower-cases, strips "#" and spaces, and drops duplicates or invalid tags. */
export function normalizeTags(input: string | string[]): string[] {
  const raw = Array.isArray(input) ? input : input.split(/[\s,]+/);
  const out: string[] = [];
  for (const t of raw) {
    const tag = t.trim().replace(/^#+/, "").toLocaleLowerCase();
    if (tag && TAG.test(tag) && !out.includes(tag)) out.push(tag);
  }
  return out.slice(0, MAX_SNIPPET_TAGS);
}

// Not after "=": `prop={{ x }}` is a JSX object, not a fill-in.
const PLACEHOLDER = /(?<!=)\{\{\s*([\p{L}\p{N}_-][\p{L}\p{N}_ -]{0,39}?)\s*(?:=\s*([^}]*?)\s*)?\}\}/gu;

export interface Placeholder { name: string; fallback?: string }

/** `{{name}}` or `{{name=default}}` placeholders in order of first appearance. */
export function placeholders(body: string): Placeholder[] {
  const seen = new Map<string, Placeholder>();
  for (const m of body.matchAll(PLACEHOLDER)) {
    const name = m[1].trim();
    const prev = seen.get(name);
    if (!prev) seen.set(name, m[2] ? { name, fallback: m[2] } : { name });
    else if (prev.fallback === undefined && m[2]) prev.fallback = m[2];
  }
  return [...seen.values()];
}

/** Names without a default that are still blank, in order. */
export function missingValues(body: string, values: Record<string, string>): string[] {
  return placeholders(body).filter((p) => p.fallback === undefined && !(Object.hasOwn(values, p.name) && values[p.name].trim())).map((p) => p.name);
}

/** Replaces placeholders with values, then their defaults; unfilled ones stay as written. */
export function fillPlaceholders(body: string, values: Record<string, string>): string {
  const fallbacks = new Map(placeholders(body).map((p) => [p.name, p.fallback]));
  return body.replace(PLACEHOLDER, (all, raw: string) => {
    const name = raw.trim();
    const value = Object.hasOwn(values, name) && values[name].length ? values[name] : fallbacks.get(name);
    return value ?? all;
  });
}

/** Recently and often used snippets rank higher: uses decay with a 14-day half-life. */
export function frecency(s: Snippet, now: number = Date.now()): number {
  if (!s.uses) return 0;
  const days = s.lastUsedAt ? Math.max(0, (now - Date.parse(s.lastUsedAt)) / 86_400_000) : 365;
  return s.uses * 0.5 ** (days / 14);
}

/** Subsequence match score of `q` in `s`; contiguous and word-start hits score higher. 0 = no match. */
function fuzzy(s: string, q: string): number {
  const at = s.indexOf(q);
  if (at >= 0) return 100 + (at === 0 || /[\s/_.-]/.test(s[at - 1]) ? 50 : 0) - Math.min(at, 40);
  let score = 0;
  let i = 0;
  let run = 0;
  for (const c of q) {
    const j = s.indexOf(c, i);
    if (j < 0) return 0;
    run = j === i ? run + 1 : 0;
    score += 1 + run * 2 + (j === 0 || /[\s/_.-]/.test(s[j - 1]) ? 3 : 0);
    i = j + 1;
  }
  return score;
}

export interface SnippetFilter { query?: string; kind?: SnippetKind; tag?: string }

/**
 * Ranks snippets for the search box. Every word must hit the title, a tag or the body;
 * title hits weigh most. Without a query: pinned first, then frecency, then newest.
 */
export function searchSnippets(list: Snippet[], filter: SnippetFilter = {}, now: number = Date.now()): Snippet[] {
  const words = fold(filter.query ?? "").split(/\s+/).filter(Boolean);
  const scored: { s: Snippet; score: number }[] = [];
  for (const s of list) {
    if (filter.kind && s.kind !== filter.kind) continue;
    if (filter.tag && !s.tags.includes(filter.tag)) continue;
    let score = 0;
    if (words.length) {
      const title = fold(s.title);
      const tags = fold(s.tags.join(" "));
      const body = fold(s.body);
      let ok = true;
      for (const w of words) {
        const hit = Math.max(fuzzy(title, w) * 3, tags.includes(w.replace(/^#/, "")) ? 200 : 0, body.includes(w) ? 60 : 0);
        if (!hit) { ok = false; break; }
        score += hit;
      }
      if (!ok) continue;
    }
    scored.push({ s, score: score + (s.pinned ? 1000 : 0) + Math.min(frecency(s, now), 50) });
  }
  return scored.sort((a, b) => b.score - a.score || b.s.updatedAt.localeCompare(a.s.updatedAt)).map((x) => x.s);
}

/** Tags by how many snippets use them. */
export function snippetTags(list: Snippet[]): { tag: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const s of list) for (const t of s.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
  return [...counts].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

/** Guesses the kind from what was pasted: a shell line, code, or prose. */
export function guessKind(body: string): SnippetKind {
  const t = body.trim();
  if (/^(\$ |sudo |git |npm |npx |pnpm |yarn |bun |docker |kubectl |curl |ssh |cd |ls |brew |pip |python3? |node |make |gh |vercel |supabase )/.test(t) && t.split("\n").length <= 5) return "command";
  if (/^(you are|act as|jsi |napiš|write|summari[sz]e|explain)/im.test(t)) return "prompt";
  if (/[{};]\s*$|^\s*(import|export|const|let|function|def|class|select|SELECT|<\w+)/m.test(t)) return "code";
  if (/\{\{.+\}\}/.test(t)) return "prompt";
  return "text";
}

/** Shell commands copy without a leading "$ " prompt marker. */
export function copyText(s: Pick<Snippet, "kind" | "body">, values: Record<string, string> = {}): string {
  return fillPlaceholders(s.kind === "command" ? s.body.replace(/^\$ /gm, "") : s.body, values);
}

export type BodyPart = { text: string } | { name: string; fallback?: string; raw: string };

/** Splits a body into plain text and placeholders, for highlighting. */
export function bodyParts(body: string): BodyPart[] {
  const parts: BodyPart[] = [];
  let at = 0;
  for (const m of body.matchAll(PLACEHOLDER)) {
    if (m.index > at) parts.push({ text: body.slice(at, m.index) });
    parts.push(m[2] ? { name: m[1].trim(), fallback: m[2], raw: m[0] } : { name: m[1].trim(), raw: m[0] });
    at = m.index + m[0].length;
  }
  if (at < body.length) parts.push({ text: body.slice(at) });
  return parts;
}
