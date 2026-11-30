import { addDays, currentStreak, dayKey, isScheduled } from "./dates";
import type { ScopeModule, ScopeSettings } from "./assistant-scope";
import type { AppData, DayKey } from "./types";

/**
 * The local read-only snapshot a Personal OS MCP server reads (`scripts/personal-os-mcp.mjs`).
 * Every field is whitelisted by hand — the file never carries tokens, calendar feed addresses,
 * account numbers, IBANs, bank references, document numbers, contact details, passphrases or
 * credentials, so the assistant that reads it cannot leak them. A module is included only while
 * its Assistant scope read-toggle is on.
 */
export const MCP_SNAPSHOT_FORMAT = "personal-os-mcp-snapshot";

type SnapshotData = Pick<
  AppData,
  "projects" | "tasks" | "notes" | "habits" | "goals" | "budget" | "health" | "people" | "documents" | "jobs" | "invoices" | "expenses" | "meetings" | "timeEntries" | "cashflow"
>;

export interface McpSnapshot {
  format: typeof MCP_SNAPSHOT_FORMAT;
  version: 1;
  exportedAt: string;
  /** Scope modules whose read-toggle was on at export time; the server serves only these. */
  modules: ScopeModule[];
  data: {
    tasks?: {
      tasks: { title: string; project?: string; status: string; priority: number; due?: DayKey; time?: string; focus?: DayKey; estimateMin?: number; subtasks: { title: string; done: boolean }[] }[];
      projects: { name: string; note?: string; archived: boolean }[];
    };
    calendar?: { events: { day: DayKey; time: string; title: string; minutes: number; status: string }[] };
    notes?: { notes: { title: string; body: string; tags: string[]; updatedAt: string }[] };
    habits?: {
      habits: { name: string; emoji: string; streak: number; dueToday: boolean; doneToday: boolean }[];
      goals: { title: string; why?: string; target: number; current?: number; source?: string; unit: string; due?: DayKey; milestones: { title: string; done: boolean }[] }[];
    };
    finance?: {
      currency: string;
      spent30d: number;
      transactions: { date: DayKey; amount: number; description: string; category?: string }[];
      expenses: { date: DayKey; totalMinor: number; currency: string; vendor?: string; category: string }[];
      subscriptions: { name: string; amount: number; currency: string; cycle: string; next: DayKey }[];
      categories: { name: string }[];
      cashflow: { currency: string; balanceMinor: number; reserveMinor: number; asOf: DayKey; months: number }[];
    };
    health?: { goals: { sleep: number; activeMinutes: number; weight?: number }; days: { date: DayKey; sleep?: number; weight?: number; workouts: { kind: string; minutes: number }[] }[] };
    people?: { people: { name: string; circle: string; lastTouch?: DayKey; dueForReachOut: boolean; birthday?: string }[] };
    documents?: { documents: { title: string; kind: string; expires?: DayKey; provider?: string }[] };
    work?: {
      jobs: { title: string; client: string; status: string; baselineDue?: DayKey }[];
      unpaidInvoices: { number: string; client: string; amount: number; currency: string; due: DayKey; overdue: boolean }[];
      time: { minutes7d: number; billableMinutes7d: number; minutes30d: number; byClient: { client: string; minutes: number }[] };
    };
  };
}

const meetingDay = (m: { startsAt: string }) => dayKey(new Date(m.startsAt));
const meetingTime = (m: { startsAt: string }) => new Date(m.startsAt).toTimeString().slice(0, 5);

/**
 * Imported statements can carry bank coordinates in the description (the counterparty's account
 * number is a fallback, and memos can name one). Parts made of nothing else are dropped; inside
 * longer memos only the account number / IBAN itself is masked, so "invoice 2026/001" survives.
 */
// Account "number/bank-code" is masked only when the bank code is a real Czech one: numeric refs
// like "2026/0001" and "2022/0001" (mod-11 collisions) stay, and no checksum edge cases leak.
const ACCOUNT_SHAPE = /^(?:(\d{1,6})-)?(\d{1,10})\/(\d{4})$/;
const ACCOUNT_CANDIDATE = /\b(?:\d{1,6}-)?\d{1,10}\s*\/\s*\d{4}\b/g;
const BANK_CODES = new Set([
  // Czech (CNB) and Slovak (NBS) bank codes — imports can carry either.
  "0100", "0300", "0600", "0700", "0710", "0800", "2010", "2020", "2030", "2060", "2070", "2100",
  "2200", "2220", "2240", "2250", "2310", "2600", "2700", "3030", "3500", "4000", "4300", "5500",
  "5800", "6000", "6100", "6200", "6210", "6300", "6700", "6800", "7910", "7940", "7950", "7960",
  "7970", "7980", "7990", "8030", "8040", "8060", "8090", "8150", "8190", "8200", "8220", "8230",
  "8240", "8250", "8255", "8260", "8265", "8270", "8280", "8290", "8293", "8299", "8300",
  "0200", "0900", "1100", "1111", "3000", "3100", "3400", "5200", "5900", "5950", "7300", "7500",
  "8330", "8350", "8360", "8370", "8380", "8390", "8410", "8420", "8430",
]);
const looksLikeAccount = (v: string) => {
  const m = ACCOUNT_SHAPE.exec(v.trim().replace(/\s+/g, ""));
  return !!m && BANK_CODES.has(m[3]);
};
// "faktura 2026/0100" and "číslo dokladu / Invoice No." are references even when the tail is a
// bank code; an invoice word must end right before the number and no account word may appear
// in the context, so "číslo účtu" and "account no." still get masked.
const INVOICE_HINT = /(faktur\w*|invoice|inv\b|doklad\w*|variabiln\w*|symbol\w*|vs\b|č\.|no\.)\W{1,3}$/i;
const ACCOUNT_HINT = /(účet|ucet|account|iban|bankovn)/i;

// IBANs: matched loosely (allows spaces, tabs, NBSP, narrow spaces), then validated with the
// real mod-97 check — first after trimming a trailing uppercase word ("RENT"), then as a fallback
// on the raw match when it carries 12+ digits, so foreign/malformed IBANs still get masked.
const IBAN_WS = " \\t\\u00A0\\u2009";
const IBAN_CANDIDATE = new RegExp(`\\b[A-Z]{2}\\d{2}(?:[0-9A-Z]|[${IBAN_WS}]){11,34}`, "g");
const IBAN_SHAPE = /^[A-Z]{2}\d{2}[0-9A-Z]{11,32}$/;
const normIban = (v: string) => v.replace(/\s/g, "");
const ibanMod97 = (iban: string) => {
  const s = iban.slice(4) + iban.slice(0, 4);
  let r = 0;
  for (const ch of s) {
    const code = ch.charCodeAt(0);
    r = code >= 65 ? (r * 100 + code - 55) % 97 : (r * 10 + code - 48) % 97;
  }
  return r;
};
const isIban = (v: string) => IBAN_SHAPE.test(normIban(v)) && (v.match(/\d/g)?.length ?? 0) >= 12;
const maskIban = (m: string) => {
  const c = m.trim();
  const variants = [
    c,
    c.replace(new RegExp(`[${IBAN_WS}]?[A-Z]+$`), ""),
    c.replace(new RegExp(`[${IBAN_WS}][0-9A-Z]+$`), ""),
  ];
  for (const v of variants) {
    if (v && isIban(v) && ibanMod97(normIban(v)) === 1) return m.replace(v, "[account]");
  }
  if (isIban(c)) return m.replace(c, "[account]");
  return m;
};

const isBankPart = (p: string) => /^\d{9,}$/.test(p) || looksLikeAccount(p) || isIban(p);
// Repeat until stable: a candidate can swallow the next IBAN's first letter, and the rescanned
// remainder has to be checked on its own.
const maskIbans = (p: string) => {
  let cur = p;
  for (let i = 0; i < 4; i++) {
    const next = cur.replace(IBAN_CANDIDATE, maskIban);
    if (next === cur) break;
    cur = next;
  }
  return cur;
};
const maskBanks = (p: string) =>
  maskIbans(
    p.replace(ACCOUNT_CANDIDATE, (m, off: number) => {
      const prior = p.slice(Math.max(0, off - 40), off);
      if (INVOICE_HINT.test(prior) && !ACCOUNT_HINT.test(prior)) return m;
      return looksLikeAccount(m) ? "[account]" : m;
    }),
  );
const safeDescription = (s: string) =>
  s
    .split(" · ")
    .filter((p) => !isBankPart(p.trim()))
    .map(maskBanks)
    .join(" · ");

export function buildMcpSnapshot(data: SnapshotData, scope: ScopeSettings, today: DayKey, now: Date = new Date()): McpSnapshot {
  const out: McpSnapshot = { format: MCP_SNAPSHOT_FORMAT, version: 1, exportedAt: now.toISOString(), modules: [], data: {} };
  const modules = (Object.keys(scope.read) as ScopeModule[]).filter((m) => scope.read[m]);
  out.modules = modules;

  for (const mod of modules) {
    switch (mod) {
      case "tasks": {
        const projectName = (id?: string) => data.projects.find((p) => p.id === id)?.name;
        out.data.tasks = {
          tasks: data.tasks
            .filter((t) => t.status !== "done")
            .map((t) => ({
              title: t.title,
              ...(projectName(t.projectId) ? { project: projectName(t.projectId) } : {}),
              status: t.status,
              priority: t.priority,
              ...(t.due ? { due: t.due } : {}),
              ...(t.time ? { time: t.time } : {}),
              ...(t.focus ? { focus: t.focus } : {}),
              ...(t.estimateMin ? { estimateMin: t.estimateMin } : {}),
              subtasks: (t.subtasks ?? []).map((s) => ({ title: s.title, done: s.done })),
            })),
          projects: data.projects.map((p) => ({ name: p.name, ...(p.note ? { note: p.note } : {}), archived: p.archived ?? false })),
        };
        break;
      }
      case "calendar": {
        const end = addDays(today, 14);
        out.data.calendar = {
          events: data.meetings
            .filter((m) => m.status !== "cancelled" && meetingDay(m) >= today && meetingDay(m) <= end)
            .map((m) => ({ day: meetingDay(m), time: meetingTime(m), title: m.title, minutes: m.minutes, status: m.status }))
            .sort((a, b) => `${a.day}${a.time}`.localeCompare(`${b.day}${b.time}`)),
        };
        break;
      }
      case "notes":
        out.data.notes = {
          notes: data.notes.map((n) => ({ title: n.title, body: n.body.slice(0, 20_000), tags: n.tags, updatedAt: n.updatedAt })),
        };
        break;
      case "habits":
        out.data.habits = {
          habits: data.habits
            .filter((h) => !h.archived)
            .map((h) => ({ name: h.name, emoji: h.emoji, streak: currentStreak(h, today), dueToday: isScheduled(h, today), doneToday: h.log.includes(today) })),
          goals: data.goals.map((g) => ({
            title: g.title,
            ...(g.why ? { why: g.why } : {}),
            target: g.target,
            ...(g.source ? { source: g.source.kind } : { current: g.current }),
            unit: g.unit,
            ...(g.due ? { due: g.due } : {}),
            milestones: g.milestones.map((m) => ({ title: m.title, done: m.done })),
          })),
        };
        break;
      case "finance": {
        const { budget } = data;
        const category = (id?: string) => budget.categories.find((c) => c.id === id)?.name;
        const since = addDays(today, -30);
        const in30d = (d: DayKey) => d >= since && d <= today;
        const transactions = [...budget.transactions]
          .filter((t) => in30d(t.date))
          .sort((a, b) => b.date.localeCompare(a.date))
          .map((t) => ({ date: t.date, amount: t.amount, description: safeDescription(t.description), ...(category(t.categoryId) ? { category: category(t.categoryId) } : {}) }));
        out.data.finance = {
          currency: budget.currency,
          spent30d: budget.transactions.filter((t) => in30d(t.date) && t.amount < 0).reduce((s, t) => s - t.amount, 0),
          transactions,
          expenses: data.expenses.filter((e) => e.date <= today).map((e) => ({ date: e.date, totalMinor: e.totalMinor, currency: e.currency, ...(e.vendor ? { vendor: e.vendor } : {}), category: e.category })),
          subscriptions: budget.subscriptions.filter((s) => !s.cancelled).map((s) => ({ name: s.name, amount: s.amount, currency: s.currency, cycle: s.cycle, next: s.next })),
          categories: budget.categories.map((c) => ({ name: c.name })),
          cashflow: data.cashflow.map((c) => ({ currency: c.currency, balanceMinor: c.balanceMinor, reserveMinor: c.reserveMinor, asOf: c.asOf, months: c.months })),
        };
        break;
      }
      case "health":
        out.data.health = {
          goals: { sleep: data.health.goals.sleep, activeMinutes: data.health.goals.activeMinutes, ...(data.health.goals.weight ? { weight: data.health.goals.weight } : {}) },
          days: data.health.days
            .filter((d) => d.date >= addDays(today, -13) && d.date <= today)
            .sort((a, b) => b.date.localeCompare(a.date))
            .map((d) => ({ date: d.date, ...(d.sleep !== undefined ? { sleep: d.sleep } : {}), ...(d.weight !== undefined ? { weight: d.weight } : {}), workouts: d.workouts.map((w) => ({ kind: w.kind, minutes: w.minutes })) })),
        };
        break;
      case "people":
        out.data.people = {
          people: data.people.map((p) => {
            const last = p.touches[0]?.on;
            const anchor = last ?? dayKey(new Date(p.createdAt));
            return { name: p.name, circle: p.circle, ...(last ? { lastTouch: last } : {}), dueForReachOut: Boolean(p.every && addDays(anchor, p.every) <= today), ...(p.birthday ? { birthday: p.birthday } : {}) };
          }),
        };
        break;
      case "documents":
        out.data.documents = {
          documents: data.documents.map((d) => ({ title: d.title, kind: d.kind, ...(d.expires ? { expires: d.expires } : {}), ...(d.provider ? { provider: d.provider } : {}) })),
        };
        break;
      case "work": {
        const since7 = addDays(today, -7);
        const since30 = addDays(today, -30);
        const recent30 = data.timeEntries.filter((e) => e.date >= since30 && e.date <= today);
        const byClient = new Map<string, number>();
        for (const e of recent30) byClient.set(e.clientId ?? "—", (byClient.get(e.clientId ?? "—") ?? 0) + e.minutes);
        out.data.work = {
          jobs: data.jobs.filter((j) => j.status === "active").map((j) => ({ title: j.title, client: j.client, status: j.status, ...(j.baselineDue ? { baselineDue: j.baselineDue } : {}) })),
          unpaidInvoices: data.invoices
            .filter((i) => !i.paidOn)
            .map((i) => ({ number: i.number, client: i.client, amount: i.amount, currency: i.currency, due: i.due, overdue: i.due < today })),
          time: {
            minutes7d: data.timeEntries.filter((e) => e.date >= since7 && e.date <= today).reduce((s, e) => s + e.minutes, 0),
            billableMinutes7d: data.timeEntries.filter((e) => e.date >= since7 && e.date <= today && e.billable).reduce((s, e) => s + e.minutes, 0),
            minutes30d: recent30.reduce((s, e) => s + e.minutes, 0),
            byClient: [...byClient.entries()].map(([client, minutes]) => ({ client, minutes })).sort((a, b) => b.minutes - a.minutes),
          },
        };
        break;
      }
    }
  }
  return out;
}
