import { fold } from "./domain";
import { decisionHref } from "./decisions";
import type { AppData, ID } from "./types";

/** Module records Spotlight finds besides tasks and notes, which keep their own richer rows. */
export type SearchKind =
  | "person" | "document" | "snippet" | "contract" | "invoice" | "job" | "offer" | "launch" | "meeting"
  | "project" | "habit" | "goal" | "journal" | "book" | "asset" | "expense" | "trip" | "subscription" | "site" | "decision";

export type SearchData = Pick<
  AppData,
  | "people" | "documents" | "snippets" | "contracts" | "invoices" | "jobs" | "offers" | "launches" | "meetings"
  | "projects" | "habits" | "goals" | "diary" | "learning" | "assets" | "expenses" | "trips" | "budget" | "sites" | "decisions"
>;

export interface SearchHit {
  kind: SearchKind;
  id: ID;
  title: string;
  sub?: string;
  /** Where Enter jumps; detail pages that support it open on the record itself. */
  href: string;
  score: number;
}

/** The module page each kind lives on, also used for its group's label and icon. */
export const SEARCH_HOME: Record<SearchKind, string> = {
  person: "/people", document: "/documents", snippet: "/snippets", contract: "/contracts", invoice: "/invoices",
  job: "/jobs", offer: "/offers", launch: "/launches", meeting: "/meet", project: "/tasks", habit: "/habits",
  goal: "/habits", journal: "/journal", book: "/learning", asset: "/assets", expense: "/expenses", trip: "/trips",
  subscription: "/subscriptions", site: "/status", decision: "/decision-lab",
};

interface Source { kind: SearchKind; id: ID; title: string; sub?: string; rest?: string; href?: string }

const opt = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(" · ") || undefined;
const q = (key: string, id: ID) => `?${key}=${encodeURIComponent(id)}`;

function sources(d: SearchData): Source[] {
  return [
    ...d.people.map((x) => ({ kind: "person" as const, id: x.id, title: x.name, sub: opt(x.email, x.phone), rest: x.notes, href: `/people${q("id", x.id)}` })),
    ...d.documents.map((x) => ({ kind: "document" as const, id: x.id, title: x.title, sub: opt(x.provider, x.expires), rest: x.number, href: `/documents${q("id", x.id)}` })),
    ...d.snippets.map((x) => ({ kind: "snippet" as const, id: x.id, title: x.title, sub: x.tags.map((t) => `#${t}`).join(" ") || undefined, rest: x.body, href: `/snippets${q("id", x.id)}` })),
    ...d.decisions.map((x) => ({ kind: "decision" as const, id: x.id, title: x.question, rest: opt(x.experiment, x.review?.learning), href: decisionHref(x.id) })),
    ...d.contracts.map((x) => ({ kind: "contract" as const, id: x.id, title: x.title, sub: x.client })),
    ...d.invoices.map((x) => ({ kind: "invoice" as const, id: x.id, title: `${x.number} · ${x.client}`, sub: x.description })),
    ...d.jobs.map((x) => ({ kind: "job" as const, id: x.id, title: x.title, sub: x.client, rest: x.baselineScope, href: `/jobs${q("job", x.id)}` })),
    ...d.offers.map((x) => ({ kind: "offer" as const, id: x.id, title: x.title, sub: x.client, rest: `${x.inquiry} ${x.scope}`, href: `/offers${q("offer", x.id)}` })),
    ...d.launches.map((x) => ({ kind: "launch" as const, id: x.id, title: x.title, sub: x.client, href: `/launches${q("run", x.id)}` })),
    ...d.meetings.map((x) => ({ kind: "meeting" as const, id: x.id, title: x.title, sub: x.startsAt.slice(0, 10), rest: x.agenda })),
    ...d.projects.filter((x) => !x.archived).map((x) => ({ kind: "project" as const, id: x.id, title: x.name, rest: x.note })),
    ...d.habits.filter((x) => !x.archived).map((x) => ({ kind: "habit" as const, id: x.id, title: `${x.emoji} ${x.name}`.trim() })),
    ...d.goals.map((x) => ({ kind: "goal" as const, id: x.id, title: x.title, sub: x.why })),
    ...d.diary.map((x) => ({ kind: "journal" as const, id: x.id, title: x.text.split("\n")[0].slice(0, 80), sub: x.date, rest: x.text })),
    ...d.learning.books.map((x) => ({ kind: "book" as const, id: x.id, title: x.title, sub: x.author })),
    ...d.assets.map((x) => ({ kind: "asset" as const, id: x.id, title: x.name, sub: x.supplier, rest: x.serial })),
    ...d.expenses.filter((x) => x.vendor || x.note).map((x) => ({ kind: "expense" as const, id: x.id, title: x.vendor || x.note!, sub: x.date, rest: x.note })),
    ...d.trips.map((x) => ({ kind: "trip" as const, id: x.id, title: `${x.from} → ${x.to}`, sub: x.date, rest: x.note })),
    ...d.budget.subscriptions.filter((x) => !x.cancelled).map((x) => ({ kind: "subscription" as const, id: x.id, title: x.name, rest: x.url })),
    ...d.sites.map((x) => ({ kind: "site" as const, id: x.id, title: x.name, sub: x.url, rest: x.repo })),
  ];
}

/**
 * Every word of the query must appear somewhere in a record; title hits outrank the rest and a title that starts
 * with the first word ranks highest. Returns hits grouped by kind, best group first, at most `perKind` per group.
 */
export function searchEverywhere(data: SearchData, query: string, perKind = 4): SearchHit[][] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const groups = new Map<SearchKind, SearchHit[]>();
  for (const s of sources(data)) {
    if (!s.title) continue;
    const title = fold(s.title);
    const rest = fold(`${s.sub ?? ""} ${s.rest ?? ""}`);
    let score = title.startsWith(words[0]) ? 2 : 0;
    for (const w of words) {
      if (title.includes(w)) score += 3;
      else if (rest.includes(w)) score += 1;
      else { score = -1; break; }
    }
    if (score < 0) continue;
    const hit: SearchHit = { kind: s.kind, id: s.id, title: s.title, sub: s.sub, href: s.href ?? SEARCH_HOME[s.kind], score };
    groups.set(s.kind, [...(groups.get(s.kind) ?? []), hit]);
  }
  return [...groups.values()]
    .map((hits) => hits.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title)).slice(0, perKind))
    .sort((a, b) => b[0].score - a[0].score);
}
